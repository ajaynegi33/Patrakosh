package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"time"

	"patrakosh/backend/internal/motor"
)

// ImportExportHandler serves OWNER-only CSV migration import and backup export routes.
type ImportExportHandler struct {
	store       *motor.Store
	sessions    SessionLookup
	auditWriter AuditWriter
	logger      *slog.Logger
	nowFunc     func() time.Time
}

func NewImportExportHandler(
	store *motor.Store,
	sessions SessionLookup,
	auditWriter AuditWriter,
	logger *slog.Logger,
) *ImportExportHandler {
	return &ImportExportHandler{
		store:       store,
		sessions:    sessions,
		auditWriter: auditWriter,
		logger:      logger,
		nowFunc:     time.Now,
	}
}

func (h *ImportExportHandler) RegisterRoutes(mux *http.ServeMux) {
	requireOwner := func(next http.Handler) http.Handler {
		return RequireAuth(h.sessions)(RequireOwner(next))
	}

	mux.Handle("POST /api/v1/import/csv/preview", requireOwner(http.HandlerFunc(h.handleCSVPreview)))
	mux.Handle("POST /api/v1/import/csv/commit", requireOwner(http.HandlerFunc(h.handleCSVCommit)))
	mux.Handle("GET /api/v1/export/renewals.csv", requireOwner(http.HandlerFunc(h.handleCSVExport)))
}

type csvImportRequest struct {
	CSVContent string `json:"csvContent"`
}

func (h *ImportExportHandler) handleCSVPreview(w http.ResponseWriter, r *http.Request) {
	csvContent, err := readCSVPayload(w, r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	validRows, rowErrors, totalRows, err := motor.ParseMotorCSV(csvContent)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	previewLimit := motor.MaxCSVPreviewItems
	if len(validRows) < previewLimit {
		previewLimit = len(validRows)
	}

	writeJSON(w, http.StatusOK, motor.CSVImportPreview{
		TotalRows:   totalRows,
		ValidCount:  len(validRows),
		ErrorCount:  len(rowErrors),
		PreviewRows: validRows[:previewLimit],
		RowErrors:   rowErrors,
	})
}

func (h *ImportExportHandler) handleCSVCommit(w http.ResponseWriter, r *http.Request) {
	session, _ := SessionFromContext(r.Context())

	csvContent, err := readCSVPayload(w, r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	validRows, parseErrors, totalRows, err := motor.ParseMotorCSV(csvContent)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if len(validRows) == 0 {
		writeError(w, http.StatusBadRequest, "no valid rows found to import")
		return
	}

	result, err := h.store.CommitCSVImport(r.Context(), validRows, session.User.ID)
	if err != nil {
		h.logger.Error("csv import commit failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to import CSV rows")
		return
	}

	result.TotalRows = totalRows
	result.RowErrors = append(parseErrors, result.RowErrors...)
	result.ErrorCount = len(result.RowErrors)

	if h.auditWriter != nil {
		_ = h.auditWriter.WriteAuditLog(
			r.Context(),
			&session.User.ID,
			"CSV_IMPORT_COMMITTED",
			"import",
			nil,
			map[string]any{
				"totalRows":         result.TotalRows,
				"clientsCreated":    result.ClientsCreated,
				"vehiclesCreated":   result.VehiclesCreated,
				"policiesCreated":   result.PoliciesCreated,
				"skippedDuplicates": result.SkippedDuplicates,
				"errorCount":        result.ErrorCount,
			},
			extractClientIP(r),
		)
	}

	writeJSON(w, http.StatusCreated, result)
}

func (h *ImportExportHandler) handleCSVExport(w http.ResponseWriter, r *http.Request) {
	session, _ := SessionFromContext(r.Context())

	var buf bytes.Buffer
	exportedCount, err := h.store.ExportRenewalsCSV(r.Context(), &buf)
	if err != nil {
		h.logger.Error("csv export failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to export renewals CSV")
		return
	}

	if h.auditWriter != nil {
		_ = h.auditWriter.WriteAuditLog(
			r.Context(),
			&session.User.ID,
			"CSV_EXPORTED",
			"export",
			nil,
			map[string]any{"exportedCount": exportedCount},
			extractClientIP(r),
		)
	}

	todayStr := motor.FormatISODate(motor.TodayIST(h.nowFunc()))
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="patrakosh-renewals-%s.csv"`, todayStr))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(buf.Bytes())
}

// readCSVPayload supports JSON { "csvContent": "..." } capped at 2 MiB + JSON overhead.
func readCSVPayload(w http.ResponseWriter, r *http.Request) (string, error) {
	const maxRequestBytes = motor.MaxCSVImportBytes + 64*1024
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBytes)

	var payload csvImportRequest
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&payload); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			return "", errors.New("CSV file exceeds the 2 MB batch limit")
		}
		if errors.Is(err, io.EOF) {
			return "", errors.New("request body cannot be empty")
		}
		return "", errors.New("expected JSON body with csvContent")
	}
	if len(payload.CSVContent) == 0 {
		return "", errors.New("csvContent cannot be empty")
	}
	if len(payload.CSVContent) > motor.MaxCSVImportBytes {
		return "", errors.New("CSV file exceeds the 2 MB batch limit")
	}
	return payload.CSVContent, nil
}
