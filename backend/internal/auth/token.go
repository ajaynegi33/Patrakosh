package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
)

const (
	sessionTokenPrefix     = "pk_"
	sessionTokenRandomSize = 32
)

// GenerateSessionToken returns a high-entropy opaque Bearer token and its lowercase hex SHA-256 hash.
// Only tokenSHA256 is stored in PostgreSQL; rawToken is returned to the client once on login.
func GenerateSessionToken() (rawToken string, tokenSHA256 string, err error) {
	randomBytes := make([]byte, sessionTokenRandomSize)
	if _, err := rand.Read(randomBytes); err != nil {
		return "", "", fmt.Errorf("generate session token: %w", err)
	}

	rawToken = sessionTokenPrefix + base64.RawURLEncoding.EncodeToString(randomBytes)
	tokenSHA256 = HashSessionToken(rawToken)
	return rawToken, tokenSHA256, nil
}

// HashSessionToken computes the deterministic lowercase hex SHA-256 hash of a raw Bearer token.
func HashSessionToken(rawToken string) string {
	digest := sha256.Sum256([]byte(rawToken))
	return hex.EncodeToString(digest[:])
}
