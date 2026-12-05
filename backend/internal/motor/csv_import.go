package motor

import (
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"
)

const (
	MaxCSVImportBytes  = 2 * 1024 * 1024 // 2 MiB ceiling to protect low-RAM VPS
	MaxCSVImportRows   = 2000            // Max rows per single import batch
	MaxCSVPreviewItems = 20
)

type CSVRowError struct {
	RowNumber int    `json:"rowNumber"`
	Message   string `json:"message"`
}

type ParsedImportRow struct {
	RowNumber              int        `json:"rowNumber"`
	ClientFullName         string     `json:"clientFullName"`
	MobileNumber           string     `json:"mobileNumber"`
	WhatsAppNumber         *string    `json:"whatsappNumber,omitempty"`
	City                   string     `json:"city"`
	SubAgentName           string     `json:"subAgentName"`
	RegistrationNumber     string     `json:"registrationNumber"`
	IsUnregisteredNew      bool       `json:"isUnregisteredNew"`
	VehicleCategory        string     `json:"vehicleCategory"`
	MakeAndModel           string     `json:"makeAndModel"`
	FuelType               string     `json:"fuelType"`
	InsurerName            string     `json:"insurerName"`
	PolicyNumber           string     `json:"policyNumber"`
	PolicyType             string     `json:"policyType"`
	PolicyStartDate        string     `json:"policyStartDate"`
	PolicyExpiryDate       string     `json:"policyExpiryDate"`
	ThirdPartyExpiryDate   *string    `json:"thirdPartyExpiryDate,omitempty"`
	InsuredDeclaredValue   float64    `json:"insuredDeclaredValueInr"`
	NoClaimBonusPercent    int        `json:"noClaimBonusPercent"`
	OwnDamagePremiumINR    float64    `json:"ownDamagePremiumInr"`
	ThirdPartyPremiumINR   float64    `json:"thirdPartyPremiumInr"`
	NetPremiumINR          float64    `json:"netPremiumInr"`
	GSTAmountINR           float64    `json:"gstAmountInr"`
	GrossPremiumINR        float64    `json:"grossPremiumInr"`
	FollowupNotes          string     `json:"followupNotes"`
	startDateParsed        time.Time
	expiryDateParsed       time.Time
	thirdPartyExpiryParsed *time.Time
}

type CSVImportPreview struct {
	TotalRows   int               `json:"totalRows"`
	ValidCount  int               `json:"validCount"`
	ErrorCount  int               `json:"errorCount"`
	PreviewRows []ParsedImportRow `json:"previewRows"`
	RowErrors   []CSVRowError     `json:"rowErrors"`
}

type CSVImportCommitResult struct {
	TotalRows         int           `json:"totalRows"`
	ClientsCreated    int           `json:"clientsCreated"`
	ClientsMatched    int           `json:"clientsMatched"`
	VehiclesCreated   int           `json:"vehiclesCreated"`
	VehiclesMatched   int           `json:"vehiclesMatched"`
	PoliciesCreated   int           `json:"policiesCreated"`
	SkippedDuplicates int           `json:"skippedDuplicates"`
	ErrorCount        int           `json:"errorCount"`
	RowErrors         []CSVRowError `json:"rowErrors"`
}

var indianDateLayouts = []string{
	"2006-01-02",
	"02/01/2006",
	"2/1/2006",
	"02-01-2006",
	"2-1-2006",
	"02-Jan-2006",
	"2-Jan-2006",
	"02 Jan 2006",
	"2 Jan 2006",
	"02/Jan/2006",
	"2/Jan/2006",
	"02/01/06",
	"02-01-06",
}

// ParseFlexibleIndianDate accepts common Indian Excel date formats (DD/MM/YYYY, DD-MMM-YYYY, YYYY-MM-DD, etc.).
func ParseFlexibleIndianDate(raw string) (time.Time, error) {
	cleaned := strings.TrimSpace(raw)
	if cleaned == "" {
		return time.Time{}, errors.New("date is empty")
	}
	for _, layout := range indianDateLayouts {
		if parsed, err := time.Parse(layout, cleaned); err == nil {
			return time.Date(parsed.Year(), parsed.Month(), parsed.Day(), 0, 0, 0, 0, time.UTC), nil
		}
	}
	return time.Time{}, fmt.Errorf("unrecognized date %q (use DD/MM/YYYY or YYYY-MM-DD)", raw)
}

