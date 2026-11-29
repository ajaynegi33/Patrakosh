package storage

import (
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

const UploadTokenTTL = 10 * time.Minute

var (
	ErrInvalidUploadToken = errors.New("invalid upload token")
	ErrExpiredUploadToken = errors.New("upload token has expired; please retry upload")
)

// PendingUploadClaims binds all validated upload metadata inside an HMAC-signed token so
// clients cannot tamper with r2ObjectKey, owner IDs, MIME type, size, or Aadhaar fields on /confirm.
type PendingUploadClaims struct {
	R2ObjectKey           string    `json:"k"`
	ClientID              *string   `json:"c,omitempty"`
	VehicleID             *string   `json:"v,omitempty"`
	PolicyID              *string   `json:"p,omitempty"`
	DocumentType          string    `json:"dt"`
	OriginalFileName      string    `json:"fn"`
	MimeType              string    `json:"mt"`
	ExpectedSizeBytes     int64     `json:"sz"`
	SHA256Hash            string    `json:"h"`
	AadhaarLastFourDigits *string   `json:"a4,omitempty"`
	UploadedByUserID      string    `json:"uid"`
	ExpiresAt             time.Time `json:"exp"`
}

// UploadTokenSigner signs and verifies short-lived upload confirmation tokens using HMAC-SHA256.
type UploadTokenSigner struct {
	signingKey []byte
}

func NewUploadTokenSigner(secret string) *UploadTokenSigner {
	// Domain-separated key derivation so R2 secret is never used raw as an HMAC token key.
	derivedKey := hmacSHA256([]byte(secret), []byte("patrakosh-upload-token-v1"))
	return &UploadTokenSigner{signingKey: derivedKey}
}

func (s *UploadTokenSigner) Sign(claims PendingUploadClaims) (string, error) {
	payloadJSON, err := json.Marshal(claims)
	if err != nil {
		return "", fmt.Errorf("marshal upload token claims: %w", err)
	}
	encodedPayload := base64.RawURLEncoding.EncodeToString(payloadJSON)
	signature := hex.EncodeToString(hmacSHA256(s.signingKey, []byte(encodedPayload)))
	return encodedPayload + "." + signature, nil
}

func (s *UploadTokenSigner) Verify(token string, now time.Time) (PendingUploadClaims, error) {
	encodedPayload, providedSigHex, found := strings.Cut(strings.TrimSpace(token), ".")
	if !found || encodedPayload == "" || providedSigHex == "" {
		return PendingUploadClaims{}, ErrInvalidUploadToken
	}

	providedSig, err := hex.DecodeString(providedSigHex)
	if err != nil {
		return PendingUploadClaims{}, ErrInvalidUploadToken
	}

	expectedSig := hmacSHA256(s.signingKey, []byte(encodedPayload))
	if !hmac.Equal(providedSig, expectedSig) {
		return PendingUploadClaims{}, ErrInvalidUploadToken
	}

	payloadJSON, err := base64.RawURLEncoding.DecodeString(encodedPayload)
	if err != nil {
		return PendingUploadClaims{}, ErrInvalidUploadToken
	}

	var claims PendingUploadClaims
	if err := json.Unmarshal(payloadJSON, &claims); err != nil {
		return PendingUploadClaims{}, ErrInvalidUploadToken
	}
	if !now.UTC().Before(claims.ExpiresAt) {
		return PendingUploadClaims{}, ErrExpiredUploadToken
	}
	return claims, nil
}

// GenerateUniqueObjectKey creates a random server-owned UUIDv4 R2 key (documents/<uuid>.<ext>).
func GenerateUniqueObjectKey(mimeType string) (string, error) {
	ext, ok := mimeToExtension[strings.ToLower(strings.TrimSpace(mimeType))]
	if !ok {
		return "", errors.New("unsupported MIME type")
	}

	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", fmt.Errorf("generate uuid bytes: %w", err)
	}
	// RFC 4122 version 4 & variant bits
	raw[6] = (raw[6] & 0x0f) | 0x40
	raw[8] = (raw[8] & 0x3f) | 0x80

	uuidStr := fmt.Sprintf(
		"%08x-%04x-%04x-%04x-%012x",
		raw[0:4], raw[4:6], raw[6:8], raw[8:10], raw[10:16],
	)
	return fmt.Sprintf("documents/%s.%s", uuidStr, ext), nil
}

// VerifyMagicBytes validates the true binary file header (first <=16 bytes) against the declared MIME type.
func VerifyMagicBytes(mimeType string, header []byte) bool {
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "image/webp":
		return len(header) >= 12 &&
			bytes.Equal(header[0:4], []byte("RIFF")) &&
			bytes.Equal(header[8:12], []byte("WEBP"))
	case "image/jpeg":
		return len(header) >= 3 &&
			header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF
	case "image/png":
		return len(header) >= 8 &&
			bytes.Equal(header[0:8], []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A})
	case "application/pdf":
		return len(header) >= 5 &&
			bytes.Equal(header[0:5], []byte("%PDF-"))
	default:
		return false
	}
}
