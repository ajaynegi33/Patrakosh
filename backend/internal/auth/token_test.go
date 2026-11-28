package auth

import (
	"regexp"
	"strings"
	"testing"
)

func TestGenerateSessionTokenFormatAndUniqueness(t *testing.T) {
	sha256HexRegex := regexp.MustCompile(`^[a-f0-9]{64}$`)

	tokenOne, hashOne, err := GenerateSessionToken()
	if err != nil {
		t.Fatalf("first GenerateSessionToken failed: %v", err)
	}
	tokenTwo, hashTwo, err := GenerateSessionToken()
	if err != nil {
		t.Fatalf("second GenerateSessionToken failed: %v", err)
	}

	if !strings.HasPrefix(tokenOne, "pk_") {
		t.Fatalf("expected pk_ token prefix, got %q", tokenOne)
	}
	if !sha256HexRegex.MatchString(hashOne) {
		t.Fatalf("expected 64-char hex SHA-256 hash, got %q", hashOne)
	}
	if tokenOne == tokenTwo || hashOne == hashTwo {
		t.Fatal("expected distinct cryptographically random tokens")
	}
	if HashSessionToken(tokenOne) != hashOne {
		t.Fatal("HashSessionToken did not match generated SHA-256")
	}
}