// ParseMotorCSV parses an Excel-exported UTF-8 CSV into normalized rows plus per-row validation errors.
func ParseMotorCSV(csvContent string) ([]ParsedImportRow, []CSVRowError, int, error) {
	trimmed := strings.TrimPrefix(csvContent, "\uFEFF")
	reader := csv.NewReader(strings.NewReader(trimmed))
	reader.FieldsPerRecord = -1
	reader.TrimLeadingSpace = true

	headers, err := reader.Read()
	if errors.Is(err, io.EOF) {
		return nil, nil, 0, errors.New("CSV file is empty")
	}
	if err != nil {
		return nil, nil, 0, fmt.Errorf("read CSV header: %w", err)
	}

	colIndex := mapCSVHeaders(headers)
	for _, required := range []string{"clientName", "mobileNumber", "registrationNumber", "insurerName", "policyExpiryDate"} {
		if _, ok := colIndex[required]; !ok {
			return nil, nil, 0, fmt.Errorf("missing required column for %s (download the sample CSV template to see expected headers)", required)
		}
	}

	validRows := make([]ParsedImportRow, 0)
	rowErrors := make([]CSVRowError, 0)
	totalDataRows := 0
	rowNumber := 1 // header is row 1; first data row is 2

	for {
		record, readErr := reader.Read()
		if errors.Is(readErr, io.EOF) {
			break
		}
		rowNumber++
		if readErr != nil {
			totalDataRows++
			rowErrors = append(rowErrors, CSVRowError{RowNumber: rowNumber, Message: "malformed CSV row: " + readErr.Error()})
			continue
		}

		if isBlankCSVRecord(record) {
			continue
		}
		totalDataRows++
		if totalDataRows > MaxCSVImportRows {
			return nil, nil, totalDataRows, fmt.Errorf("CSV exceeds %d rows per batch; please split into smaller files", MaxCSVImportRows)
		}

		parsedRow, rowErr := normalizeCSVRecord(rowNumber, record, colIndex)
		if rowErr != nil {
			rowErrors = append(rowErrors, CSVRowError{RowNumber: rowNumber, Message: rowErr.Error()})
			continue
		}
		validRows = append(validRows, parsedRow)
	}

	return validRows, rowErrors, totalDataRows, nil
}

