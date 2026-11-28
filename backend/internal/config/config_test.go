package config

import (
	"testing"
)

func TestLoadValidationAndOrigins(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://user:pass@localhost:5432/patrakosh?sslmode=disable")
	t.Setenv("SERVER_PORT", "8080")
	t.Setenv("ALLOWED_ORIGINS", "https://patrakosh.vercel.app/, http://localhost:3000 ")
	t.Setenv("APP_ENV", "production")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("expected valid config, got error: %v", err)
	}
	if cfg.ServerPort != 8080 {
		t.Fatalf("expected port 8080, got %d", cfg.ServerPort)
	}
	if len(cfg.AllowedOrigins) != 2 || cfg.AllowedOrigins[0] != "https://patrakosh.vercel.app" || cfg.AllowedOrigins[1] != "http://localhost:3000" {
		t.Fatalf("unexpected parsed origins: %#v", cfg.AllowedOrigins)
	}
}

func TestLoadRejectsInvalidPort(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://user:pass@localhost:5432/patrakosh")
	t.Setenv("SERVER_PORT", "99999")

	if _, err := Load(); err == nil {
		t.Fatal("expected error for invalid SERVER_PORT, got nil")
	}
}
