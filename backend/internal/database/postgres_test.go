package database

import (
	"testing"

	"github.com/jackc/pgx/v5"
)

func TestBuildPoolConfigDefaultsAndLambdaOptions(t *testing.T) {
	const dsn = "postgres://user:pass@pooler.example.com:5432/patrakosh?sslmode=require"

	defaultCfg, err := BuildPoolConfig(dsn, DefaultPoolOptions())
	if err != nil {
		t.Fatalf("BuildPoolConfig(default) failed: %v", err)
	}
	if defaultCfg.MaxConns != 10 || defaultCfg.MinConns != 1 {
		t.Fatalf("expected default pool 10/1, got %d/%d", defaultCfg.MaxConns, defaultCfg.MinConns)
	}
	if defaultCfg.ConnConfig.DefaultQueryExecMode == pgx.QueryExecModeSimpleProtocol {
		t.Fatal("expected default VPS pool not to force SimpleProtocol")
	}

	lambdaCfg, err := BuildPoolConfig(dsn, PoolOptions{
		MaxConns:       2,
		MinConns:       0,
		SimpleProtocol: true,
	})
	if err != nil {
		t.Fatalf("BuildPoolConfig(lambda) failed: %v", err)
	}
	if lambdaCfg.MaxConns != 2 || lambdaCfg.MinConns != 0 {
		t.Fatalf("expected Lambda pool 2/0, got %d/%d", lambdaCfg.MaxConns, lambdaCfg.MinConns)
	}
	if lambdaCfg.ConnConfig.DefaultQueryExecMode != pgx.QueryExecModeSimpleProtocol {
		t.Fatalf("expected SimpleProtocol for Lambda pooler, got %v", lambdaCfg.ConnConfig.DefaultQueryExecMode)
	}
}
