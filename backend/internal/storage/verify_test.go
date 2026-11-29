package storage

import (
	"errors"
	"regexp"
	"strings"
	"testing"
	"time"
)

func TestGenerateUniqueObjectKeyFormatAndUniqueness(t *testing.T) {
	uuidKeyRegex := regexp.MustCompile(`^documents/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.pdf$`)

	k1, err := GenerateUniqueObjectKey("application/pdf")
	if err != nil || !uuidKeyRegex.MatchString(k1) {
		t.Fatalf("expected UUIDv4 pdf key, got %q err=%v", k1, err)
	}
	k2, err := GenerateUniqueObjectKey("application/pdf")
	if err != nil || k1 == k2 {
		t.Fatalf("expected distinct unique keys, got %q and %q", k1, k2)
	}
}

func TestVerifyMagicBytesAcceptsValidAndRejectsSpoofed(t *testing.T) {
	cases := []struct {
		name   string
		mime   string
		header []byte
		want   bool
	}{
		{"valid webp", "image/webp", []byte("RIFF\x12\x34\x56\x78WEBPVP8 "), true},
		{"valid jpeg", "image/jpeg", []byte{0xFF, 0xD8, 0xFF, 0xE0}, true},
		{"valid png", "image/png", []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00}, true},
		{"valid pdf", "application/pdf", []byte("%PDF-1.7\n"), true},
		{"html spoofed as webp", "image/webp", []byte("<!DOCTYPE html>"), false},
		{"exe spoofed as pdf", "application/pdf", []byte("MZ\x90\x00\x03\x00"), false},
		{"png bytes claiming webp", "image/webp", []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}, false},
		{"truncated webp", "image/webp", []byte("RIFF\x00\x00"), false},
	}

	for _, tc := range cases {
		if got := VerifyMagicBytes(tc.mime, tc.header); got != tc.want {
			t.Errorf("%s: got %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestUploadTokenSignerRoundTripTamperAndExpiry(t *testing.T) {
	signer := NewUploadTokenSigner("super-secret-r2-key")
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	clientID := "33333333-3333-3333-3333-333333333333"

	token, err := signer.Sign(PendingUploadClaims{
		R2ObjectKey:       "documents/11111111-1111-4111-8111-111111111111.webp",
		ClientID:          &clientID,
		DocumentType:      "RC_FRONT",
		OriginalFileName:  "rc.webp",
		MimeType:          "image/webp",
		ExpectedSizeBytes: 145000,
		SHA256Hash:        strings.Repeat("a", 64),
		UploadedByUserID:  "user-1",
		ExpiresAt:         now.Add(UploadTokenTTL),
	})
	if err != nil {
		t.Fatalf("Sign failed: %v", err)
	}

	// Valid verify
	claims, err := signer.Verify(token, now.Add(2*time.Minute))
	if err != nil || claims.ExpectedSizeBytes != 145000 || claims.DocumentType != "RC_FRONT" {
		t.Fatalf("Verify failed: claims=%+v err=%v", claims, err)
	}

	// Tampered token rejected
	tampered := token[:len(token)-2] + "00"
	if tampered == token {
		tampered = token[:len(token)-2] + "ff"
	}
	if _, err := signer.Verify(tampered, now); !errors.Is(err, ErrInvalidUploadToken) {
		t.Fatalf("expected ErrInvalidUploadToken for tampered signature, got %v", err)
	}

	// Expired token rejected
	if _, err := signer.Verify(token, now.Add(UploadTokenTTL+time.Second)); !errors.Is(err, ErrExpiredUploadToken) {
		t.Fatalf("expected ErrExpiredUploadToken, got %v", err)
	}
}