func normalizeCSVRecord(rowNumber int, record []string, col map[string]int) (ParsedImportRow, error) {
	get := func(field string) string {
		idx, ok := col[field]
		if !ok || idx < 0 || idx >= len(record) {
			return ""
		}
		return strings.TrimSpace(record[idx])
	}

	clientName := get("clientName")
	if len(clientName) < 2 || len(clientName) > MaxFullNameLength {
		return ParsedImportRow{}, errors.New("client name must be 2–120 characters")
	}

	mobile, err := NormalizeIndianMobile(get("mobileNumber"))
	if err != nil {
		return ParsedImportRow{}, fmt.Errorf("mobile %q %w", get("mobileNumber"), err)
	}

	var whatsapp *string
	if rawWA := get("whatsappNumber"); rawWA != "" {
		normalizedWA, waErr := NormalizeIndianMobile(rawWA)
		if waErr != nil {
			return ParsedImportRow{}, fmt.Errorf("whatsapp %q %w", rawWA, waErr)
		}
		whatsapp = &normalizedWA
	}

	rawRC := get("registrationNumber")
	upperRC := strings.ToUpper(strings.TrimSpace(rawRC))
	isNew := upperRC == "NEW" || strings.HasPrefix(upperRC, "TEMP")
	regNo, err := NormalizeRegistrationNumber(rawRC, isNew)
	if err != nil {
		return ParsedImportRow{}, err
	}

	category := normalizeCategoryAlias(get("vehicleCategory"))
	makeAndModel := get("makeAndModel")
	if makeAndModel == "" {
		makeAndModel = "Motor Vehicle"
	}
	if len(makeAndModel) > MaxMakeAndModelLength {
		makeAndModel = makeAndModel[:MaxMakeAndModelLength]
	}

	fuelType := normalizeFuelAlias(get("fuelType"))

	insurerName := get("insurerName")
	if len(insurerName) < 2 || len(insurerName) > MaxInsurerNameLength {
		return ParsedImportRow{}, errors.New("insurer name must be 2–100 characters")
	}

	policyNumber := strings.ToUpper(get("policyNumber"))
	if len(policyNumber) > MaxPolicyNumberLength {
		policyNumber = policyNumber[:MaxPolicyNumberLength]
	}

	policyType := normalizePolicyTypeAlias(get("policyType"))

	expiryDate, err := ParseFlexibleIndianDate(get("policyExpiryDate"))
	if err != nil {
		return ParsedImportRow{}, fmt.Errorf("expiry date: %w", err)
	}

	var startDate time.Time
	if rawStart := get("policyStartDate"); rawStart != "" {
		startDate, err = ParseFlexibleIndianDate(rawStart)
		if err != nil {
			return ParsedImportRow{}, fmt.Errorf("start date: %w", err)
		}
	} else {
		// Common in Indian agency Excel sheets that only record expiry date: derive 1-year start date.
		startDate = expiryDate.AddDate(-1, 0, 1)
	}
	if expiryDate.Before(startDate) {
		return ParsedImportRow{}, ErrInvalidDateRange
	}

	var tpExpiry *time.Time
	var tpExpiryStr *string
	if rawTP := get("thirdPartyExpiryDate"); rawTP != "" {
		parsedTP, tpErr := ParseFlexibleIndianDate(rawTP)
		if tpErr != nil {
			return ParsedImportRow{}, fmt.Errorf("TP expiry date: %w", tpErr)
		}
		if !parsedTP.Before(startDate) {
			tpExpiry = &parsedTP
			formatted := FormatISODate(parsedTP)
			tpExpiryStr = &formatted
		}
	}

	idv, err := parseINRFloat(get("idv"))
	if err != nil {
		return ParsedImportRow{}, fmt.Errorf("IDV: %w", err)
	}

	ncb := parseNCBSlab(get("ncb"))
	odPrem, err := parseINRFloat(get("odPremium"))
	if err != nil {
		return ParsedImportRow{}, fmt.Errorf("OD premium: %w", err)
	}
	tpPrem, err := parseINRFloat(get("tpPremium"))
	if err != nil {
		return ParsedImportRow{}, fmt.Errorf("TP premium: %w", err)
	}
	grossInput, err := parseINRFloat(get("grossPremium"))
	if err != nil {
		return ParsedImportRow{}, fmt.Errorf("gross premium: %w", err)
	}

	odPrem, tpPrem = NormalizePolicyPremiumComponents(policyType, odPrem, tpPrem)
	var grossOverride *float64
	if grossInput > 0 {
		grossOverride = &grossInput
	}
	netINR, gstINR, grossINR, err := ComputePremiumTotals(odPrem, tpPrem, nil, grossOverride)
	if err != nil {
		return ParsedImportRow{}, err
	}
	if err := ValidatePolicyPremium(policyType, odPrem, tpPrem, netINR, gstINR, grossINR, true); err != nil {
		return ParsedImportRow{}, err
	}

	city := clampString(get("city"), MaxCityLength)
	subAgent := clampString(get("subAgentName"), MaxSubAgentNameLength)
	notes := clampString(get("followupNotes"), MaxNotesLength)

	return ParsedImportRow{
		RowNumber:              rowNumber,
		ClientFullName:         clientName,
		MobileNumber:           mobile,
		WhatsAppNumber:         whatsapp,
		City:                   city,
		SubAgentName:           subAgent,
		RegistrationNumber:     regNo,
		IsUnregisteredNew:      isNew,
		VehicleCategory:        category,
		MakeAndModel:           makeAndModel,
		FuelType:               fuelType,
		InsurerName:            insurerName,
		PolicyNumber:           policyNumber,
		PolicyType:             policyType,
		PolicyStartDate:        FormatISODate(startDate),
		PolicyExpiryDate:       FormatISODate(expiryDate),
		ThirdPartyExpiryDate:   tpExpiryStr,
		InsuredDeclaredValue:   idv,
		NoClaimBonusPercent:    ncb,
		OwnDamagePremiumINR:    odPrem,
		ThirdPartyPremiumINR:   tpPrem,
		NetPremiumINR:          netINR,
		GSTAmountINR:           gstINR,
		GrossPremiumINR:        grossINR,
		FollowupNotes:          notes,
		startDateParsed:        startDate,
		expiryDateParsed:       expiryDate,
		thirdPartyExpiryParsed: tpExpiry,
	}, nil
}

