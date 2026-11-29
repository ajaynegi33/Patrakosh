package httpapi

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"patrakosh/backend/internal/auth"
)

type stubObjectStorage struct{}

func (stubObjectStorage) PresignPut(objectKey, contentType string, _ time.Duration) (string, error) {
	return "https://r2.example.test/" + objectKey, nil
}
func (stubObjectStorage) PresignGet(objectKey, _ string, _ bool, _ time.Duration) (string, error) {
	return "https://r2.example.test/" + objectKey, nil
}
func (stubObjectStorage) HeadObject(_ context.Context, _ string) (int64, bool, error) {
	return 120000, true, nil
}
func (stubObjectStorage) DeleteObject(_ context.Context, _ string) error { return nil }

func TestDocumentHandlersValidationUIDAIAndRBAC(t *testing.T) {
	ownerToken := "pk_doc_owner"
	staffToken := "pk_doc_staff"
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

	logger := slog.New(slog.NewTextHandler(io.Discard, nil))

	// 1. Unconfigured R2 returns 503 cleanly.
	unconfiguredMux := http.NewServeMux()
	NewDocumentHandler(nil, nil, lookup, nil, logger).RegisterRoutes(unconfiguredMux)
	rec503 := doJSONRequest(unconfiguredMux, http.MethodPost, "/api/v1/documents/presign-upload", `{}`, ownerToken)
	if rec503.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when R2 is unconfigured, got %d", rec503.Code)
	}

	// Configured R2 mux for validation & RBAC checks.
	mux := http.NewServeMux()
	NewDocumentHandler(nil, stubObjectStorage{}, lookup, nil, logger).RegisterRoutes(mux)
	validHash := strings.Repeat("b", 64)
	validClient := "33333333-3333-3333-3333-333333333333"

	// 2. Unsupported MIME type -> 400
	badMime := `{"clientId":"` + validClient + `","documentType":"PAN","originalFileName":"virus.exe","mimeType":"application/x-msdownload","compressedSizeBytes":1024,"sha256Hash":"` + validHash + `"}`
	if rec := doJSONRequest(mux, http.MethodPost, "/api/v1/documents/presign-upload", badMime, ownerToken); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for disallowed MIME type, got %d", rec.Code)
	}

	// 3. Oversized image (>2 MiB) -> 400
	hugeImage := `{"clientId":"` + validClient + `","documentType":"RC_FRONT","originalFileName":"rc.webp","mimeType":"image/webp","compressedSizeBytes":3000000,"sha256Hash":"` + validHash + `"}`
	if rec := doJSONRequest(mux, http.MethodPost, "/api/v1/documents/presign-upload", hugeImage, ownerToken); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for >2 MiB image, got %d", rec.Code)
	}

	// 4. UIDAI: MASKED_AADHAAR without aadhaarMaskedConfirmed: true -> 400
	unconfirmedAadhaar := `{"clientId":"` + validClient + `","documentType":"MASKED_AADHAAR","originalFileName":"aadhaar.webp","mimeType":"image/webp","compressedSizeBytes":150000,"sha256Hash":"` + validHash + `","aadhaarLastFourDigits":"1234","aadhaarMaskedConfirmed":false}`
	if rec := doJSONRequest(mux, http.MethodPost, "/api/v1/documents/presign-upload", unconfirmedAadhaar, ownerToken); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when aadhaarMaskedConfirmed is false, got %d", rec.Code)
	}

	// 5. UIDAI: full 12-digit Aadhaar rejected -> 400
	full12DigitAadhaar := `{"clientId":"` + validClient + `","documentType":"MASKED_AADHAAR","originalFileName":"aadhaar.webp","mimeType":"image/webp","compressedSizeBytes":150000,"sha256Hash":"` + validHash + `","aadhaarLastFourDigits":"123456789012","aadhaarMaskedConfirmed":true}`
	if rec := doJSONRequest(mux, http.MethodPost, "/api/v1/documents/presign-upload", full12DigitAadhaar, ownerToken); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for 12-digit unmasked Aadhaar, got %d", rec.Code)
	}

	// 6. Staff cannot DELETE documents -> 403 Forbidden
	recStaffDelete := doJSONRequest(mux, http.MethodDelete, "/api/v1/documents/44444444-4444-4444-4444-444444444444", "", staffToken)
	if recStaffDelete.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for STAFF deleting document, got %d", recStaffDelete.Code)
	}
}
