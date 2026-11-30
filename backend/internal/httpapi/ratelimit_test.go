package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestIPRateLimiterIgnoresSpoofedForwardedForByDefault(t *testing.T) {
	SetTrustedProxyHeader("")
	t.Cleanup(func() { SetTrustedProxyHeader("") })

	limiter := NewIPRateLimiter(2, 15*time.Minute)
	handler := limiter.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	// Rotating fake X-Forwarded-For values from the same RemoteAddr must NOT bypass rate limiting.
	for i, fakeIP := range []string{"1.1.1.1", "2.2.2.2", "3.3.3.3"} {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req.RemoteAddr = "203.0.113.50:54321"
		req.Header.Set("X-Forwarded-For", fakeIP)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if i < 2 && rec.Code != http.StatusOK {
			t.Fatalf("attempt %d: expected 200, got %d", i+1, rec.Code)
		}
		if i == 2 {
			if rec.Code != http.StatusTooManyRequests {
				t.Fatalf("expected 429 on 3rd attempt despite rotating X-Forwarded-For, got %d", rec.Code)
			}
			if rec.Header().Get("Retry-After") == "" {
				t.Fatal("expected Retry-After header on 429 response")
			}
		}
	}
}

func TestIPRateLimiterRespectsConfiguredTrustedProxyHeader(t *testing.T) {
	SetTrustedProxyHeader("CF-Connecting-IP")
	t.Cleanup(func() { SetTrustedProxyHeader("") })

	limiter := NewIPRateLimiter(2, 15*time.Minute)
	handler := limiter.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	for attempt := 1; attempt <= 2; attempt++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req.RemoteAddr = "10.0.0.1:443"
		req.Header.Set("CF-Connecting-IP", "103.21.244.10")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("attempt %d: expected 200, got %d", attempt, rec.Code)
		}
	}

	// Same CF-Connecting-IP is blocked; different CF-Connecting-IP from same proxy RemoteAddr succeeds.
	blockedReq := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	blockedReq.RemoteAddr = "10.0.0.1:443"
	blockedReq.Header.Set("CF-Connecting-IP", "103.21.244.10")
	blockedRec := httptest.NewRecorder()
	handler.ServeHTTP(blockedRec, blockedReq)
	if blockedRec.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 for repeated CF-Connecting-IP, got %d", blockedRec.Code)
	}

	otherReq := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	otherReq.RemoteAddr = "10.0.0.1:443"
	otherReq.Header.Set("CF-Connecting-IP", "49.36.120.5")
	otherRec := httptest.NewRecorder()
	handler.ServeHTTP(otherRec, otherReq)
	if otherRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for distinct CF-Connecting-IP, got %d", otherRec.Code)
	}
}

func TestSecurityHeadersMiddleware(t *testing.T) {
	handler := SecurityHeadersMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest(http.MethodGet, "/api/v1/dashboard/summary", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Header().Get("X-Content-Type-Options") != "nosniff" ||
		rec.Header().Get("X-Frame-Options") != "DENY" ||
		rec.Header().Get("Referrer-Policy") != "no-referrer" ||
		rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("missing expected security headers: %v", rec.Header())
	}
}