// CommitCSVImport upserts clients/vehicles and idempotently inserts policies in PostgreSQL.
func (s *Store) CommitCSVImport(
	ctx context.Context,
	rows []ParsedImportRow,
	actorUserID string,
) (CSVImportCommitResult, error) {
	result := CSVImportCommitResult{
		TotalRows: len(rows),
		RowErrors: make([]CSVRowError, 0),
	}

	for _, row := range rows {
		tx, err := s.pool.Begin(ctx)
		if err != nil {
			return result, fmt.Errorf("begin import row tx: %w", err)
		}

		// 1. Upsert client by normalized 10-digit Indian mobile number.
		var clientID string
		var clientInserted bool
		err = tx.QueryRow(
			ctx,
			`INSERT INTO clients (full_name, mobile_number, whatsapp_number, city, sub_agent_name, created_by_user_id)
			 VALUES ($1, $2, $3, $4, $5, $6)
			 ON CONFLICT (mobile_number) DO UPDATE
			   SET city = CASE WHEN clients.city = '' THEN EXCLUDED.city ELSE clients.city END,
			       sub_agent_name = CASE WHEN clients.sub_agent_name = '' THEN EXCLUDED.sub_agent_name ELSE clients.sub_agent_name END
			 RETURNING id, (xmax = 0)`,
			row.ClientFullName, row.MobileNumber, row.WhatsAppNumber, row.City, row.SubAgentName, actorUserID,
		).Scan(&clientID, &clientInserted)
		if err != nil {
			_ = tx.Rollback(ctx)
			result.RowErrors = append(result.RowErrors, CSVRowError{RowNumber: row.RowNumber, Message: "client upsert failed: " + err.Error()})
			continue
		}
		if clientInserted {
			result.ClientsCreated++
		} else {
			result.ClientsMatched++
		}

		// 2. Match or create vehicle.
		var vehicleID string
		if !row.IsUnregisteredNew {
			err = tx.QueryRow(
				ctx,
				`SELECT id FROM vehicles WHERE registration_number = $1 AND is_unregistered_new = FALSE LIMIT 1`,
				row.RegistrationNumber,
			).Scan(&vehicleID)
		}
		if vehicleID != "" {
			result.VehiclesMatched++
		} else {
			err = tx.QueryRow(
				ctx,
				`INSERT INTO vehicles (client_id, registration_number, is_unregistered_new, vehicle_category, make_and_model, fuel_type)
				 VALUES ($1, $2, $3, $4, $5, $6)
				 RETURNING id`,
				clientID, row.RegistrationNumber, row.IsUnregisteredNew, row.VehicleCategory, row.MakeAndModel, row.FuelType,
			).Scan(&vehicleID)
			if err != nil {
				_ = tx.Rollback(ctx)
				result.RowErrors = append(result.RowErrors, CSVRowError{RowNumber: row.RowNumber, Message: "vehicle insert failed: " + err.Error()})
				continue
			}
			result.VehiclesCreated++
		}

		// 3. Skip duplicate policy if same vehicle + expiry + insurer + policy_type already imported.
		var policyExists bool
		if err := tx.QueryRow(
			ctx,
			`SELECT EXISTS(
				SELECT 1 FROM policies
				WHERE vehicle_id = $1 AND policy_expiry_date = $2 AND LOWER(insurer_name) = LOWER($3) AND policy_type = $4
			)`,
			vehicleID, row.expiryDateParsed, row.InsurerName, row.PolicyType,
		).Scan(&policyExists); err != nil {
			_ = tx.Rollback(ctx)
			result.RowErrors = append(result.RowErrors, CSVRowError{RowNumber: row.RowNumber, Message: "policy dedup check failed"})
			continue
		}
		if policyExists {
			_ = tx.Commit(ctx)
			result.SkippedDuplicates++
			continue
		}

		var insertedPolicyID string
		err = tx.QueryRow(
			ctx,
			`INSERT INTO policies (
				vehicle_id, insurer_name, policy_number, policy_type,
				policy_start_date, policy_expiry_date, third_party_expiry_date,
				insured_declared_value_inr, no_claim_bonus_percent,
				own_damage_premium_inr, third_party_premium_inr, net_premium_inr, gst_amount_inr, gross_premium_inr,
				renewal_status, followup_notes, created_by_user_id
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'ACTIVE', $15, $16)
			RETURNING id`,
			vehicleID, row.InsurerName, row.PolicyNumber, row.PolicyType,
			row.startDateParsed, row.expiryDateParsed, row.thirdPartyExpiryParsed,
			row.InsuredDeclaredValue, row.NoClaimBonusPercent,
			row.OwnDamagePremiumINR, row.ThirdPartyPremiumINR, row.NetPremiumINR, row.GSTAmountINR, row.GrossPremiumINR,
			row.FollowupNotes, actorUserID,
		).Scan(&insertedPolicyID)
		if err != nil {
			_ = tx.Rollback(ctx)
			result.RowErrors = append(result.RowErrors, CSVRowError{RowNumber: row.RowNumber, Message: "policy insert failed: " + err.Error()})
			continue
		}

		if err := markSupersededPoliciesRenewed(ctx, tx, vehicleID, insertedPolicyID, row.PolicyType, row.expiryDateParsed); err != nil {
			_ = tx.Rollback(ctx)
			result.RowErrors = append(result.RowErrors, CSVRowError{RowNumber: row.RowNumber, Message: "supersede check failed: " + err.Error()})
			continue
		}

		if err := tx.Commit(ctx); err != nil {
			result.RowErrors = append(result.RowErrors, CSVRowError{RowNumber: row.RowNumber, Message: "commit failed: " + err.Error()})
			continue
		}
		result.PoliciesCreated++
	}

	result.ErrorCount = len(result.RowErrors)
	s.InvalidateSummaryCaches()
	return result, nil
}

