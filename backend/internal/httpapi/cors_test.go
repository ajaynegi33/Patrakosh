package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCORSMiddlewareAllowsConfiguredOriginAndPreflight(t *testing.T) {
	handler := NewCORSMiddleware([]string{"https://patrakosh.vercel.app"})(
		http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
		}),
	)

	// Allowed preflight
	req := httptest.NewRequest(http.MethodOptions, "/healthz", nil)
	req.Header.Set("Origin", "https://patrakosh.vercel.app")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected 204 for preflight, got %d", rec.Code)
	}
	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "https://patrakosh.vercel.app" {
		t.Fatalf("expected allowed origin header, got %q", got)
	}

	// Disallowed origin must not receive CORS allow header
	badReq := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	badReq.Header.Set("Origin", "https://evil.example.com")
	badRec := httptest.NewRecorder()
	handler.ServeHTTP(badRec, badReq)

	if got := badRec.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("expected empty Access-Control-Allow-Origin for unknown origin, got %q", got)
	}

	// Production strict mode must also reject unlisted localhost ports
	prodLocalReq := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	prodLocalReq.Header.Set("Origin", "http://localhost:3001")
	prodLocalRec := httptest.NewRecorder()
	handler.ServeHTTP(prodLocalRec, prodLocalReq)
	if got := prodLocalRec.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Fatalf("expected strict production CORS to reject http://localhost:3001, got %q", got)
	}
}

func TestCORSMiddlewareDevLoopbackAllowance(t *testing.T) {
	handler := NewCORSMiddlewareWithOptions([]string{"http://localhost:3000"}, true)(
		http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
		}),
	)

	for _, allowed := range []string{"http://localhost:3001", "http://127.0.0.1:3002"} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/setup-status", nil)
		req.Header.Set("Origin", allowed)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if got := rec.Header().Get("Access-Control-Allow-Origin"); got != allowed {
			t.Fatalf("expected dev loopback origin %q to be allowed, got %q", allowed, got)
		}
	}

	for _, rejected := range []string{"http://localhost.evil.com", "https://evil.example.com", "http://localhost:3001/path"} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/auth/setup-status", nil)
		req.Header.Set("Origin", rejected)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "" {
			t.Fatalf("expected origin %q to be rejected, got %q", rejected, got)
		}
	}
}
