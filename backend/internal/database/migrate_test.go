package database

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"
)

// TestMigrationsAndIndianDomainConstraints runs against TEST_DATABASE_URL (or DATABASE_URL when explicitly enabled).
func TestMigrationsAndIndianDomainConstraints(t *testing.T) {
	testDatabaseURL := strings.TrimSpace(os.Getenv("TEST_DATABASE_URL"))
	if testDatabaseURL == "" {
		t.Skip("skipping live PostgreSQL migration test: set TEST_DATABASE_URL to verify against a PostgreSQL database")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pool, err := Connect(ctx, testDatabaseURL)
	if err != nil {
		t.Fatalf("connect test database: %v", err)
	}
	defer pool.Close()

	// 1. Run migrations twice to verify idempotency.
	if _, err := RunMigrations(ctx, pool); err != nil {
		t.Fatalf("first RunMigrations failed: %v", err)
	}
	secondRunApplied, err := RunMigrations(ctx, pool)
	if err != nil {
		t.Fatalf("second RunMigrations failed: %v", err)
	}
	if secondRunApplied != 0 {
		t.Fatalf("expected 0 migrations on second run, got %d", secondRunApplied)
	}

	// 2. Verify domain constraints inside a rolled-back transaction so we leave the DB spotless.
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatalf("begin verification tx: %v", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Invalid Indian mobile must be rejected.
	if _, err := tx.Exec(ctx, `SAVEPOINT sp_bad_mobile`); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO clients (full_name, mobile_number) VALUES ('Test User', '1234567890')`); err == nil {
		t.Fatal("expected CHECK constraint failure for non-Indian mobile number starting with 1")
	}
	_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_bad_mobile`)

	// Insert valid client.
	var clientID string
	err = tx.QueryRow(
		ctx,
		`INSERT INTO clients (full_name, mobile_number) VALUES ('Rajesh Sharma', '9876543210') RETURNING id`,
	).Scan(&clientID)
	if err != nil {
		t.Fatalf("insert valid client: %v", err)
	}

	// Multiple brand-new unregistered vehicles ("NEW") must be allowed.
	var vehicleID string
	for i := 0; i < 2; i++ {
		err = tx.QueryRow(
			ctx,
			`INSERT INTO vehicles (client_id, registration_number, is_unregistered_new, vehicle_category, make_and_model)
			 VALUES ($1, 'NEW', TRUE, '4W_PRIVATE', 'Maruti Swift VXi') RETURNING id`,
			clientID,
		).Scan(&vehicleID)
		if err != nil {
			t.Fatalf("insert unregistered NEW vehicle #%d: %v", i+1, err)
		}
	}

	// Invalid NCB slab (15%) must be rejected.
	_, _ = tx.Exec(ctx, `SAVEPOINT sp_bad_ncb`)
	_, err = tx.Exec(
		ctx,
		`INSERT INTO policies (vehicle_id, insurer_name, policy_type, policy_start_date, policy_expiry_date, no_claim_bonus_percent)
		 VALUES ($1, 'HDFC ERGO', 'COMPREHENSIVE', '2026-04-01', '2027-03-31', 15)`,
		vehicleID,
	)
	if err == nil {
		t.Fatal("expected CHECK constraint failure for invalid NCB slab 15")
	}
	_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_bad_ncb`)

	// Policy expiry before start date must be rejected.
	_, _ = tx.Exec(ctx, `SAVEPOINT sp_bad_dates`)
	_, err = tx.Exec(
		ctx,
		`INSERT INTO policies (vehicle_id, insurer_name, policy_type, policy_start_date, policy_expiry_date)
		 VALUES ($1, 'HDFC ERGO', 'COMPREHENSIVE', '2026-04-01', '2026-03-31')`,
		vehicleID,
	)
	if err == nil {
		t.Fatal("expected CHECK constraint failure when policy_expiry_date < policy_start_date")
	}
	_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_bad_dates`)

	// Full 12-digit unmasked Aadhaar must be rejected at DB layer.
	_, _ = tx.Exec(ctx, `SAVEPOINT sp_bad_aadhaar`)
	_, err = tx.Exec(
		ctx,
		`INSERT INTO documents (client_id, document_type, r2_object_key, original_file_name, mime_type, compressed_size_bytes, sha256_hash, aadhaar_last_four_digits)
		 VALUES ($1, 'MASKED_AADHAAR', 'clients/test/aadhaar.webp', 'aadhaar.webp', 'image/webp', 102400, $2, '123456789012')`,
		clientID,
		strings.Repeat("a", 64),
	)
	if err == nil {
		t.Fatal("expected CHECK constraint failure for 12-digit unmasked Aadhaar number")
	}
	_, _ = tx.Exec(ctx, `ROLLBACK TO SAVEPOINT sp_bad_aadhaar`)
}
