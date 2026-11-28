package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"patrakosh/backend/internal/auth"
)

type stubSessionLookup struct {
	sessions map[string]auth.AuthenticatedSession
}

func (s stubSessionLookup) FindActiveSessionByTokenHash(_ context.Context, tokenSHA256 string) (auth.AuthenticatedSession, error) {
	session, ok := s.sessions[tokenSHA256]
	if !ok {
		return auth.AuthenticatedSession{}, auth.ErrSessionNotFound
	}
	return session, nil
}

func TestRequireAuthAndRequireOwnerRBAC(t *testing.T) {
	ownerToken := "pk_owner_test_token"
	staffToken := "pk_staff_test_token"

	lookup := stubSessionLookup{
		sessions: map[string]auth.AuthenticatedSession{
			auth.HashSessionToken(ownerToken): {
				SessionID: "sess-owner",
				ExpiresAt: time.Now().Add(time.Hour),
				User:      auth.User{ID: "user-owner", Role: auth.RoleOwner, IsActive: true},
			},
			auth.HashSessionToken(staffToken): {
				SessionID: "sess-staff",
				ExpiresAt: time.Now().Add(time.Hour),
				User:      auth.User{ID: "user-staff", Role: auth.RoleStaff, IsActive: true},
			},
		},
	}

	ownerOnlyRoute := RequireAuth(lookup)(RequireOwner(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})))

	// 1. Missing Bearer header -> 401
	reqNoAuth := httptest.NewRequest(http.MethodGet, "/api/v1/users", nil)
	recNoAuth := httptest.NewRecorder()
	ownerOnlyRoute.ServeHTTP(recNoAuth, reqNoAuth)
	if recNoAuth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without Authorization header, got %d", recNoAuth.Code)
	}

	// 2. Staff Bearer token on OWNER route -> 403
	reqStaff := httptest.NewRequest(http.MethodGet, "/api/v1/users", nil)
	reqStaff.Header.Set("Authorization", "Bearer "+staffToken)
	recStaff := httptest.NewRecorder()
	ownerOnlyRoute.ServeHTTP(recStaff, reqStaff)
	if recStaff.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for STAFF on OWNER route, got %d", recStaff.Code)
	}

	// 3. Owner Bearer token on OWNER route -> 200
	reqOwner := httptest.NewRequest(http.MethodGet, "/api/v1/users", nil)
	reqOwner.Header.Set("Authorization", "Bearer "+ownerToken)
	recOwner := httptest.NewRecorder()
	ownerOnlyRoute.ServeHTTP(recOwner, reqOwner)
	if recOwner.Code != http.StatusOK {
		t.Fatalf("expected 200 for OWNER on OWNER route, got %d", recOwner.Code)
	}
}
