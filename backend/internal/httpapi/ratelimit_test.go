package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestIPRateLimiterBlocksAfterThreshold(t *testing.T) {
	limiter := NewIPRateLimiter(3, 15*time.Minute)
	handler := limiter.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	for attempt := 1; attempt <= 3; attempt++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
		req.Header.Set("X-Forwarded-For", "103.21.244.10, 10.0.0.1")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("attempt %d: expected 200, got %d", attempt, rec.Code)
		}
	}

	// 4th attempt from same IP must return 429 with Retry-After.
	blockedReq := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	blockedReq.Header.Set("X-Forwarded-For", "103.21.244.10")
	blockedRec := httptest.NewRecorder()
	handler.ServeHTTP(blockedRec, blockedReq)

	if blockedRec.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 Too Many Requests, got %d", blockedRec.Code)
	}
	if blockedRec.Header().Get("Retry-After") == "" {
		t.Fatal("expected Retry-After header on 429 response")
	}

	// Different IP must still be allowed.
	otherIPReq := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", nil)
	otherIPReq.Header.Set("X-Forwarded-For", "49.36.120.5")
	otherIPRec := httptest.NewRecorder()
	handler.ServeHTTP(otherIPRec, otherIPReq)

	if otherIPRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for distinct client IP, got %d", otherIPRec.Code)
	}
}
