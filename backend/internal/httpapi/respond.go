package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"sync/atomic"
)

const maxJSONBodyBytes int64 = 1 << 20 // 1 MiB ceiling on request payloads

var configuredProxyHeader atomic.Value

// SetTrustedProxyHeader configures which single proxy header (if any) may override r.RemoteAddr.
// Leave empty when not behind a reverse proxy so attackers cannot spoof X-Forwarded-For.
func SetTrustedProxyHeader(headerName string) {
	configuredProxyHeader.Store(strings.TrimSpace(headerName))
}

func getTrustedProxyHeader() string {
	val, _ := configuredProxyHeader.Load().(string)
	return val
}

func writeJSON(w http.ResponseWriter, statusCode int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(statusCode)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, statusCode int, message string) {
	writeJSON(w, statusCode, map[string]string{"error": message})
}

func decodeJSONStrict(w http.ResponseWriter, r *http.Request, destination any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxJSONBodyBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(destination); err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			return errors.New("request body is too large")
		}
		if errors.Is(err, io.EOF) {
			return errors.New("request body cannot be empty")
		}
		return errors.New("invalid JSON request body")
	}

	// Reject trailing garbage after the first JSON object.
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		return errors.New("request body must contain a single JSON object")
	}
	return nil
}

func extractClientIP(r *http.Request) string {
	proxyHeader := getTrustedProxyHeader()
	if proxyHeader != "" {
		raw := strings.TrimSpace(r.Header.Get(proxyHeader))
		if raw != "" {
			if strings.EqualFold(proxyHeader, "X-Forwarded-For") {
				// Use the rightmost entry appended by our trusted reverse proxy (leftmost can be spoofed by callers).
				parts := strings.Split(raw, ",")
				for i := len(parts) - 1; i >= 0; i-- {
					if candidate := strings.TrimSpace(parts[i]); candidate != "" {
						return candidate
					}
				}
			} else {
				return raw
			}
		}
	}

	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err == nil && host != "" {
		return host
	}
	return strings.TrimSpace(r.RemoteAddr)
}
