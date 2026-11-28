package httpapi

import (
	"context"
	"net/http"
	"strings"

	"patrakosh/backend/internal/auth"
)

type authContextKey struct{}

// SessionLookup is the minimal dependency required by RequireAuth to resolve a hashed Bearer token.
type SessionLookup interface {
	FindActiveSessionByTokenHash(ctx context.Context, tokenSHA256 string) (auth.AuthenticatedSession, error)
}

// SessionFromContext extracts the authenticated session attached by RequireAuth.
func SessionFromContext(ctx context.Context) (auth.AuthenticatedSession, bool) {
	session, ok := ctx.Value(authContextKey{}).(auth.AuthenticatedSession)
	return session, ok
}

// RequireAuth validates the Authorization: Bearer <token> header against active PostgreSQL sessions.
func RequireAuth(lookup SessionLookup) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			rawToken, ok := extractBearerToken(r.Header.Get("Authorization"))
			if !ok {
				writeError(w, http.StatusUnauthorized, "authentication required")
				return
			}

			tokenHash := auth.HashSessionToken(rawToken)
			session, err := lookup.FindActiveSessionByTokenHash(r.Context(), tokenHash)
			if err != nil {
				writeError(w, http.StatusUnauthorized, "invalid or expired session")
				return
			}

			ctxWithSession := context.WithValue(r.Context(), authContextKey{}, session)
			next.ServeHTTP(w, r.WithContext(ctxWithSession))
		})
	}
}

// RequireOwner restricts an authenticated route to agency OWNER users only.
func RequireOwner(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		session, ok := SessionFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, "authentication required")
			return
		}
		if session.User.Role != auth.RoleOwner {
			writeError(w, http.StatusForbidden, "owner permission required")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func extractBearerToken(authorizationHeader string) (string, bool) {
	scheme, token, found := strings.Cut(strings.TrimSpace(authorizationHeader), " ")
	if !found || !strings.EqualFold(scheme, "Bearer") {
		return "", false
	}
	trimmedToken := strings.TrimSpace(token)
	if trimmedToken == "" {
		return "", false
	}
	return trimmedToken, true
}