// ExportRenewalsCSV streams matching motor policies to w as Excel-compatible UTF-8 CSV
// without buffering the entire archive in memory or silently truncating at 10,000 rows.
func (s *Store) ExportRenewalsCSV(
	ctx context.Context,
	w io.Writer,
	filter ExportRenewalsFilter,
	flush func(),
) (int, error) {
	// Write UTF-8 BOM so Microsoft Excel opens Indian/Devanagari names cleanly without garbling.
	if _, err := io.WriteString(w, "\uFEFF"); err != nil {
		return 0, err
	}

	writer := csv.NewWriter(w)
	if err := writer.Write([]string{
		"Client Name",
		"Mobile Number",
		"WhatsApp Number",
		"City",
		"Sub-Agent",
		"Vehicle No",
		"Category",
		"Make & Model",
		"Fuel",
		"Insurer",
		"Policy Number",
		"Policy Type",
		"Start Date",
		"Expiry Date",
		"TP Expiry Date",
		"IDV (INR)",
		"NCB %",
		"OD Premium",
		"TP Premium",
		"GST",
		"Gross Premium",
		"Renewal Status",
		"Follow-up Notes",
	}); err != nil {
		return 0, err
	}

	whereClauses := []string{"1=1"}
	args := make([]any, 0, 3)
	if filter.FromDate != nil {
		args = append(args, *filter.FromDate)
		whereClauses = append(whereClauses, fmt.Sprintf("p.policy_expiry_date >= $%d::date", len(args)))
	}
	if filter.ToDate != nil {
		args = append(args, *filter.ToDate)
		whereClauses = append(whereClauses, fmt.Sprintf("p.policy_expiry_date <= $%d::date", len(args)))
	}
	if status := strings.ToUpper(strings.TrimSpace(filter.Status)); status != "" {
		args = append(args, status)
		whereClauses = append(whereClauses, fmt.Sprintf("p.renewal_status = $%d", len(args)))
	}

	exportSQL := fmt.Sprintf(`
		SELECT
			c.full_name, c.mobile_number, COALESCE(c.whatsapp_number, ''), c.city, c.sub_agent_name,
			v.registration_number, v.vehicle_category, v.make_and_model, v.fuel_type,
			p.insurer_name, p.policy_number, p.policy_type,
			p.policy_start_date, p.policy_expiry_date, p.third_party_expiry_date,
			p.insured_declared_value_inr::float8, p.no_claim_bonus_percent,
			p.own_damage_premium_inr::float8, p.third_party_premium_inr::float8,
			p.gst_amount_inr::float8, p.gross_premium_inr::float8,
			p.renewal_status, p.followup_notes
		FROM policies p
		INNER JOIN vehicles v ON v.id = p.vehicle_id
		INNER JOIN clients c ON c.id = v.client_id
		WHERE %s
		ORDER BY p.policy_expiry_date ASC, p.id ASC
	`, strings.Join(whereClauses, " AND "))

	rows, err := s.pool.Query(ctx, exportSQL, args...)
	if err != nil {
		return 0, fmt.Errorf("export renewals query: %w", err)
	}
	defer rows.Close()

	exportedCount := 0
	for rows.Next() {
		var (
			clientName, mobile, whatsapp, city, subAgent string
			regNo, cat, model, fuel                      string
			insurer, polNo, polType                      string
			startDate, expiryDate                        time.Time
			tpExpiry                                     *time.Time
			idv, od, tp, gst, gross                      float64
			ncb                                          int
			status, notes                                string
		)
		if err := rows.Scan(
			&clientName, &mobile, &whatsapp, &city, &subAgent,
			&regNo, &cat, &model, &fuel,
			&insurer, &polNo, &polType,
			&startDate, &expiryDate, &tpExpiry,
			&idv, &ncb, &od, &tp, &gst, &gross,
			&status, &notes,
		); err != nil {
			return exportedCount, fmt.Errorf("scan export row: %w", err)
		}

		tpStr := ""
		if tpExpiry != nil {
			tpStr = FormatISODate(*tpExpiry)
		}

		if err := writer.Write([]string{
			escapeCSVFormula(clientName),
			mobile,
			whatsapp,
			escapeCSVFormula(city),
			escapeCSVFormula(subAgent),
			regNo,
			cat,
			escapeCSVFormula(model),
			fuel,
			escapeCSVFormula(insurer),
			escapeCSVFormula(polNo),
			polType,
			FormatISODate(startDate),
			FormatISODate(expiryDate),
			tpStr,
			fmt.Sprintf("%.2f", idv),
			strconv.Itoa(ncb),
			fmt.Sprintf("%.2f", od),
			fmt.Sprintf("%.2f", tp),
			fmt.Sprintf("%.2f", gst),
			fmt.Sprintf("%.2f", gross),
			status,
			escapeCSVFormula(notes),
		}); err != nil {
			return exportedCount, err
		}
		exportedCount++
		if exportedCount%500 == 0 {
			writer.Flush()
			if err := writer.Error(); err != nil {
				return exportedCount, err
			}
			if flush != nil {
				flush()
			}
		}
	}
	if err := rows.Err(); err != nil {
		return exportedCount, err
	}

	writer.Flush()
	if flush != nil {
		flush()
	}
	return exportedCount, writer.Error()
}

