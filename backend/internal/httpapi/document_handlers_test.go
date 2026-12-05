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
	"patrakosh/backend/internal/storage"
)

type stubObjectStorage struct {
	inspectHeader []byte
	inspectSize   int64
	inspectExists bool
	deletedKeys   []string
}

func (s *stubObjectStorage) PresignPut(objectKey, _ string, _ int64, _ time.Duration) (string, error) {
	return "https://r2.example.test/" + objectKey, nil
}
func (s *stubObjectStorage) PresignGet(objectKey, _ string, _ bool, _ time.Duration) (string, error) {
	return "https://r2.example.test/" + objectKey, nil
}
func (s *stubObjectStorage) InspectObjectHeader(_ context.Context, _ string) ([]byte, int64, bool, error) {
	return s.inspectHeader, s.inspectSize, s.inspectExists, nil
}
func (s *stubObjectStorage) DeleteObject(_ context.Context, objectKey string) error {
	s.deletedKeys = append(s.deletedKeys, objectKey)
	return nil
}

func TestDocumentHandlersValidationUIDAISpoofProtectionAndRBAC(t *testing.T) {
	ownerID := "11111111-1111-1111-1111-111111111111"
	staffID := "22222222-2222-2222-2222-222222222222"
	ownerToken := "pk_doc_owner"
	staffToken := "pk_doc_staff"
	lookup := stubSessionLookup{
		sessions: map[string]auth.AuthenticatedSession{
			auth.HashSessionToken(ownerToken): {
				SessionID: "s-owner",
				ExpiresAt: time.Now().Add(time.Hour),
				User:      auth.User{ID: ownerID, Role: auth.RoleOwner, IsActive: true},
			},
			auth.HashSessionToken(staffToken): {
				SessionID: "s-staff",
				ExpiresAt: time.Now().Add(time.Hour),
				User:      auth.User{ID: staffID, Role: auth.RoleStaff, IsActive: true},
			},
		},
	}

	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	signer := storage.NewUploadTokenSigner("unit-test-secret")

	// 1. Unconfigured R2 returns 503 cleanly.
	unconfiguredMux := http.NewServeMux()
	NewDocumentHandler(nil, nil, nil, lookup, nil, logger).RegisterRoutes(unconfiguredMux)
	if rec := doJSONRequest(unconfiguredMux, http.MethodPost, "/api/v1/documents/presign-upload", `{}`, ownerToken); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when R2 is unconfigured, got %d", rec.Code)
	}

	// Configured R2 mux returning spoofed HTML bytes when inspected.
	stubR2 := &stubObjectStorage{
		inspectHeader: []byte("<!DOCTYPE html>"),
		inspectSize:   150000,
		inspectExists: true,
	}
	mux := http.NewServeMux()
	NewDocumentHandler(nil, stubR2, signer, lookup, nil, logger).RegisterRoutes(mux)

	validHash := strings.Repeat("b", 64)
	validClient := "33333333-3333-3333-3333-333333333333"
	validVehicle := "55555555-5555-5555-5555-555555555555"

	// 2. Unsupported MIME type -> 400
	badMime := `{"clientId":"` + validClient + `","documentType":"PAN","originalFileName":"virus.exe","mimeType":"application/x-msdownload","compressedSizeBytes":1024,"sha256Hash":"` + validHash + `"}`
	if rec := doJSONRequest(mux, http.MethodPost, "/api/v1/documents/presign-upload", badMime, ownerToken); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for disallowed MIME type, got %d", rec.Code)
	}

	// 2b. Vehicle-only document (RC_FRONT) without vehicleId -> 400
	rcWithoutVehicle := `{"clientId":"` + validClient + `","documentType":"RC_FRONT","originalFileName":"rc.webp","mimeType":"image/webp","compressedSizeBytes":150000,"sha256Hash":"` + validHash + `"}`
	if rec := doJSONRequest(mux, http.MethodPost, "/api/v1/documents/presign-upload", rcWithoutVehicle, ownerToken); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for RC_FRONT without vehicleId, got %d", rec.Code)
	}

	// 2c. Client KYC document (PAN) strips stray vehicleId cleanly during validation
	meta, err := validateDocumentMetadata(&validClient, &validVehicle, nil, "PAN", "pan.webp", "image/webp", 150000, validHash, nil, false)
	if err != nil {
		t.Fatalf("expected valid PAN metadata, got error: %v", err)
	}
	if meta.vehicleID != nil {
		t.Fatalf("expected vehicleID to be cleared for client KYC document PAN, got %v", *meta.vehicleID)
	}

	// 3. Oversized image (>2 MiB) -> 400
	hugeImage := `{"clientId":"` + validClient + `","vehicleId":"` + validVehicle + `","documentType":"RC_FRONT","originalFileName":"rc.webp","mimeType":"image/webp","compressedSizeBytes":3000000,"sha256Hash":"` + validHash + `"}`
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

	// 6. Spoofed file on /confirm is rejected (400) AND immediately deleted from R2.
	spoofKey := "documents/99999999-9999-4999-8999-999999999999.webp"
	validUploadToken, err := signer.Sign(storage.PendingUploadClaims{
		R2ObjectKey:       spoofKey,
		ClientID:          &validClient,
		DocumentType:      "RC_FRONT",
		OriginalFileName:  "rc.webp",
		MimeType:          "image/webp",
		ExpectedSizeBytes: 150000,
		SHA256Hash:        validHash,
		UploadedByUserID:  ownerID,
		ExpiresAt:         time.Now().UTC().Add(storage.UploadTokenTTL),
	})
	if err != nil {
		t.Fatalf("sign token: %v", err)
	}

	recSpoof := doJSONRequest(mux, http.MethodPost, "/api/v1/documents/confirm", `{"uploadToken":"`+validUploadToken+`"}`, ownerToken)
	if recSpoof.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for spoofed HTML claiming image/webp, got %d: %s", recSpoof.Code, recSpoof.Body.String())
	}
	if len(stubR2.deletedKeys) != 1 || stubR2.deletedKeys[0] != spoofKey {
		t.Fatalf("expected immediate R2 cleanup of spoofed object %q, got %v", spoofKey, stubR2.deletedKeys)
	}

	// 7. Another user (STAFF) attempting to confirm OWNER's uploadToken -> 403 Forbidden.
	recWrongUser := doJSONRequest(mux, http.MethodPost, "/api/v1/documents/confirm", `{"uploadToken":"`+validUploadToken+`"}`, staffToken)
	if recWrongUser.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when different user confirms uploadToken, got %d", recWrongUser.Code)
	}

	// 8. Staff cannot DELETE documents -> 403 Forbidden.
	recStaffDelete := doJSONRequest(mux, http.MethodDelete, "/api/v1/documents/44444444-4444-4444-4444-444444444444", "", staffToken)
	if recStaffDelete.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for STAFF deleting document, got %d", recStaffDelete.Code)
	}
}
