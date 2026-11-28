package httpapi

import (
	"math"
	"net/http"
	"strconv"
	"sync"
	"time"
)

type rateLimitBucket struct {
	requestCount int
	windowReset  time.Time
}

// IPRateLimiter enforces a fixed-window per-IP limit for sensitive auth endpoints.
// Deliberate simplification: in-memory mutex map suits a single Go instance; upgrade to Redis if horizontally scaled.
type IPRateLimiter struct {
	mu          sync.Mutex
	maxRequests int
	window      time.Duration
	nowFunc     func() time.Time
	buckets     map[string]*rateLimitBucket
	lastCleanup time.Time
}

// NewIPRateLimiter constructs a per-IP rate limiter allowing maxRequests per window.
func NewIPRateLimiter(maxRequests int, window time.Duration) *IPRateLimiter {
	now := time.Now
	return &IPRateLimiter{
		maxRequests: maxRequests,
		window:      window,
		nowFunc:     now,
		buckets:     make(map[string]*rateLimitBucket),
		lastCleanup: now(),
	}
}

// Allow reports whether clientIP may proceed, returning the retry delay when rejected.
func (l *IPRateLimiter) Allow(clientIP string) (allowed bool, retryAfter time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.nowFunc()
	if now.Sub(l.lastCleanup) >= l.window {
		for key, bucket := range l.buckets {
			if !now.Before(bucket.windowReset) {
				delete(l.buckets, key)
			}
		}
		l.lastCleanup = now
	}

	bucket, exists := l.buckets[clientIP]
	if !exists || !now.Before(bucket.windowReset) {
		l.buckets[clientIP] = &rateLimitBucket{
			requestCount: 1,
			windowReset:  now.Add(l.window),
		}
		return true, 0
	}

	if bucket.requestCount >= l.maxRequests {
		return false, bucket.windowReset.Sub(now)
	}

	bucket.requestCount++
	return true, 0
}

// Middleware wraps an http.Handler with per-IP rate limiting and standard 429 Retry-After responses.
func (l *IPRateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clientIP := extractClientIP(r)
		allowed, retryAfter := l.Allow(clientIP)
		if !allowed {
			retrySeconds := int(math.Ceil(retryAfter.Seconds()))
			if retrySeconds < 1 {
				retrySeconds = 1
			}
			w.Header().Set("Retry-After", strconv.Itoa(retrySeconds))
			writeError(w, http.StatusTooManyRequests, "too many attempts; please try again later")
			return
		}
		next.ServeHTTP(w, r)
	})
}
