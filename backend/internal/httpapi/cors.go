package httpapi

import (
	"net/http"
	"net/url"
	"strings"
)

// NewCORSMiddleware enforces a strict origin allowlist for cross-origin Bearer auth across separate free URLs.
func NewCORSMiddleware(allowedOrigins []string) func(http.Handler) http.Handler {
	return NewCORSMiddlewareWithOptions(allowedOrigins, false)
}

// NewCORSMiddlewareWithOptions enforces allowedOrigins strictly, with an opt-in
// localhost/127.0.0.1 loopback allowance strictly for local APP_ENV=development.
func NewCORSMiddlewareWithOptions(allowedOrigins []string, allowLoopbackDev bool) func(http.Handler) http.Handler {
	allowedSet := make(map[string]struct{}, len(allowedOrigins))
	for _, origin := range allowedOrigins {
		allowedSet[strings.TrimRight(origin, "/")] = struct{}{}
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			requestOrigin := strings.TrimRight(r.Header.Get("Origin"), "/")
			if requestOrigin != "" {
				_, explicitlyAllowed := allowedSet[requestOrigin]
				if explicitlyAllowed || (allowLoopbackDev && isLocalDevLoopbackOrigin(requestOrigin)) {
					w.Header().Set("Access-Control-Allow-Origin", requestOrigin)
					w.Header().Add("Vary", "Origin")
					w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
					w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
					w.Header().Set("Access-Control-Max-Age", "600")
				}
			}

			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func isLocalDevLoopbackOrigin(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	if u.Scheme != "http" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return false
	}
	if u.Path != "" && u.Path != "/" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == "localhost" || host == "127.0.0.1"
}
