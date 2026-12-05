package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"patrakosh/backend/internal/auth"
	"patrakosh/backend/internal/motor"
)

// AuditWriter abstracts audit log writes so handlers stay decoupled.
type AuditWriter interface {
	WriteAuditLog(
		ctx context.Context,
		actorUserID *string,
		action string,
		entityType string,
		entityID *string,
		metadata map[string]any,
		ipAddress string,
	) error
}

// MotorHandler serves all Stage 1 Motor Vehicle Insurance REST endpoints.
type MotorHandler struct {
	store       *motor.Store
	sessions    SessionLookup
	auditWriter AuditWriter
	logger      *slog.Logger
	nowFunc     func() time.Time
}

func NewMotorHandler(
	store *motor.Store,
	sessions SessionLookup,
	auditWriter AuditWriter,
	logger *slog.Logger,
) *MotorHandler {
	return &MotorHandler{
		store:       store,
		sessions:    sessions,
		auditWriter: auditWriter,
		logger:      logger,
		nowFunc:     time.Now,
	}
}

func (h *MotorHandler) RegisterRoutes(mux *http.ServeMux) {
	requireAuth := RequireAuth(h.sessions)

	// Dashboard & Omnibox Search
	mux.Handle("GET /api/v1/dashboard/summary", requireAuth(http.HandlerFunc(h.handleDashboardSummary)))
	mux.Handle("GET /api/v1/search", requireAuth(http.HandlerFunc(h.handleOmniboxSearch)))

	// Clients
	mux.Handle("GET /api/v1/clients", requireAuth(http.HandlerFunc(h.handleListClients)))
	mux.Handle("GET /api/v1/clients/quick", requireAuth(http.HandlerFunc(h.handleSearchClientsQuick)))
	mux.Handle("POST /api/v1/clients", requireAuth(http.HandlerFunc(h.handleCreateClient)))
	mux.Handle("GET /api/v1/clients/{id}", requireAuth(http.HandlerFunc(h.handleGetClientDetail)))
	mux.Handle("PATCH /api/v1/clients/{id}", requireAuth(http.HandlerFunc(h.handleUpdateClient)))
	mux.Handle("DELETE /api/v1/clients/{id}", requireAuth(RequireOwner(http.HandlerFunc(h.handleDeleteClient))))

	// Vehicles
	mux.Handle("POST /api/v1/vehicles", requireAuth(http.HandlerFunc(h.handleCreateVehicle)))
	mux.Handle("GET /api/v1/vehicles/{id}", requireAuth(http.HandlerFunc(h.handleGetVehicleDetail)))
	mux.Handle("PATCH /api/v1/vehicles/{id}", requireAuth(http.HandlerFunc(h.handleUpdateVehicle)))
	mux.Handle("DELETE /api/v1/vehicles/{id}", requireAuth(RequireOwner(http.HandlerFunc(h.handleDeleteVehicle))))

	// Policies & Renewals Queue
	mux.Handle("GET /api/v1/policies/renewals", requireAuth(http.HandlerFunc(h.handleListRenewals)))
	mux.Handle("GET /api/v1/policies/addons", requireAuth(http.HandlerFunc(h.handleListPolicyAddonSuggestions)))
	mux.Handle("POST /api/v1/policies", requireAuth(http.HandlerFunc(h.handleCreatePolicy)))
	mux.Handle("POST /api/v1/policies/split", requireAuth(http.HandlerFunc(h.handleCreateSplitPolicies)))
	mux.Handle("GET /api/v1/policies/{id}", requireAuth(http.HandlerFunc(h.handleGetPolicyDetail)))
	mux.Handle("PATCH /api/v1/policies/{id}", requireAuth(http.HandlerFunc(h.handleUpdatePolicy)))
	mux.Handle("PATCH /api/v1/policies/{id}/followup", requireAuth(http.HandlerFunc(h.handleUpdatePolicyFollowup)))
	mux.Handle("POST /api/v1/policies/{id}/renew", requireAuth(http.HandlerFunc(h.handleRenewPolicy)))
	mux.Handle("DELETE /api/v1/policies/{id}", requireAuth(RequireOwner(http.HandlerFunc(h.handleDeletePolicy))))
}

func (h *MotorHandler) handleDashboardSummary(w http.ResponseWriter, r *http.Request) {
	todayIST := motor.TodayIST(h.nowFunc())
	summary, err := h.store.GetDashboardSummary(r.Context(), todayIST)
	if err != nil {
		h.logger.Error("dashboard summary query failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to load dashboard summary")
		return
	}
	writeJSON(w, http.StatusOK, summary)
}

func (h *MotorHandler) handleOmniboxSearch(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if len(query) < 2 {
		writeJSON(w, http.StatusOK, map[string]any{"matches": []motor.OmniboxMatch{}})
		return
	}
	if len(query) > 80 {
		query = query[:80]
	}

	matches, err := h.store.SearchOmnibox(r.Context(), query, motor.MaxOmniboxItems)
	if err != nil {
		h.logger.Error("omnibox search failed", "error", err)
		writeError(w, http.StatusInternalServerError, "search failed")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"matches": matches})
}

func (h *MotorHandler) handleListClients(w http.ResponseWriter, r *http.Request) {
	limit, offset := parsePagination(r)
	filter := motor.ClientFilter{
		Search:   strings.TrimSpace(r.URL.Query().Get("search")),
		SubAgent: strings.TrimSpace(r.URL.Query().Get("subAgent")),
		Segment:  strings.TrimSpace(r.URL.Query().Get("segment")),
		Sort:     strings.TrimSpace(r.URL.Query().Get("sort")),
		Limit:    limit,
		Offset:   offset,
	}

	items, totalCount, summary, err := h.store.ListClients(r.Context(), filter, motor.TodayIST(h.nowFunc()))
	if err != nil {
		h.logger.Error("list clients failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to load clients")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":      items,
		"totalCount": totalCount,
		"summary":    summary,
		"limit":      limit,
		"offset":     offset,
		"hasMore":    offset+len(items) < totalCount,
	})
}

func (h *MotorHandler) handleSearchClientsQuick(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if len([]rune(query)) > 80 {
		query = string([]rune(query)[:80])
	}
	limit := 20
	if rawLimit := strings.TrimSpace(r.URL.Query().Get("limit")); rawLimit != "" {
		if parsed, err := strconv.Atoi(rawLimit); err == nil && parsed >= 1 && parsed <= 50 {
			limit = parsed
		}
	}

	items, totalCount, err := h.store.SearchClientsQuick(r.Context(), query, limit)
	if err != nil {
		h.logger.Error("quick client search failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to search clients")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":      items,
		"totalCount": totalCount,
		"limit":      limit,
	})
}