func mapCSVHeaders(headers []string) map[string]int {
	aliases := map[string]string{
		"clientname": "clientName", "customername": "clientName", "name": "clientName", "fullname": "clientName", "ownername": "clientName", "insuredname": "clientName",
		"mobilenumber": "mobileNumber", "mobile": "mobileNumber", "phone": "mobileNumber", "phonenumber": "mobileNumber", "contact": "mobileNumber", "contactno": "mobileNumber",
		"whatsappnumber": "whatsappNumber", "whatsapp": "whatsappNumber", "whatsappno": "whatsappNumber",
		"city": "city", "location": "city",
		"subagentname": "subAgentName", "subagent": "subAgentName", "posp": "subAgentName", "pospname": "subAgentName", "agent": "subAgentName",
		"registrationnumber": "registrationNumber", "vehicleno": "registrationNumber", "vehiclenumber": "registrationNumber", "regno": "registrationNumber", "rcno": "registrationNumber", "rcnumber": "registrationNumber", "registrationno": "registrationNumber",
		"vehiclecategory": "vehicleCategory", "category": "vehicleCategory", "vehicletype": "vehicleCategory", "class": "vehicleCategory",
		"makeandmodel": "makeAndModel", "makemodel": "makeAndModel", "model": "makeAndModel", "vehiclemodel": "makeAndModel", "vehicle": "makeAndModel",
		"fueltype": "fuelType", "fuel": "fuelType",
		"insurername": "insurerName", "insurer": "insurerName", "company": "insurerName", "insurancecompany": "insurerName",
		"policynumber": "policyNumber", "policyno": "policyNumber",
		"policytype": "policyType", "covertype": "policyType", "plan": "policyType",
		"policystartdate": "policyStartDate", "startdate": "policyStartDate", "rsd": "policyStartDate", "fromdate": "policyStartDate",
		"policyexpirydate": "policyExpiryDate", "expirydate": "policyExpiryDate", "duedate": "policyExpiryDate", "renewaldate": "policyExpiryDate", "enddate": "policyExpiryDate", "todate": "policyExpiryDate",
		"thirdpartyexpirydate": "thirdPartyExpiryDate", "tpexpirydate": "thirdPartyExpiryDate", "tpenddate": "thirdPartyExpiryDate",
		"idv": "idv", "idvinr": "idv", "insureddeclaredvalue": "idv", "insureddeclaredvalueinr": "idv",
		"ncb": "ncb", "ncbpercent": "ncb", "noclaimbonus": "ncb", "noclaimbonuspercent": "ncb",
		"odpremium": "odPremium", "od": "odPremium", "owndamagepremium": "odPremium", "owndamagepremiuminr": "odPremium",
		"tppremium": "tpPremium", "tp": "tpPremium", "thirdpartypremium": "tpPremium", "thirdpartypremiuminr": "tpPremium",
		"grosspremium": "grossPremium", "grosspremiuminr": "grossPremium", "premium": "grossPremium", "totalpremium": "grossPremium", "amount": "grossPremium",
		"followupnotes": "followupNotes", "notes": "followupNotes", "remarks": "followupNotes",
	}

	result := make(map[string]int, len(headers))
	for i, raw := range headers {
		clean := strings.ToLower(nonAlnumStripper.ReplaceAllString(strings.TrimPrefix(raw, "\uFEFF"), ""))
		if canonical, ok := aliases[clean]; ok {
			if _, exists := result[canonical]; !exists {
				result[canonical] = i
			}
		}
	}
	return result
}

