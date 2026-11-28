package auth

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

const (
	// RFC 9106 high-security Argon2id profile (64 MiB memory, 3 iterations, 4 threads).
	argon2MemoryKiB   uint32 = 64 * 1024
	argon2Iterations  uint32 = 3
	argon2Parallelism uint8  = 4
	argon2SaltLength         = 16
	argon2KeyLength   uint32 = 32

	minPasswordLength = 10
	maxPasswordLength = 128

	// Caps peak concurrent Argon2id RAM usage (~128 MiB max) so low-RAM VPS instances never OOM.
	maxConcurrentHashes = 2

	// Precomputed valid PHC hash matching our RFC 9106 params; used to prevent email-enumeration timing leaks.
	dummyEncodedHash = "$argon2id$v=19$m=65536,t=3,p=4$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
)

var (
	ErrPasswordTooShort = errors.New("password must be at least 10 characters long")
	ErrPasswordTooLong  = errors.New("password must not exceed 128 characters")
	ErrInvalidHash      = errors.New("invalid password hash format")
)

// PasswordHasher hashes and verifies passwords with strong Argon2id and bounded concurrency.
type PasswordHasher struct {
	hashSemaphore chan struct{}
}

// NewPasswordHasher creates a PasswordHasher calibrated to protect low-RAM servers from burst OOMs.
func NewPasswordHasher() *PasswordHasher {
	return &PasswordHasher{
		hashSemaphore: make(chan struct{}, maxConcurrentHashes),
	}
}

// ValidatePasswordStrength enforces sane password length bounds at the trust boundary.
func ValidatePasswordStrength(plainPassword string) error {
	runeCount := utf8.RuneCountInString(plainPassword)
	if runeCount < minPasswordLength {
		return ErrPasswordTooShort
	}
	if len(plainPassword) > maxPasswordLength {
		return ErrPasswordTooLong
	}
	return nil
}

// Hash derives a strong Argon2id PHC string ($argon2id$v=19$m=65536,t=3,p=4$<salt>$<key>).
func (h *PasswordHasher) Hash(ctx context.Context, plainPassword string) (string, error) {
	if err := ValidatePasswordStrength(plainPassword); err != nil {
		return "", err
	}

	if err := h.acquireSlot(ctx); err != nil {
		return "", err
	}
	defer h.releaseSlot()

	salt := make([]byte, argon2SaltLength)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("generate argon2 salt: %w", err)
	}

	derivedKey := argon2.IDKey(
		[]byte(plainPassword),
		salt,
		argon2Iterations,
		argon2MemoryKiB,
		argon2Parallelism,
		argon2KeyLength,
	)

	encodedSalt := base64.RawStdEncoding.EncodeToString(salt)
	encodedKey := base64.RawStdEncoding.EncodeToString(derivedKey)

	return fmt.Sprintf(
		"$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version,
		argon2MemoryKiB,
		argon2Iterations,
		argon2Parallelism,
		encodedSalt,
		encodedKey,
	), nil
}

// Verify compares a plaintext password against a stored Argon2id PHC hash in constant time.
func (h *PasswordHasher) Verify(ctx context.Context, encodedHash string, plainPassword string) (bool, error) {
	if len(plainPassword) == 0 || len(plainPassword) > maxPasswordLength {
		return false, nil
	}

	params, salt, expectedKey, err := decodePHCHash(encodedHash)
	if err != nil {
		return false, err
	}

	if err := h.acquireSlot(ctx); err != nil {
		return false, err
	}
	defer h.releaseSlot()

	candidateKey := argon2.IDKey(
		[]byte(plainPassword),
		salt,
		params.iterations,
		params.memoryKiB,
		params.parallelism,
		uint32(len(expectedKey)),
	)

	return subtle.ConstantTimeCompare(candidateKey, expectedKey) == 1, nil
}

// VerifyDummy runs a full Argon2id derivation when an email does not exist to prevent timing enumeration.
func (h *PasswordHasher) VerifyDummy(ctx context.Context, plainPassword string) {
	_, _ = h.Verify(ctx, dummyEncodedHash, plainPassword)
}

func (h *PasswordHasher) acquireSlot(ctx context.Context) error {
	select {
	case h.hashSemaphore <- struct{}{}:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (h *PasswordHasher) releaseSlot() {
	<-h.hashSemaphore
}

type parsedArgon2Params struct {
	memoryKiB   uint32
	iterations  uint32
	parallelism uint8
}

func decodePHCHash(encodedHash string) (parsedArgon2Params, []byte, []byte, error) {
	parts := strings.Split(encodedHash, "$")
	if len(parts) != 6 || parts[0] != "" || parts[1] != "argon2id" {
		return parsedArgon2Params{}, nil, nil, ErrInvalidHash
	}

	var version int
	if _, err := fmt.Sscanf(parts[2], "v=%d", &version); err != nil || version != argon2.Version {
		return parsedArgon2Params{}, nil, nil, ErrInvalidHash
	}

	var params parsedArgon2Params
	for _, kv := range strings.Split(parts[3], ",") {
		key, val, ok := strings.Cut(kv, "=")
		if !ok {
			return parsedArgon2Params{}, nil, nil, ErrInvalidHash
		}
		num, err := strconv.ParseUint(val, 10, 32)
		if err != nil {
			return parsedArgon2Params{}, nil, nil, ErrInvalidHash
		}
		switch key {
		case "m":
			params.memoryKiB = uint32(num)
		case "t":
			params.iterations = uint32(num)
		case "p":
			if num == 0 || num > 255 {
				return parsedArgon2Params{}, nil, nil, ErrInvalidHash
			}
			params.parallelism = uint8(num)
		default:
			return parsedArgon2Params{}, nil, nil, ErrInvalidHash
		}
	}

	// Reject malformed or DoS-sized parameters from untrusted inputs.
	if params.memoryKiB < 8*1024 || params.memoryKiB > 512*1024 || params.iterations < 1 || params.iterations > 20 || params.parallelism < 1 {
		return parsedArgon2Params{}, nil, nil, ErrInvalidHash
	}

	salt, err := base64.RawStdEncoding.DecodeString(parts[4])
	if err != nil || len(salt) < 8 {
		return parsedArgon2Params{}, nil, nil, ErrInvalidHash
	}

	expectedKey, err := base64.RawStdEncoding.DecodeString(parts[5])
	if err != nil || len(expectedKey) < 16 {
		return parsedArgon2Params{}, nil, nil, ErrInvalidHash
	}

	return params, salt, expectedKey, nil
}