type createClientRequest struct {
	FullName       string  `json:"fullName"`
	MobileNumber   string  `json:"mobileNumber"`
	WhatsAppNumber *string `json:"whatsappNumber"`
	City           string  `json:"city"`
	Address        string  `json:"address"`
	SubAgentName   string  `json:"subAgentName"`
	Notes          string  `json:"notes"`
}

func (h *MotorHandler) handleCreateClient(w http.ResponseWriter, r *http.Request) {
	session, _ := SessionFromContext(r.Context())

	var payload createClientRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	fullName, err := validateBoundedString("fullName", payload.FullName, 2, motor.MaxFullNameLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	mobile, err := motor.NormalizeIndianMobile(payload.MobileNumber)
	if err != nil {
		writeError(w, http.StatusBadRequest, "mobileNumber "+err.Error())
		return
	}

	var whatsapp *string
	if payload.WhatsAppNumber != nil && strings.TrimSpace(*payload.WhatsAppNumber) != "" {
		normalizedWA, waErr := motor.NormalizeIndianMobile(*payload.WhatsAppNumber)
		if waErr != nil {
			writeError(w, http.StatusBadRequest, "whatsappNumber "+waErr.Error())
			return
		}
		whatsapp = &normalizedWA
	}

	city, err := validateOptionalString("city", payload.City, motor.MaxCityLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	address, err := validateOptionalString("address", payload.Address, motor.MaxAddressLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	subAgent, err := validateOptionalString("subAgentName", payload.SubAgentName, motor.MaxSubAgentNameLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	notes, err := validateOptionalString("notes", payload.Notes, motor.MaxNotesLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	client, err := h.store.CreateClient(r.Context(), motor.CreateClientInput{
		FullName:       fullName,
		MobileNumber:   mobile,
		WhatsAppNumber: whatsapp,
		City:           city,
		Address:        address,
		SubAgentName:   subAgent,
		Notes:          notes,
		CreatedByUser:  session.User.ID,
	})
	if err != nil {
		h.writeStoreError(w, err, "failed to create client")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"client": client})
}

func (h *MotorHandler) handleGetClientDetail(w http.ResponseWriter, r *http.Request) {
	clientID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(clientID) {
		writeError(w, http.StatusBadRequest, "invalid client ID")
		return
	}

	detail, err := h.store.GetClientDetail(r.Context(), clientID, motor.TodayIST(h.nowFunc()))
	if err != nil {
		h.writeStoreError(w, err, "failed to load client details")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"client": detail})
}

type updateClientRequest struct {
	FullName       *string `json:"fullName"`
	MobileNumber   *string `json:"mobileNumber"`
	WhatsAppNumber *string `json:"whatsappNumber"`
	City           *string `json:"city"`
	Address        *string `json:"address"`
	SubAgentName   *string `json:"subAgentName"`
	Notes          *string `json:"notes"`
}

func (h *MotorHandler) handleUpdateClient(w http.ResponseWriter, r *http.Request) {
	clientID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(clientID) {
		writeError(w, http.StatusBadRequest, "invalid client ID")
		return
	}

	var payload updateClientRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	var input motor.UpdateClientInput
	if payload.FullName != nil {
		v, err := validateBoundedString("fullName", *payload.FullName, 2, motor.MaxFullNameLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.FullName = &v
	}
	if payload.MobileNumber != nil {
		v, err := motor.NormalizeIndianMobile(*payload.MobileNumber)
		if err != nil {
			writeError(w, http.StatusBadRequest, "mobileNumber "+err.Error())
			return
		}
		input.MobileNumber = &v
	}
	if payload.WhatsAppNumber != nil {
		if strings.TrimSpace(*payload.WhatsAppNumber) == "" {
			input.ClearWhatsApp = true
		} else {
			v, err := motor.NormalizeIndianMobile(*payload.WhatsAppNumber)
			if err != nil {
				writeError(w, http.StatusBadRequest, "whatsappNumber "+err.Error())
				return
			}
			input.WhatsAppNumber = &v
		}
	}
	if payload.City != nil {
		v, err := validateOptionalString("city", *payload.City, motor.MaxCityLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.City = &v
	}
	if payload.Address != nil {
		v, err := validateOptionalString("address", *payload.Address, motor.MaxAddressLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.Address = &v
	}
	if payload.SubAgentName != nil {
		v, err := validateOptionalString("subAgentName", *payload.SubAgentName, motor.MaxSubAgentNameLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.SubAgentName = &v
	}
	if payload.Notes != nil {
		v, err := validateOptionalString("notes", *payload.Notes, motor.MaxNotesLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.Notes = &v
	}

	updated, err := h.store.UpdateClient(r.Context(), clientID, input)
	if err != nil {
		h.writeStoreError(w, err, "failed to update client")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"client": updated})
}

func (h *MotorHandler) handleDeleteClient(w http.ResponseWriter, r *http.Request) {
	session, _ := SessionFromContext(r.Context())
	clientID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(clientID) {
		writeError(w, http.StatusBadRequest, "invalid client ID")
		return
	}

	if err := h.store.DeleteClient(r.Context(), clientID); err != nil {
		h.writeStoreError(w, err, "failed to delete client")
		return
	}
	h.writeAudit(r.Context(), session, "CLIENT_DELETED", "client", clientID, nil, extractClientIP(r))
	w.WriteHeader(http.StatusNoContent)
}

type createVehicleRequest struct {
	ClientID              string `json:"clientId"`
	RegistrationNumber    string `json:"registrationNumber"`
	IsUnregisteredNew     bool   `json:"isUnregisteredNew"`
	VehicleCategory       string `json:"vehicleCategory"`
	VehicleSubtype        string `json:"vehicleSubtype"`
	MakeAndModel          string `json:"makeAndModel"`
	FuelType              string `json:"fuelType"`
	ManufacturingYear     *int   `json:"manufacturingYear"`
	EngineNumber          string `json:"engineNumber"`
	ChassisNumber         string `json:"chassisNumber"`
	HypothecationFinancer string `json:"hypothecationFinancer"`
}

func (h *MotorHandler) handleCreateVehicle(w http.ResponseWriter, r *http.Request) {
	var payload createVehicleRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	if !uuidRegex.MatchString(strings.TrimSpace(payload.ClientID)) {
		writeError(w, http.StatusBadRequest, "valid clientId is required")
		return
	}

	regNo, err := motor.NormalizeRegistrationNumber(payload.RegistrationNumber, payload.IsUnregisteredNew)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	category := strings.ToUpper(strings.TrimSpace(payload.VehicleCategory))
	if !motor.IsValidVehicleCategory(category) {
		writeError(w, http.StatusBadRequest, "vehicleCategory must be 2W, 4W_PRIVATE, GCV, PCV, or MISC_D")
		return
	}

	vehicleSubtype, err := motor.NormalizeVehicleSubtype(category, payload.VehicleSubtype)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	makeAndModel, err := validateBoundedString("makeAndModel", payload.MakeAndModel, 2, motor.MaxMakeAndModelLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	fuelType := strings.ToUpper(strings.TrimSpace(payload.FuelType))
	if fuelType == "" {
		fuelType = motor.FuelTypePetrol
	}
	if !motor.IsValidFuelType(fuelType) {
		writeError(w, http.StatusBadRequest, "fuelType must be PETROL, DIESEL, CNG, EV, HYBRID, or LPG")
		return
	}

	if payload.ManufacturingYear != nil && (*payload.ManufacturingYear < 1970 || *payload.ManufacturingYear > 2100) {
		writeError(w, http.StatusBadRequest, "manufacturingYear must be between 1970 and 2100")
		return
	}

	engineNo, err := validateOptionalString("engineNumber", strings.ToUpper(payload.EngineNumber), motor.MaxEngineChassisLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	chassisNo, err := validateOptionalString("chassisNumber", strings.ToUpper(payload.ChassisNumber), motor.MaxEngineChassisLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	financer, err := validateOptionalString("hypothecationFinancer", payload.HypothecationFinancer, motor.MaxFinancerLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	vehicle, err := h.store.CreateVehicle(r.Context(), motor.CreateVehicleInput{
		ClientID:              strings.TrimSpace(payload.ClientID),
		RegistrationNumber:    regNo,
		IsUnregisteredNew:     payload.IsUnregisteredNew,
		VehicleCategory:       category,
		VehicleSubtype:        vehicleSubtype,
		MakeAndModel:          makeAndModel,
		FuelType:              fuelType,
		ManufacturingYear:     payload.ManufacturingYear,
		EngineNumber:          engineNo,
		ChassisNumber:         chassisNo,
		HypothecationFinancer: financer,
	})
	if err != nil {
		h.writeStoreError(w, err, "failed to create vehicle")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"vehicle": vehicle})
}

func (h *MotorHandler) handleGetVehicleDetail(w http.ResponseWriter, r *http.Request) {
	vehicleID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(vehicleID) {
		writeError(w, http.StatusBadRequest, "invalid vehicle ID")
		return
	}

	detail, err := h.store.GetVehicleDetail(r.Context(), vehicleID, motor.TodayIST(h.nowFunc()))
	if err != nil {
		h.writeStoreError(w, err, "failed to load vehicle details")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"vehicle": detail})
}

type updateVehicleRequest struct {
	RegistrationNumber    *string `json:"registrationNumber"`
	IsUnregisteredNew     *bool   `json:"isUnregisteredNew"`
	VehicleCategory       *string `json:"vehicleCategory"`
	VehicleSubtype        *string `json:"vehicleSubtype"`
	MakeAndModel          *string `json:"makeAndModel"`
	FuelType              *string `json:"fuelType"`
	ManufacturingYear     *int    `json:"manufacturingYear"`
	EngineNumber          *string `json:"engineNumber"`
	ChassisNumber         *string `json:"chassisNumber"`
	HypothecationFinancer *string `json:"hypothecationFinancer"`
}

func (h *MotorHandler) handleUpdateVehicle(w http.ResponseWriter, r *http.Request) {
	vehicleID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(vehicleID) {
		writeError(w, http.StatusBadRequest, "invalid vehicle ID")
		return
	}

	var payload updateVehicleRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	var input motor.UpdateVehicleInput
	if payload.IsUnregisteredNew != nil {
		input.IsUnregisteredNew = payload.IsUnregisteredNew
	}
	if payload.RegistrationNumber != nil {
		isNew := payload.IsUnregisteredNew != nil && *payload.IsUnregisteredNew
		regNo, err := motor.NormalizeRegistrationNumber(*payload.RegistrationNumber, isNew)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.RegistrationNumber = &regNo
	}
	if payload.VehicleCategory != nil {
		cat := strings.ToUpper(strings.TrimSpace(*payload.VehicleCategory))
		if !motor.IsValidVehicleCategory(cat) {
			writeError(w, http.StatusBadRequest, "invalid vehicleCategory")
			return
		}
		input.VehicleCategory = &cat
	}
	if payload.VehicleSubtype != nil {
		if input.VehicleCategory != nil {
			sub, err := motor.NormalizeVehicleSubtype(*input.VehicleCategory, *payload.VehicleSubtype)
			if err != nil {
				writeError(w, http.StatusBadRequest, err.Error())
				return
			}
			input.VehicleSubtype = &sub
		} else {
			sub := strings.ToUpper(strings.TrimSpace(*payload.VehicleSubtype))
			if !motor.IsValidVehicleSubtype(sub) {
				writeError(w, http.StatusBadRequest, "invalid vehicleSubtype")
				return
			}
			input.VehicleSubtype = &sub
		}
	}
	if payload.MakeAndModel != nil {
		v, err := validateBoundedString("makeAndModel", *payload.MakeAndModel, 2, motor.MaxMakeAndModelLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.MakeAndModel = &v
	}
	if payload.FuelType != nil {
		fuel := strings.ToUpper(strings.TrimSpace(*payload.FuelType))
		if !motor.IsValidFuelType(fuel) {
			writeError(w, http.StatusBadRequest, "invalid fuelType")
			return
		}
		input.FuelType = &fuel
	}
	if payload.ManufacturingYear != nil {
		if *payload.ManufacturingYear == 0 {
			input.ClearManufacturingYr = true
		} else if *payload.ManufacturingYear < 1970 || *payload.ManufacturingYear > 2100 {
			writeError(w, http.StatusBadRequest, "manufacturingYear must be between 1970 and 2100")
			return
		} else {
			input.ManufacturingYear = payload.ManufacturingYear
		}
	}
	if payload.EngineNumber != nil {
		v, err := validateOptionalString("engineNumber", strings.ToUpper(*payload.EngineNumber), motor.MaxEngineChassisLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.EngineNumber = &v
	}
	if payload.ChassisNumber != nil {
		v, err := validateOptionalString("chassisNumber", strings.ToUpper(*payload.ChassisNumber), motor.MaxEngineChassisLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.ChassisNumber = &v
	}
	if payload.HypothecationFinancer != nil {
		v, err := validateOptionalString("hypothecationFinancer", *payload.HypothecationFinancer, motor.MaxFinancerLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.HypothecationFinancer = &v
	}

	updated, err := h.store.UpdateVehicle(r.Context(), vehicleID, input)
	if err != nil {
		h.writeStoreError(w, err, "failed to update vehicle")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"vehicle": updated})
}

func (h *MotorHandler) handleDeleteVehicle(w http.ResponseWriter, r *http.Request) {
	session, _ := SessionFromContext(r.Context())
	vehicleID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(vehicleID) {
		writeError(w, http.StatusBadRequest, "invalid vehicle ID")
		return
	}

	if err := h.store.DeleteVehicle(r.Context(), vehicleID); err != nil {
		h.writeStoreError(w, err, "failed to delete vehicle")
		return
	}
	h.writeAudit(r.Context(), session, "VEHICLE_DELETED", "vehicle", vehicleID, nil, extractClientIP(r))
	w.WriteHeader(http.StatusNoContent)
}

func (h *MotorHandler) handleListRenewals(w http.ResponseWriter, r *http.Request) {
	limit, offset := parsePagination(r)
	q := r.URL.Query()

	window := strings.ToLower(strings.TrimSpace(q.Get("window")))
	if window != "" && window != "all" && window != "7d" && window != "30d" && window != "lapsed" && window != "break_in" && window != "followup_today" {
		writeError(w, http.StatusBadRequest, "window must be all, 7d, 30d, lapsed, break_in, or followup_today")
		return
	}

	category := strings.ToUpper(strings.TrimSpace(q.Get("category")))
	if category != "" && !motor.IsValidVehicleCategory(category) {
		writeError(w, http.StatusBadRequest, "invalid category filter")
		return
	}

	status := strings.ToUpper(strings.TrimSpace(q.Get("status")))
	if status != "" && !motor.IsValidRenewalStatus(status) {
		writeError(w, http.StatusBadRequest, "invalid status filter")
		return
	}

	var fromDate, toDate *time.Time
	if rawFrom := strings.TrimSpace(q.Get("fromDate")); rawFrom != "" {
		parsed, err := motor.ParseISODate(rawFrom)
		if err != nil {
			writeError(w, http.StatusBadRequest, "fromDate must be YYYY-MM-DD")
			return
		}
		fromDate = &parsed
	}
	if rawTo := strings.TrimSpace(q.Get("toDate")); rawTo != "" {
		parsed, err := motor.ParseISODate(rawTo)
		if err != nil {
			writeError(w, http.StatusBadRequest, "toDate must be YYYY-MM-DD")
			return
		}
		toDate = &parsed
	}
	if fromDate != nil && toDate != nil && toDate.Before(*fromDate) {
		writeError(w, http.StatusBadRequest, "toDate cannot be earlier than fromDate")
		return
	}

	filter := motor.RenewalFilter{
		Window:   window,
		Category: category,
		Insurer:  strings.TrimSpace(q.Get("insurer")),
		Status:   status,
		SubAgent: strings.TrimSpace(q.Get("subAgent")),
		Search:   strings.TrimSpace(q.Get("search")),
		FromDate: fromDate,
		ToDate:   toDate,
		Limit:    limit,
		Offset:   offset,
	}

	items, totalCount, err := h.store.ListRenewals(r.Context(), filter, motor.TodayIST(h.nowFunc()))
	if err != nil {
		h.logger.Error("list renewals failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to load renewals queue")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items":      items,
		"totalCount": totalCount,
		"limit":      limit,
		"offset":     offset,
		"hasMore":    offset+len(items) < totalCount,
	})
}

func (h *MotorHandler) handleListPolicyAddonSuggestions(w http.ResponseWriter, r *http.Request) {
	insurer := strings.TrimSpace(r.URL.Query().Get("insurer"))
	if len(insurer) > motor.MaxInsurerNameLength {
		insurer = insurer[:motor.MaxInsurerNameLength]
	}

	suggestions, err := h.store.ListPolicyAddonSuggestions(r.Context(), insurer)
	if err != nil {
		h.logger.Error("list policy addon suggestions failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to load add-on suggestions")
		return
	}
	writeJSON(w, http.StatusOK, suggestions)
}

type createPolicyRequest struct {
	VehicleID              string   `json:"vehicleId"`
	InsurerName            string   `json:"insurerName"`
	PolicyNumber           string   `json:"policyNumber"`
	PolicyType             string   `json:"policyType"`
	PolicyStartDate        string   `json:"policyStartDate"`
	PolicyExpiryDate       string   `json:"policyExpiryDate"`
	ThirdPartyExpiryDate   *string  `json:"thirdPartyExpiryDate"`
	InsuredDeclaredValue   float64  `json:"insuredDeclaredValueInr"`
	NoClaimBonusPercent    int      `json:"noClaimBonusPercent"`
	ClaimTakenPreviousYear bool     `json:"claimTakenPreviousYear"`
	Addons                 []string `json:"addons"`
	OwnDamagePremiumINR    float64  `json:"ownDamagePremiumInr"`
	ThirdPartyPremiumINR   float64  `json:"thirdPartyPremiumInr"`
	GSTAmountINR           *float64 `json:"gstAmountInr"`
	GrossPremiumINR        *float64 `json:"grossPremiumInr"`
	RenewalStatus          string   `json:"renewalStatus"`
	NextFollowupDate       *string  `json:"nextFollowupDate"`
	FollowupNotes          string   `json:"followupNotes"`
}

type createSplitPoliciesRequest struct {
	VehicleID string              `json:"vehicleId"`
	OD        createPolicyRequest `json:"od"`
	TP        createPolicyRequest `json:"tp"`
}

func buildCreatePolicyInput(payload createPolicyRequest, actorUserID string, forcedPolicyType string) (motor.CreatePolicyInput, error) {
	vehicleID := strings.TrimSpace(payload.VehicleID)
	if !uuidRegex.MatchString(vehicleID) {
		return motor.CreatePolicyInput{}, errors.New("valid vehicleId is required")
	}

	insurerName, err := validateBoundedString("insurerName", payload.InsurerName, 2, motor.MaxInsurerNameLength)
	if err != nil {
		return motor.CreatePolicyInput{}, err
	}
	policyNumber, err := validateOptionalString("policyNumber", strings.ToUpper(payload.PolicyNumber), motor.MaxPolicyNumberLength)
	if err != nil {
		return motor.CreatePolicyInput{}, err
	}

	policyType := forcedPolicyType
	if policyType == "" {
		policyType = strings.ToUpper(strings.TrimSpace(payload.PolicyType))
	}
	if !motor.IsValidPolicyType(policyType) {
		return motor.CreatePolicyInput{}, errors.New("policyType must be COMPREHENSIVE, SAOD, or TP_ONLY")
	}

	startDate, err := motor.ParseISODate(payload.PolicyStartDate)
	if err != nil {
		return motor.CreatePolicyInput{}, errors.New("policyStartDate: " + err.Error())
	}

	var expiryDate time.Time
	if strings.TrimSpace(payload.PolicyExpiryDate) == "" {
		expiryDate = motor.CalculateOneYearExpiryDate(startDate)
	} else {
		expiryDate, err = motor.ParseISODate(payload.PolicyExpiryDate)
		if err != nil {
			return motor.CreatePolicyInput{}, errors.New("policyExpiryDate: " + err.Error())
		}
	}
	if expiryDate.Before(startDate) {
		return motor.CreatePolicyInput{}, motor.ErrInvalidDateRange
	}

	var tpExpiry *time.Time
	if payload.ThirdPartyExpiryDate != nil && strings.TrimSpace(*payload.ThirdPartyExpiryDate) != "" {
		parsedTP, tpErr := motor.ParseISODate(*payload.ThirdPartyExpiryDate)
		if tpErr != nil {
			return motor.CreatePolicyInput{}, errors.New("thirdPartyExpiryDate: " + tpErr.Error())
		}
		if parsedTP.Before(startDate) {
			return motor.CreatePolicyInput{}, errors.New("thirdPartyExpiryDate cannot be before policyStartDate")
		}
		tpExpiry = &parsedTP
	}

	if payload.InsuredDeclaredValue < 0 {
		return motor.CreatePolicyInput{}, errors.New("insuredDeclaredValueInr cannot be negative")
	}
	if !motor.IsValidNCBSlab(payload.NoClaimBonusPercent) {
		return motor.CreatePolicyInput{}, errors.New("noClaimBonusPercent must be 0, 20, 25, 35, 45, or 50")
	}

	addons, err := motor.NormalizeAddons(payload.Addons)
	if err != nil {
		return motor.CreatePolicyInput{}, err
	}
	addons = motor.FilterAddonsForPolicyType(policyType, addons)

	odINR, tpINR := motor.NormalizePolicyPremiumComponents(
		policyType,
		payload.OwnDamagePremiumINR,
		payload.ThirdPartyPremiumINR,
	)
	netINR, gstINR, grossINR, err := motor.ComputePremiumTotals(
		odINR,
		tpINR,
		payload.GSTAmountINR,
		payload.GrossPremiumINR,
	)
	if err != nil {
		return motor.CreatePolicyInput{}, err
	}
	if err := motor.ValidatePolicyPremium(policyType, odINR, tpINR, netINR, gstINR, grossINR, false); err != nil {
		return motor.CreatePolicyInput{}, err
	}

	renewalStatus := strings.ToUpper(strings.TrimSpace(payload.RenewalStatus))
	if renewalStatus == "" {
		renewalStatus = motor.RenewalStatusActive
	}
	if !motor.IsValidRenewalStatus(renewalStatus) {
		return motor.CreatePolicyInput{}, errors.New("invalid renewalStatus")
	}

	var nextFollowup *time.Time
	if payload.NextFollowupDate != nil && strings.TrimSpace(*payload.NextFollowupDate) != "" {
		parsedFU, fuErr := motor.ParseISODate(*payload.NextFollowupDate)
		if fuErr != nil {
			return motor.CreatePolicyInput{}, errors.New("nextFollowupDate: " + fuErr.Error())
		}
		nextFollowup = &parsedFU
	}

	notes, err := validateOptionalString("followupNotes", payload.FollowupNotes, motor.MaxNotesLength)
	if err != nil {
		return motor.CreatePolicyInput{}, err
	}

	idv := payload.InsuredDeclaredValue
	ncb := payload.NoClaimBonusPercent
	claimTaken := payload.ClaimTakenPreviousYear
	if policyType == motor.PolicyTypeTPOnly {
		idv = 0
		ncb = 0
		claimTaken = false
		tpExpiry = nil
	}

	return motor.CreatePolicyInput{
		VehicleID:              vehicleID,
		InsurerName:            insurerName,
		PolicyNumber:           policyNumber,
		PolicyType:             policyType,
		PolicyStartDate:        startDate,
		PolicyExpiryDate:       expiryDate,
		ThirdPartyExpiryDate:   tpExpiry,
		InsuredDeclaredValue:   idv,
		NoClaimBonusPercent:    ncb,
		ClaimTakenPreviousYear: claimTaken,
		Addons:                 addons,
		OwnDamagePremiumINR:    odINR,
		ThirdPartyPremiumINR:   tpINR,
		NetPremiumINR:          netINR,
		GSTAmountINR:           gstINR,
		GrossPremiumINR:        grossINR,
		RenewalStatus:          renewalStatus,
		NextFollowupDate:       nextFollowup,
		FollowupNotes:          notes,
		CreatedByUser:          actorUserID,
	}, nil
}

func (h *MotorHandler) handleCreatePolicy(w http.ResponseWriter, r *http.Request) {
	session, _ := SessionFromContext(r.Context())

	var payload createPolicyRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	input, err := buildCreatePolicyInput(payload, session.User.ID, "")
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	policy, err := h.store.CreatePolicy(r.Context(), input, motor.TodayIST(h.nowFunc()))
	if err != nil {
		h.writeStoreError(w, err, "failed to create policy")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"policy": policy})
}

func (h *MotorHandler) handleCreateSplitPolicies(w http.ResponseWriter, r *http.Request) {
	session, _ := SessionFromContext(r.Context())

	var payload createSplitPoliciesRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	vehicleID := strings.TrimSpace(payload.VehicleID)
	if !uuidRegex.MatchString(vehicleID) {
		writeError(w, http.StatusBadRequest, "valid vehicleId is required")
		return
	}

	payload.OD.VehicleID = vehicleID
	payload.TP.VehicleID = vehicleID

	odInput, err := buildCreatePolicyInput(payload.OD, session.User.ID, motor.PolicyTypeSAOD)
	if err != nil {
		writeError(w, http.StatusBadRequest, "Own Damage policy: "+err.Error())
		return
	}
	tpInput, err := buildCreatePolicyInput(payload.TP, session.User.ID, motor.PolicyTypeTPOnly)
	if err != nil {
		writeError(w, http.StatusBadRequest, "Third-Party policy: "+err.Error())
		return
	}

	odPolicy, tpPolicy, err := h.store.CreateSplitPolicies(
		r.Context(),
		odInput,
		tpInput,
		motor.TodayIST(h.nowFunc()),
	)
	if err != nil {
		h.writeStoreError(w, err, "failed to create split policies")
		return
	}

	h.writeAudit(
		r.Context(),
		session,
		"SPLIT_POLICY_CREATED",
		"vehicle",
		vehicleID,
		map[string]any{
			"odPolicyId": odPolicy.ID,
			"odInsurer":  odPolicy.InsurerName,
			"tpPolicyId": tpPolicy.ID,
			"tpInsurer":  tpPolicy.InsurerName,
		},
		extractClientIP(r),
	)

	writeJSON(w, http.StatusCreated, map[string]any{
		"odPolicy": odPolicy,
		"tpPolicy": tpPolicy,
	})
}

func (h *MotorHandler) handleGetPolicyDetail(w http.ResponseWriter, r *http.Request) {
	policyID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(policyID) {
		writeError(w, http.StatusBadRequest, "invalid policy ID")
		return
	}

	detail, err := h.store.GetPolicyDetail(r.Context(), policyID, motor.TodayIST(h.nowFunc()))
	if err != nil {
		h.writeStoreError(w, err, "failed to load policy details")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"policy": detail})
}

type updatePolicyRequest struct {
	InsurerName            *string  `json:"insurerName"`
	PolicyNumber           *string  `json:"policyNumber"`
	PolicyType             *string  `json:"policyType"`
	PolicyStartDate        *string  `json:"policyStartDate"`
	PolicyExpiryDate       *string  `json:"policyExpiryDate"`
	ThirdPartyExpiryDate   *string  `json:"thirdPartyExpiryDate"`
	InsuredDeclaredValue   *float64 `json:"insuredDeclaredValueInr"`
	NoClaimBonusPercent    *int     `json:"noClaimBonusPercent"`
	ClaimTakenPreviousYear *bool    `json:"claimTakenPreviousYear"`
	Addons                 []string `json:"addons"`
	OwnDamagePremiumINR    *float64 `json:"ownDamagePremiumInr"`
	ThirdPartyPremiumINR   *float64 `json:"thirdPartyPremiumInr"`
	NetPremiumINR          *float64 `json:"netPremiumInr"`
	GSTAmountINR           *float64 `json:"gstAmountInr"`
	GrossPremiumINR        *float64 `json:"grossPremiumInr"`
	RenewalStatus          *string  `json:"renewalStatus"`
	NextFollowupDate       *string  `json:"nextFollowupDate"`
	FollowupNotes          *string  `json:"followupNotes"`
}

func (h *MotorHandler) handleUpdatePolicy(w http.ResponseWriter, r *http.Request) {
	policyID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(policyID) {
		writeError(w, http.StatusBadRequest, "invalid policy ID")
		return
	}

	var payload updatePolicyRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	var input motor.UpdatePolicyInput
	if payload.InsurerName != nil {
		v, err := validateBoundedString("insurerName", *payload.InsurerName, 2, motor.MaxInsurerNameLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.InsurerName = &v
	}
	if payload.PolicyNumber != nil {
		v, err := validateOptionalString("policyNumber", strings.ToUpper(*payload.PolicyNumber), motor.MaxPolicyNumberLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.PolicyNumber = &v
	}
	if payload.PolicyType != nil {
		pt := strings.ToUpper(strings.TrimSpace(*payload.PolicyType))
		if !motor.IsValidPolicyType(pt) {
			writeError(w, http.StatusBadRequest, "invalid policyType")
			return
		}
		input.PolicyType = &pt
	}
	if payload.PolicyStartDate != nil {
		d, err := motor.ParseISODate(*payload.PolicyStartDate)
		if err != nil {
			writeError(w, http.StatusBadRequest, "policyStartDate: "+err.Error())
			return
		}
		input.PolicyStartDate = &d
	}
	if payload.PolicyExpiryDate != nil {
		d, err := motor.ParseISODate(*payload.PolicyExpiryDate)
		if err != nil {
			writeError(w, http.StatusBadRequest, "policyExpiryDate: "+err.Error())
			return
		}
		input.PolicyExpiryDate = &d
	}
	if payload.ThirdPartyExpiryDate != nil {
		if strings.TrimSpace(*payload.ThirdPartyExpiryDate) == "" {
			input.ClearTPExpiry = true
		} else {
			d, err := motor.ParseISODate(*payload.ThirdPartyExpiryDate)
			if err != nil {
				writeError(w, http.StatusBadRequest, "thirdPartyExpiryDate: "+err.Error())
				return
			}
			input.ThirdPartyExpiryDate = &d
		}
	}
	if payload.InsuredDeclaredValue != nil {
		if *payload.InsuredDeclaredValue < 0 {
			writeError(w, http.StatusBadRequest, "insuredDeclaredValueInr cannot be negative")
			return
		}
		input.InsuredDeclaredValue = payload.InsuredDeclaredValue
	}
	if payload.NoClaimBonusPercent != nil {
		if !motor.IsValidNCBSlab(*payload.NoClaimBonusPercent) {
			writeError(w, http.StatusBadRequest, "noClaimBonusPercent must be 0, 20, 25, 35, 45, or 50")
			return
		}
		input.NoClaimBonusPercent = payload.NoClaimBonusPercent
	}
	input.ClaimTakenPreviousYear = payload.ClaimTakenPreviousYear
	if payload.Addons != nil {
		addons, err := motor.NormalizeAddons(payload.Addons)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.Addons = addons
		input.HasAddons = true
	}
	if payload.OwnDamagePremiumINR != nil {
		if *payload.OwnDamagePremiumINR < 0 {
			writeError(w, http.StatusBadRequest, "ownDamagePremiumInr cannot be negative")
			return
		}
		input.OwnDamagePremiumINR = payload.OwnDamagePremiumINR
	}
	if payload.ThirdPartyPremiumINR != nil {
		if *payload.ThirdPartyPremiumINR < 0 {
			writeError(w, http.StatusBadRequest, "thirdPartyPremiumInr cannot be negative")
			return
		}
		input.ThirdPartyPremiumINR = payload.ThirdPartyPremiumINR
	}
	if payload.NetPremiumINR != nil {
		if *payload.NetPremiumINR < 0 {
			writeError(w, http.StatusBadRequest, "netPremiumInr cannot be negative")
			return
		}
		input.NetPremiumINR = payload.NetPremiumINR
	}
	if payload.GSTAmountINR != nil {
		if *payload.GSTAmountINR < 0 {
			writeError(w, http.StatusBadRequest, "gstAmountInr cannot be negative")
			return
		}
		input.GSTAmountINR = payload.GSTAmountINR
	}
	if payload.GrossPremiumINR != nil {
		if *payload.GrossPremiumINR < 0 {
			writeError(w, http.StatusBadRequest, "grossPremiumInr cannot be negative")
			return
		}
		input.GrossPremiumINR = payload.GrossPremiumINR
	}
	if payload.RenewalStatus != nil {
		st := strings.ToUpper(strings.TrimSpace(*payload.RenewalStatus))
		if !motor.IsValidRenewalStatus(st) {
			writeError(w, http.StatusBadRequest, "invalid renewalStatus")
			return
		}
		input.RenewalStatus = &st
	}
	if payload.NextFollowupDate != nil {
		if strings.TrimSpace(*payload.NextFollowupDate) == "" {
			input.ClearFollowupDate = true
		} else {
			d, err := motor.ParseISODate(*payload.NextFollowupDate)
			if err != nil {
				writeError(w, http.StatusBadRequest, "nextFollowupDate: "+err.Error())
				return
			}
			input.NextFollowupDate = &d
		}
	}
	if payload.FollowupNotes != nil {
		v, err := validateOptionalString("followupNotes", *payload.FollowupNotes, motor.MaxNotesLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.FollowupNotes = &v
	}

	updated, err := h.store.UpdatePolicy(r.Context(), policyID, input, motor.TodayIST(h.nowFunc()))
	if err != nil {
		h.writeStoreError(w, err, "failed to update policy")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"policy": updated})
}

type updateFollowupRequest struct {
	RenewalStatus        *string `json:"renewalStatus"`
	NextFollowupDate     *string `json:"nextFollowupDate"`
	FollowupNotes        *string `json:"followupNotes"`
	MarkWhatsAppReminded bool    `json:"markWhatsappReminded"`
}

func (h *MotorHandler) handleUpdatePolicyFollowup(w http.ResponseWriter, r *http.Request) {
	policyID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(policyID) {
		writeError(w, http.StatusBadRequest, "invalid policy ID")
		return
	}

	var payload updateFollowupRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	input := motor.UpdateFollowupInput{
		MarkWhatsAppReminded: payload.MarkWhatsAppReminded,
	}
	if payload.RenewalStatus != nil {
		st := strings.ToUpper(strings.TrimSpace(*payload.RenewalStatus))
		if !motor.IsValidRenewalStatus(st) {
			writeError(w, http.StatusBadRequest, "invalid renewalStatus")
			return
		}
		input.RenewalStatus = &st
	}
	if payload.NextFollowupDate != nil {
		if strings.TrimSpace(*payload.NextFollowupDate) == "" {
			input.ClearFollowupDate = true
		} else {
			d, err := motor.ParseISODate(*payload.NextFollowupDate)
			if err != nil {
				writeError(w, http.StatusBadRequest, "nextFollowupDate: "+err.Error())
				return
			}
			input.NextFollowupDate = &d
		}
	}
	if payload.FollowupNotes != nil {
		v, err := validateOptionalString("followupNotes", *payload.FollowupNotes, motor.MaxNotesLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.FollowupNotes = &v
	}

	updated, err := h.store.UpdatePolicyFollowup(r.Context(), policyID, input, motor.TodayIST(h.nowFunc()))
	if err != nil {
		h.writeStoreError(w, err, "failed to update followup")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"policy": updated})
}

type renewPolicyRequest struct {
	InsurerName            *string  `json:"insurerName"`
	PolicyNumber           string   `json:"policyNumber"`
	PolicyType             *string  `json:"policyType"`
	PolicyStartDate        *string  `json:"policyStartDate"`
	PolicyExpiryDate       *string  `json:"policyExpiryDate"`
	ThirdPartyExpiryDate   *string  `json:"thirdPartyExpiryDate"`
	InsuredDeclaredValue   *float64 `json:"insuredDeclaredValueInr"`
	NoClaimBonusPercent    *int     `json:"noClaimBonusPercent"`
	ClaimTakenPreviousYear bool     `json:"claimTakenPreviousYear"`
	Addons                 []string `json:"addons"`
	OwnDamagePremiumINR    float64  `json:"ownDamagePremiumInr"`
	ThirdPartyPremiumINR   float64  `json:"thirdPartyPremiumInr"`
	GSTAmountINR           *float64 `json:"gstAmountInr"`
	GrossPremiumINR        *float64 `json:"grossPremiumInr"`
	FollowupNotes          string   `json:"followupNotes"`
}

func (h *MotorHandler) handleRenewPolicy(w http.ResponseWriter, r *http.Request) {
	session, _ := SessionFromContext(r.Context())
	oldPolicyID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(oldPolicyID) {
		writeError(w, http.StatusBadRequest, "invalid policy ID")
		return
	}

	var payload renewPolicyRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	policyNumber, err := validateOptionalString("policyNumber", strings.ToUpper(payload.PolicyNumber), motor.MaxPolicyNumberLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	notes, err := validateOptionalString("followupNotes", payload.FollowupNotes, motor.MaxNotesLength)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	input := motor.RenewPolicyInput{
		PolicyNumber:           policyNumber,
		ClaimTakenPreviousYear: payload.ClaimTakenPreviousYear,
		OwnDamagePremiumINR:    payload.OwnDamagePremiumINR,
		ThirdPartyPremiumINR:   payload.ThirdPartyPremiumINR,
		GSTOverride:            payload.GSTAmountINR,
		GrossOverride:          payload.GrossPremiumINR,
		FollowupNotes:          notes,
		CreatedByUser:          session.User.ID,
	}

	if payload.InsurerName != nil {
		v, err := validateBoundedString("insurerName", *payload.InsurerName, 2, motor.MaxInsurerNameLength)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.InsurerName = &v
	}
	if payload.PolicyType != nil {
		pt := strings.ToUpper(strings.TrimSpace(*payload.PolicyType))
		if !motor.IsValidPolicyType(pt) {
			writeError(w, http.StatusBadRequest, "invalid policyType")
			return
		}
		input.PolicyType = &pt
	}
	if payload.PolicyStartDate != nil && strings.TrimSpace(*payload.PolicyStartDate) != "" {
		d, err := motor.ParseISODate(*payload.PolicyStartDate)
		if err != nil {
			writeError(w, http.StatusBadRequest, "policyStartDate: "+err.Error())
			return
		}
		input.PolicyStartDate = &d
	}
	if payload.PolicyExpiryDate != nil && strings.TrimSpace(*payload.PolicyExpiryDate) != "" {
		d, err := motor.ParseISODate(*payload.PolicyExpiryDate)
		if err != nil {
			writeError(w, http.StatusBadRequest, "policyExpiryDate: "+err.Error())
			return
		}
		input.PolicyExpiryDate = &d
	}
	if payload.ThirdPartyExpiryDate != nil && strings.TrimSpace(*payload.ThirdPartyExpiryDate) != "" {
		d, err := motor.ParseISODate(*payload.ThirdPartyExpiryDate)
		if err != nil {
			writeError(w, http.StatusBadRequest, "thirdPartyExpiryDate: "+err.Error())
			return
		}
		input.ThirdPartyExpiryDate = &d
	}
	if payload.InsuredDeclaredValue != nil {
		if *payload.InsuredDeclaredValue < 0 {
			writeError(w, http.StatusBadRequest, "insuredDeclaredValueInr cannot be negative")
			return
		}
		input.InsuredDeclaredValue = payload.InsuredDeclaredValue
	}
	if payload.NoClaimBonusPercent != nil {
		if !motor.IsValidNCBSlab(*payload.NoClaimBonusPercent) {
			writeError(w, http.StatusBadRequest, "noClaimBonusPercent must be 0, 20, 25, 35, 45, or 50")
			return
		}
		input.NoClaimBonusPercent = payload.NoClaimBonusPercent
	}
	if payload.Addons != nil {
		addons, err := motor.NormalizeAddons(payload.Addons)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		input.Addons = addons
		input.HasAddons = true
	}

	renewedPolicy, err := h.store.RenewPolicy(r.Context(), oldPolicyID, input, motor.TodayIST(h.nowFunc()))
	if err != nil {
		h.writeStoreError(w, err, "failed to renew policy")
		return
	}

	h.writeAudit(
		r.Context(),
		session,
		"POLICY_RENEWED",
		"policy",
		renewedPolicy.ID,
		map[string]any{"previousPolicyId": oldPolicyID},
		extractClientIP(r),
	)

	writeJSON(w, http.StatusCreated, map[string]any{
		"previousPolicyId": oldPolicyID,
		"policy":           renewedPolicy,
	})
}

func (h *MotorHandler) handleDeletePolicy(w http.ResponseWriter, r *http.Request) {
	session, _ := SessionFromContext(r.Context())
	policyID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(policyID) {
		writeError(w, http.StatusBadRequest, "invalid policy ID")
		return
	}

	if err := h.store.DeletePolicy(r.Context(), policyID); err != nil {
		h.writeStoreError(w, err, "failed to delete policy")
		return
	}
	h.writeAudit(r.Context(), session, "POLICY_DELETED", "policy", policyID, nil, extractClientIP(r))
	w.WriteHeader(http.StatusNoContent)
}

func (h *MotorHandler) writeStoreError(w http.ResponseWriter, err error, fallbackMessage string) {
	switch {
	case errors.Is(err, motor.ErrNotFound):
		writeError(w, http.StatusNotFound, err.Error())
	case errors.Is(err, motor.ErrDuplicateMobile),
		errors.Is(err, motor.ErrDuplicateRegistration),
		errors.Is(err, motor.ErrHasDependentRecords),
		errors.Is(err, motor.ErrAlreadyRenewed):
		writeError(w, http.StatusConflict, err.Error())
	case errors.Is(err, motor.ErrInvalidDateRange),
		errors.Is(err, motor.ErrInvalidPremium):
		writeError(w, http.StatusBadRequest, err.Error())
	default:
		h.logger.Error(fallbackMessage, "error", err)
		writeError(w, http.StatusInternalServerError, fallbackMessage)
	}
}

func (h *MotorHandler) writeAudit(
	ctx context.Context,
	session auth.AuthenticatedSession,
	action string,
	entityType string,
	entityID string,
	metadata map[string]any,
	ipAddress string,
) {
	if h.auditWriter == nil {
		return
	}
	if err := h.auditWriter.WriteAuditLog(ctx, &session.User.ID, action, entityType, &entityID, metadata, ipAddress); err != nil {
		h.logger.Warn("failed to write audit log", "action", action, "error", err)
	}
}

func parsePagination(r *http.Request) (limit int, offset int) {
	limit = motor.DefaultPageLimit
	if rawLimit := strings.TrimSpace(r.URL.Query().Get("limit")); rawLimit != "" {
		if parsed, err := strconv.Atoi(rawLimit); err == nil {
			if parsed < 1 {
				limit = 1
			} else if parsed > motor.MaxPageLimit {
				limit = motor.MaxPageLimit
			} else {
				limit = parsed
			}
		}
	}

	offset = 0
	if rawOffset := strings.TrimSpace(r.URL.Query().Get("offset")); rawOffset != "" {
		if parsed, err := strconv.Atoi(rawOffset); err == nil && parsed > 0 {
			offset = parsed
		}
	}
	return limit, offset
}

func validateBoundedString(fieldName, raw string, minLen, maxLen int) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) < minLen {
		return "", errors.New(fieldName + " is too short")
	}
	if len(trimmed) > maxLen {
		return "", errors.New(fieldName + " exceeds maximum allowed length")
	}
	return trimmed, nil
}

func validateOptionalString(fieldName, raw string, maxLen int) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) > maxLen {
		return "", errors.New(fieldName + " exceeds maximum allowed length")
	}
	return trimmed, nil
}