func isBlankCSVRecord(record []string) bool {
	for _, cell := range record {
		if strings.TrimSpace(cell) != "" {
			return false
		}
	}
	return true
}

func normalizeCategoryAlias(raw string) string {
	clean := strings.ToUpper(strings.TrimSpace(raw))
	switch clean {
	case "2W", "BIKE", "SCOOTER", "TWO WHEELER", "TWOWHEELER", "MOTORCYCLE", "MCYCLE":
		return VehicleCategory2W
	case "GCV", "TRUCK", "TEMPO", "GOODS", "PICKUP", "COMMERCIAL", "DUMPER":
		return VehicleCategoryGCV
	case "PCV", "TAXI", "AUTO", "BUS", "CAB", "PASSENGER", "E-RICKSHAW", "ERICKSHAW":
		return VehicleCategoryPCV
	case "MISC_D", "MISC-D", "MISCD", "MISC", "TRACTOR", "JCB", "CRANE", "AMBULANCE":
		return VehicleCategoryMiscD
	default:
		return VehicleCategory4WPrivate
	}
}

func normalizeFuelAlias(raw string) string {
	clean := strings.ToUpper(strings.TrimSpace(raw))
	if IsValidFuelType(clean) {
		return clean
	}
	if strings.Contains(clean, "ELECTRIC") {
		return FuelTypeEV
	}
	return FuelTypePetrol
}

func normalizePolicyTypeAlias(raw string) string {
	clean := strings.ToUpper(strings.TrimSpace(raw))
	switch clean {
	case "SAOD", "OD", "OD ONLY", "STANDALONE OD", "STANDALONEOD":
		return PolicyTypeSAOD
	case "TP_ONLY", "TP", "TP ONLY", "THIRD PARTY", "THIRDPARTY", "LIABILITY":
		return PolicyTypeTPOnly
	default:
		return PolicyTypeComprehensive
	}
}

func parseINRFloat(raw string) (float64, error) {
	cleaned := strings.TrimSpace(raw)
	if cleaned == "" || cleaned == "-" {
		return 0, nil
	}
	cleaned = strings.NewReplacer("₹", "", "Rs.", "", "Rs", "", "INR", "", ",", "", " ", "").Replace(cleaned)
	val, err := strconv.ParseFloat(cleaned, 64)
	if err != nil || val < 0 {
		return 0, fmt.Errorf("invalid amount %q", raw)
	}
	return roundPaise(val), nil
}

func parseNCBSlab(raw string) int {
	cleaned := strings.TrimSuffix(strings.TrimSpace(raw), "%")
	val, err := strconv.Atoi(strings.TrimSpace(cleaned))
	if err != nil || !IsValidNCBSlab(val) {
		return 0
	}
	return val
}

func clampString(s string, maxLen int) string {
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen]
}

// escapeCSVFormula neutralizes spreadsheet formula injection (=, +, -, @) in exported text cells.
func escapeCSVFormula(s string) string {
	if s == "" {
		return s
	}
	switch s[0] {
	case '=', '+', '-', '@', '\t', '\r':
		return "'" + s
	default:
		return s
	}
}
