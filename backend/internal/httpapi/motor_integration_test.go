package httpapi

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"patrakosh/backend/internal/auth"
	"patrakosh/backend/internal/database"
	"patrakosh/backend/internal/motor"
)

// TestMotorEndToEndWithPostgres tests client -> vehicle -> policy -> KPIs -> omnibox -> 1-click renewal.
// Runs only when TEST_DATABASE_URL points to an empty PostgreSQL test database.
func TestMotorEndToEndWithPostgres(t *testing.T) {
	testDatabaseURL := strings.TrimSpace(os.Getenv("TEST_DATABASE_URL"))
	if testDatabaseURL == "" {
		t.Skip("skipping live motor integration test: set TEST_DATABASE_URL to run against an empty PostgreSQL DB")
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

	var existingUsers int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM users`).Scan(&existingUsers); err != nil {
		t.Fatalf("count users: %v", err)
	}
	if existingUsers > 0 {
		t.Skip("skipping live motor integration test: TEST_DATABASE_URL is not empty")
	}
	defer func() {
		_, _ = pool.Exec(context.Background(), `TRUNCATE audit_logs, documents, policies, vehicles, clients, sessions, users CASCADE`)
	}()

	mux := http.NewServeMux()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	authStore := auth.NewStore(pool)
	motorStore := motor.NewStore(pool)

	NewAuthHandler(authStore, auth.NewPasswordHasher(), 24*time.Hour, NewIPRateLimiter(50, time.Minute), logger).RegisterRoutes(mux)
	motorHandler := NewMotorHandler(motorStore, authStore, authStore, logger)
	motorHandler.RegisterRoutes(mux)

	// 1. Setup owner
	setupRec := doJSONRequest(mux, http.MethodPost, "/api/v1/auth/setup-owner",
		`{"fullName":"Amit Verma","email":"amit@patrakosh.in","password":"OwnerStrongPassword@2026"}`, "")
	if setupRec.Code != http.StatusCreated {
		t.Fatalf("setup owner failed: %d %s", setupRec.Code, setupRec.Body.String())
	}
	var setupResp struct {
		AccessToken string `json:"accessToken"`
	}
	_ = json.Unmarshal(setupRec.Body.Bytes(), &setupResp)
	token := setupResp.AccessToken

	// 2. Create client
	clientRec := doJSONRequest(mux, http.MethodPost, "/api/v1/clients",
		`{"fullName":"Suresh Kulkarni","mobileNumber":"+91 98201-55443","city":"Pune","subAgentName":"Ramesh POSP"}`, token)
	if clientRec.Code != http.StatusCreated {
		t.Fatalf("create client failed: %d %s", clientRec.Code, clientRec.Body.String())
	}
	var clientResp struct {
		Client struct{ ID string } `json:"client"`
	}
	_ = json.Unmarshal(clientRec.Body.Bytes(), &clientResp)

	// 3. Create vehicle
	vehRec := doJSONRequest(mux, http.MethodPost, "/api/v1/vehicles",
		`{"clientId":"`+clientResp.Client.ID+`","registrationNumber":"mh-12 ab 1234","vehicleCategory":"4W_PRIVATE","makeAndModel":"Maruti Swift VXi","fuelType":"PETROL"}`, token)
	if vehRec.Code != http.StatusCreated {
		t.Fatalf("create vehicle failed: %d %s", vehRec.Code, vehRec.Body.String())
	}
	var vehResp struct {
		Vehicle struct{ ID string } `json:"vehicle"`
	}
	_ = json.Unmarshal(vehRec.Body.Bytes(), &vehResp)

	// 4. Create policy expiring in 5 days with 20% NCB
	todayIST := motor.TodayIST(time.Now())
	startStr := motor.FormatISODate(todayIST.AddDate(-1, 0, 6))
	expiryStr := motor.FormatISODate(todayIST.AddDate(0, 0, 5))
	polRec := doJSONRequest(mux, http.MethodPost, "/api/v1/policies",
		`{"vehicleId":"`+vehResp.Vehicle.ID+`","insurerName":"HDFC ERGO","policyNumber":"POL998877","policyType":"COMPREHENSIVE","policyStartDate":"`+startStr+`","policyExpiryDate":"`+expiryStr+`","noClaimBonusPercent":20,"ownDamagePremiumInr":5000,"thirdPartyPremiumInr":3416}`, token)
	if polRec.Code != http.StatusCreated {
		t.Fatalf("create policy failed: %d %s", polRec.Code, polRec.Body.String())
	}
	var polResp struct {
		Policy struct{ ID string } `json:"policy"`
	}
	_ = json.Unmarshal(polRec.Body.Bytes(), &polResp)

	// 5. Verify Dashboard KPI reflects 1 policy expiring in 7 days
	dashRec := doJSONRequest(mux, http.MethodGet, "/api/v1/dashboard/summary", "", token)
	if dashRec.Code != http.StatusOK {
		t.Fatalf("dashboard failed: %d %s", dashRec.Code, dashRec.Body.String())
	}
	var dash motor.DashboardSummary
	_ = json.Unmarshal(dashRec.Body.Bytes(), &dash)
	if dash.TotalClients != 1 || dash.TotalVehicles != 1 || dash.ExpiringIn7DaysCount != 1 {
		t.Fatalf("unexpected dashboard summary: %+v", dash)
	}

	// 6. Verify Omnibox search finds vehicle by partial RC "AB12"
	searchRec := doJSONRequest(mux, http.MethodGet, "/api/v1/search?q=AB12", "", token)
	if searchRec.Code != http.StatusOK || !strings.Contains(searchRec.Body.String(), "MH12AB1234") {
		t.Fatalf("expected MH12AB1234 in search results, got %d %s", searchRec.Code, searchRec.Body.String())
	}

	// 7. 1-Click Renewal auto-bumps NCB from 20 -> 25 and archives old policy as RENEWED
	renewRec := doJSONRequest(mux, http.MethodPost, "/api/v1/policies/"+polResp.Policy.ID+"/renew",
		`{"ownDamagePremiumInr":4800,"thirdPartyPremiumInr":3416}`, token)
	if renewRec.Code != http.StatusCreated {
		t.Fatalf("renew failed: %d %s", renewRec.Code, renewRec.Body.String())
	}
	var renewResp struct {
		Policy motor.Policy `json:"policy"`
	}
	_ = json.Unmarshal(renewRec.Body.Bytes(), &renewResp)
	if renewResp.Policy.NoClaimBonusPercent != 25 {
		t.Fatalf("expected auto-bumped NCB 25, got %d", renewResp.Policy.NoClaimBonusPercent)
	}

	// 8. Re-renewing the same old policy must return 409 Conflict
	dupRenewRec := doJSONRequest(mux, http.MethodPost, "/api/v1/policies/"+polResp.Policy.ID+"/renew",
		`{"ownDamagePremiumInr":4800,"thirdPartyPremiumInr":3416}`, token)
	if dupRenewRec.Code != http.StatusConflict {
		t.Fatalf("expected 409 on duplicate renewal, got %d", dupRenewRec.Code)
	}
}
