package httpapi

import (
	"io"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"time"

	"patrakosh/backend/internal/auth"
)

func TestMotorHandlersAuthRBACAndValidation(t *testing.T) {
	ownerToken := "pk_motor_owner"
	staffToken := "pk_motor_staff"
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
	handler := NewMotorHandler(nil, lookup, nil, logger)
	handler.RegisterRoutes(mux)

	// 1. Unauthenticated request -> 401
	recUnauth := doJSONRequest(mux, http.MethodGet, "/api/v1/dashboard/summary", "", "")
	if recUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unauthenticated dashboard call, got %d", recUnauth.Code)
	}

	// 2. Staff attempting DELETE policy -> 403 Forbidden (Owner-only)
	recStaffDelete := doJSONRequest(mux, http.MethodDelete, "/api/v1/policies/33333333-3333-3333-3333-333333333333", "", staffToken)
	if recStaffDelete.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for STAFF deleting policy, got %d", recStaffDelete.Code)
	}

	// 3. Oversized client fullName (>120 chars) -> 400 Bad Request (/break-ui cap check)
	tooLongName := `{"fullName":"` + strings.Repeat("A", 125) + `","mobileNumber":"9876543210"}`
	recTooLong := doJSONRequest(mux, http.MethodPost, "/api/v1/clients", tooLongName, ownerToken)
	if recTooLong.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for >120 char fullName, got %d: %s", recTooLong.Code, recTooLong.Body.String())
	}

	// 4. Invalid NCB slab -> 400 Bad Request
	badPolicy := `{"vehicleId":"33333333-3333-3333-3333-333333333333","insurerName":"HDFC ERGO","policyType":"COMPREHENSIVE","policyStartDate":"2026-04-01","noClaimBonusPercent":15}`
	recBadNCB := doJSONRequest(mux, http.MethodPost, "/api/v1/policies", badPolicy, ownerToken)
	if recBadNCB.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid NCB slab 15, got %d: %s", recBadNCB.Code, recBadNCB.Body.String())
	}

	// 5. Short search query (<2 chars) returns empty matches cleanly without hitting DB.
	recShortSearch := doJSONRequest(mux, http.MethodGet, "/api/v1/search?q=a", "", staffToken)
	if recShortSearch.Code != http.StatusOK {
		t.Fatalf("expected 200 for 1-char search query, got %d", recShortSearch.Code)
	}
}
