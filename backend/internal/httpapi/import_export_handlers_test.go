package httpapi

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"testing"
	"time"

	"patrakosh/backend/internal/auth"
)

func TestImportExportRoutesAreOwnerOnlyAndPreviewWorks(t *testing.T) {
	ownerToken := "pk_imp_owner"
	staffToken := "pk_imp_staff"
	lookup := stubSessionLookup{
		sessions: map[string]auth.AuthenticatedSession{
			auth.HashSessionToken(ownerToken): {
				SessionID: "s-owner",
				ExpiresAt: time.Now().Add(time.Hour),
				User:      auth.User{ID: "11111111-1111-1111-1111-111111111111", Role: auth.RoleOwner, IsActive: true},
			},
			auth.HashSessionToken(staffToken): {
				SessionID: "s-staff",
				ExpiresAt: time.Now().Add(time.Hour),
				User:      auth.User{ID: "22222222-2222-2222-2222-222222222222", Role: auth.RoleStaff, IsActive: true},
			},
		},
	}

	mux := http.NewServeMux()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	NewImportExportHandler(nil, lookup, nil, logger).RegisterRoutes(mux)

	samplePayload := `{"csvContent":"Client Name,Mobile,Vehicle No,Category,Model,Insurer,Expiry Date,Premium\nRahul Sharma,9811245678,DL8CAF4921,Car,Creta,HDFC ERGO,15/12/2026,16480"}`

	// 1. STAFF blocked on preview, commit, and export (403 Forbidden)
	if rec := doJSONRequest(mux, http.MethodPost, "/api/v1/import/csv/preview", samplePayload, staffToken); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for STAFF preview, got %d", rec.Code)
	}
	if rec := doJSONRequest(mux, http.MethodPost, "/api/v1/import/csv/commit", samplePayload, staffToken); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for STAFF commit, got %d", rec.Code)
	}
	if rec := doJSONRequest(mux, http.MethodGet, "/api/v1/export/renewals.csv", "", staffToken); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for STAFF CSV export, got %d", rec.Code)
	}

	// 2. OWNER gets dry-run preview cleanly (200 OK)
	recOwner := doJSONRequest(mux, http.MethodPost, "/api/v1/import/csv/preview", samplePayload, ownerToken)
	if recOwner.Code != http.StatusOK {
		t.Fatalf("expected 200 for OWNER CSV preview, got %d: %s", recOwner.Code, recOwner.Body.String())
	}
	var preview struct {
		TotalRows  int `json:"totalRows"`
		ValidCount int `json:"validCount"`
		ErrorCount int `json:"errorCount"`
	}
	if err := json.Unmarshal(recOwner.Body.Bytes(), &preview); err != nil {
		t.Fatalf("decode preview JSON: %v", err)
	}
	if preview.TotalRows != 1 || preview.ValidCount != 1 || preview.ErrorCount != 0 {
		t.Fatalf("unexpected preview counts: %+v", preview)
	}
}
