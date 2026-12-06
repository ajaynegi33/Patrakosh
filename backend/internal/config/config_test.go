package config

import (
	"testing"
)

func TestLoadValidationAndOrigins(t *testing.T) {
	t.Setenv("AWS_LAMBDA_RUNTIME_API", "")
	t.Setenv("SKIP_MIGRATIONS", "")
	t.Setenv("DB_MAX_CONNS", "")
	t.Setenv("DB_MIN_CONNS", "")
	t.Setenv("DB_SIMPLE_PROTOCOL", "")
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
	if cfg.IsLambda || cfg.SkipMigrations || cfg.DBSimpleProtocol {
		t.Fatalf("expected non-Lambda defaults, got %+v", cfg)
	}
	if cfg.DBMaxConns != 10 || cfg.DBMinConns != 1 {
		t.Fatalf("expected default DB pool 10/1, got %d/%d", cfg.DBMaxConns, cfg.DBMinConns)
	}
}

func TestLoadLambdaAutoDefaultsAndOverrides(t *testing.T) {
	t.Setenv("AWS_LAMBDA_RUNTIME_API", "127.0.0.1:9001")
	t.Setenv("DATABASE_URL", "postgres://user:pass@pooler.neon.tech:5432/patrakosh?sslmode=require")
	t.Setenv("ALLOWED_ORIGINS", "https://patrakosh-pi.vercel.app")
	t.Setenv("SKIP_MIGRATIONS", "")
	t.Setenv("DB_MAX_CONNS", "")
	t.Setenv("DB_MIN_CONNS", "")
	t.Setenv("DB_SIMPLE_PROTOCOL", "")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("expected valid Lambda config, got error: %v", err)
	}
	if !cfg.IsLambda || !cfg.SkipMigrations || !cfg.DBSimpleProtocol {
		t.Fatalf("expected Lambda auto-defaults enabled, got %+v", cfg)
	}
	if cfg.DBMaxConns != 2 || cfg.DBMinConns != 0 {
		t.Fatalf("expected Lambda pool defaults 2/0, got %d/%d", cfg.DBMaxConns, cfg.DBMinConns)
	}

	t.Setenv("SKIP_MIGRATIONS", "false")
	t.Setenv("DB_MAX_CONNS", "4")
	t.Setenv("DB_MIN_CONNS", "1")
	t.Setenv("DB_SIMPLE_PROTOCOL", "false")

	overridden, err := Load()
	if err != nil {
		t.Fatalf("expected overridden Lambda config to load, got error: %v", err)
	}
	if overridden.SkipMigrations || overridden.DBSimpleProtocol || overridden.DBMaxConns != 4 || overridden.DBMinConns != 1 {
		t.Fatalf("unexpected overridden config: %+v", overridden)
	}
}

func TestLoadRejectsInvalidPoolAndBoolEnv(t *testing.T) {
	t.Setenv("AWS_LAMBDA_RUNTIME_API", "127.0.0.1:9001")
	t.Setenv("DATABASE_URL", "postgres://user:pass@localhost:5432/patrakosh")

	t.Setenv("DB_MAX_CONNS", "2")
	t.Setenv("DB_MIN_CONNS", "3")
	if _, err := Load(); err == nil {
		t.Fatal("expected error when DB_MIN_CONNS > DB_MAX_CONNS")
	}

	t.Setenv("DB_MIN_CONNS", "0")
	t.Setenv("SKIP_MIGRATIONS", "not-a-bool")
	if _, err := Load(); err == nil {
		t.Fatal("expected error for invalid SKIP_MIGRATIONS value")
	}
}

func TestLoadRejectsInvalidPort(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://user:pass@localhost:5432/patrakosh")
	t.Setenv("SERVER_PORT", "99999")

	if _, err := Load(); err == nil {
		t.Fatal("expected error for invalid SERVER_PORT, got nil")
	}
}
