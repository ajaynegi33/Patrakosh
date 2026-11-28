package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"patrakosh/backend/internal/auth"
	"patrakosh/backend/internal/database"
)

// TestAuthEndToEndWithPostgres verifies owner setup, login, RBAC, and instant staff session revocation.
// Runs only when TEST_DATABASE_URL points to an isolated test PostgreSQL database.
func TestAuthEndToEndWithPostgres(t *testing.T) {
	testDatabaseURL := strings.TrimSpace(os.Getenv("TEST_DATABASE_URL"))
	if testDatabaseURL == "" {
		t.Skip("skipping live auth integration test: set TEST_DATABASE_URL to run against an isolated PostgreSQL DB")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	pool, err := database.Connect(ctx, testDatabaseURL)
	if err != nil {
		t.Fatalf("connect test db: %v", err)
	}
	defer pool.Close()

	if _, err := database.RunMigrations(ctx, pool); err != nil {
		t.Fatalf("run migrations: %v", err)
	}

	// Guard against running destructive cleanup on a non-empty production database.
	var existingUsers int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM users`).Scan(&existingUsers); err != nil {
		t.Fatalf("count existing users: %v", err)
	}
	if existingUsers > 0 {
		t.Skip("skipping live auth integration test: TEST_DATABASE_URL already contains user records")
	}
	defer func() {
		_, _ = pool.Exec(context.Background(), `TRUNCATE audit_logs, sessions, users CASCADE`)
	}()

	mux := http.NewServeMux()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	authHandler := NewAuthHandler(
		auth.NewStore(pool),
		auth.NewPasswordHasher(),
		7*24*time.Hour,
		NewIPRateLimiter(50, time.Minute),
		logger,
	)
	authHandler.RegisterRoutes(mux)

	// 1. Setup initial owner succeeds once.
	setupBody := `{"fullName":"Vikram Mehta","email":"owner@patrakosh.in","mobileNumber":"9876543210","password":"OwnerStrongPassword@2026"}`
	rec := doJSONRequest(mux, http.MethodPost, "/api/v1/auth/setup-owner", setupBody, "")
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 setup-owner, got %d: %s", rec.Code, rec.Body.String())
	}

	var setupResp struct {
		AccessToken string `json:"accessToken"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &setupResp); err != nil || setupResp.AccessToken == "" {
		t.Fatalf("expected accessToken in setup response, got %s", rec.Body.String())
	}

	// 2. Second setup-owner attempt is permanently blocked (403).
	recSecond := doJSONRequest(mux, http.MethodPost, "/api/v1/auth/setup-owner", setupBody, "")
	if recSecond.Code != http.StatusForbidden {
		t.Fatalf("expected 403 on second setup-owner, got %d", recSecond.Code)
	}

	// 3. Owner creates a STAFF user.
	staffCreateBody := `{"fullName":"Priya Nair","email":"priya@patrakosh.in","password":"StaffStrongPassword@2026","role":"STAFF"}`
	recStaffCreate := doJSONRequest(mux, http.MethodPost, "/api/v1/users", staffCreateBody, setupResp.AccessToken)
	if recStaffCreate.Code != http.StatusCreated {
		t.Fatalf("expected 201 create staff, got %d: %s", recStaffCreate.Code, recStaffCreate.Body.String())
	}
	var staffCreateResp struct {
		User struct {
			ID string `json:"id"`
		} `json:"user"`
	}
	_ = json.Unmarshal(recStaffCreate.Body.Bytes(), &staffCreateResp)

	// 4. Staff logs in.
	staffLoginRec := doJSONRequest(mux, http.MethodPost, "/api/v1/auth/login", `{"email":"priya@patrakosh.in","password":"StaffStrongPassword@2026"}`, "")
	if staffLoginRec.Code != http.StatusOK {
		t.Fatalf("expected 200 staff login, got %d: %s", staffLoginRec.Code, staffLoginRec.Body.String())
	}
	var staffLoginResp struct {
		AccessToken string `json:"accessToken"`
	}
	_ = json.Unmarshal(staffLoginRec.Body.Bytes(), &staffLoginResp)

	// 5. Staff is blocked from OWNER-only GET /api/v1/users (403).
	staffListRec := doJSONRequest(mux, http.MethodGet, "/api/v1/users", "", staffLoginResp.AccessToken)
	if staffListRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for STAFF listing users, got %d", staffListRec.Code)
	}

	// 6. Owner deactivates Staff -> Staff's existing Bearer token is immediately rejected (401).
	deactivateRec := doJSONRequest(mux, http.MethodPatch, "/api/v1/users/"+staffCreateResp.User.ID+"/status", `{"isActive":false}`, setupResp.AccessToken)
	if deactivateRec.Code != http.StatusOK {
		t.Fatalf("expected 200 deactivating staff, got %d: %s", deactivateRec.Code, deactivateRec.Body.String())
	}

	staffMeAfterDeactivate := doJSONRequest(mux, http.MethodGet, "/api/v1/auth/me", "", staffLoginResp.AccessToken)
	if staffMeAfterDeactivate.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 immediately after deactivation, got %d", staffMeAfterDeactivate.Code)
	}
}

func doJSONRequest(handler http.Handler, method, path, body, bearerToken string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if bearerToken != "" {
		req.Header.Set("Authorization", "Bearer "+bearerToken)
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}
