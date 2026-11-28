package auth

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
)

func TestArgon2idStrongHashAndVerify(t *testing.T) {
	hasher := NewPasswordHasher()
	ctx := context.Background()

	encodedHash, err := hasher.Hash(ctx, "Patrakosh@2026!")
	if err != nil {
		t.Fatalf("Hash failed: %v", err)
	}

	if !strings.HasPrefix(encodedHash, "$argon2id$v=19$m=65536,t=3,p=4$") {
		t.Fatalf("expected strong RFC 9106 PHC prefix, got %q", encodedHash)
	}

	matched, err := hasher.Verify(ctx, encodedHash, "Patrakosh@2026!")
	if err != nil || !matched {
		t.Fatalf("expected matching password to verify, matched=%v err=%v", matched, err)
	}

	wrongMatched, err := hasher.Verify(ctx, encodedHash, "WrongPassword99!")
	if err != nil || wrongMatched {
		t.Fatalf("expected wrong password to fail, matched=%v err=%v", wrongMatched, err)
	}
}

func TestPasswordBoundsAndCorruptedPHC(t *testing.T) {
	hasher := NewPasswordHasher()
	ctx := context.Background()

	if _, err := hasher.Hash(ctx, "short123"); !errors.Is(err, ErrPasswordTooShort) {
		t.Fatalf("expected ErrPasswordTooShort, got %v", err)
	}
	if _, err := hasher.Hash(ctx, strings.Repeat("a", 129)); !errors.Is(err, ErrPasswordTooLong) {
		t.Fatalf("expected ErrPasswordTooLong, got %v", err)
	}
	if _, err := hasher.Verify(ctx, "$bcrypt$invalid", "Patrakosh@2026!"); !errors.Is(err, ErrInvalidHash) {
		t.Fatalf("expected ErrInvalidHash for corrupted hash, got %v", err)
	}
}

func TestPasswordHasherConcurrencySemaphore(t *testing.T) {
	hasher := NewPasswordHasher()
	ctx := context.Background()

	var wg sync.WaitGroup
	errCh := make(chan error, 4)

	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := hasher.Hash(ctx, "ConcurrentPass@2026"); err != nil {
				errCh <- err
			}
		}()
	}

	wg.Wait()
	close(errCh)
	for err := range errCh {
		t.Fatalf("concurrent hash failed: %v", err)
	}
}
