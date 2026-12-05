package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	RoleOwner = "OWNER"
	RoleStaff = "STAFF"

	// Arbitrary fixed key used with pg_advisory_xact_lock to prevent concurrent double-owner setup.
	initialOwnerSetupLockKey int64 = 741902311
)

var (
	ErrUserNotFound            = errors.New("user not found")
	ErrEmailAlreadyExists      = errors.New("email address is already registered")
	ErrOwnerAlreadyInitialized = errors.New("owner account is already initialized")
	ErrSessionNotFound         = errors.New("session not found or expired")
)

// User represents an agency user (Owner or Staff). PasswordHash is never serialized to JSON.
type User struct {
	ID           string    `json:"id"`
	FullName     string    `json:"fullName"`
	Email        string    `json:"email"`
	MobileNumber *string   `json:"mobileNumber,omitempty"`
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"`
	IsActive     bool      `json:"isActive"`
	CreatedAt    time.Time `json:"createdAt"`
	UpdatedAt    time.Time `json:"updatedAt"`
}

// AuthenticatedSession holds the resolved active session and user attached to a request context.
type AuthenticatedSession struct {
	SessionID string
	User      User
	ExpiresAt time.Time
}

// CreateUserInput carries validated user creation fields into the auth store.
type CreateUserInput struct {
	FullName     string
	Email        string
	MobileNumber *string
	PasswordHash string
	Role         string
}

// Store handles PostgreSQL persistence for users, sessions, and security audit logs.
type Store struct {
	pool *pgxpool.Pool
}

// NewStore wraps a pgxpool.Pool for auth operations.
func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// HasAnyUsers checks whether the agency owner account has been initialized.
func (s *Store) HasAnyUsers(ctx context.Context) (bool, error) {
	var exists bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users LIMIT 1)`).Scan(&exists); err != nil {
		return false, fmt.Errorf("check users existence: %w", err)
	}
	return exists, nil
}

// CreateInitialOwner atomically creates the very first OWNER account while blocking concurrent calls.
func (s *Store) CreateInitialOwner(ctx context.Context, input CreateUserInput) (User, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, fmt.Errorf("begin setup-owner tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock($1)`, initialOwnerSetupLockKey); err != nil {
		return User{}, fmt.Errorf("acquire setup lock: %w", err)
	}

	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users LIMIT 1)`).Scan(&exists); err != nil {
		return User{}, fmt.Errorf("check existing users: %w", err)
	}
	if exists {
		return User{}, ErrOwnerAlreadyInitialized
	}

	user, err := insertUserRow(ctx, tx, CreateUserInput{
		FullName:     input.FullName,
		Email:        strings.ToLower(strings.TrimSpace(input.Email)),
		MobileNumber: input.MobileNumber,
		PasswordHash: input.PasswordHash,
		Role:         RoleOwner,
	})
	if err != nil {
		return User{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return User{}, fmt.Errorf("commit initial owner: %w", err)
	}
	return user, nil
}

// CreateUser inserts a new STAFF or OWNER user (called only by OWNER endpoints).
func (s *Store) CreateUser(ctx context.Context, input CreateUserInput) (User, error) {
	return insertUserRow(ctx, s.pool, CreateUserInput{
		FullName:     input.FullName,
		Email:        strings.ToLower(strings.TrimSpace(input.Email)),
		MobileNumber: input.MobileNumber,
		PasswordHash: input.PasswordHash,
		Role:         input.Role,
	})
}

type queryRower interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func insertUserRow(ctx context.Context, q queryRower, input CreateUserInput) (User, error) {
	const insertSQL = `
		INSERT INTO users (full_name, email, mobile_number, password_hash, role)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, full_name, email, mobile_number, password_hash, role, is_active, created_at, updated_at
	`
	var user User
	err := q.QueryRow(
		ctx,
		insertSQL,
		input.FullName,
		input.Email,
		input.MobileNumber,
		input.PasswordHash,
		input.Role,
	).Scan(
		&user.ID,
		&user.FullName,
		&user.Email,
		&user.MobileNumber,
		&user.PasswordHash,
		&user.Role,
		&user.IsActive,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return User{}, ErrEmailAlreadyExists
		}
		return User{}, fmt.Errorf("insert user: %w", err)
	}
	return user, nil
}

// FindUserByEmail fetches a user case-insensitively by email.
func (s *Store) FindUserByEmail(ctx context.Context, email string) (User, error) {
	const querySQL = `
		SELECT id, full_name, email, mobile_number, password_hash, role, is_active, created_at, updated_at
		FROM users
		WHERE LOWER(email) = LOWER($1)
	`
	var user User
	err := s.pool.QueryRow(ctx, querySQL, strings.TrimSpace(email)).Scan(
		&user.ID,
		&user.FullName,
		&user.Email,
		&user.MobileNumber,
		&user.PasswordHash,
		&user.Role,
		&user.IsActive,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrUserNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("find user by email: %w", err)
	}
	return user, nil
}

// ListUsers returns all agency users ordered by role (OWNER first) then creation date.
func (s *Store) ListUsers(ctx context.Context) ([]User, error) {
	const querySQL = `
		SELECT id, full_name, email, mobile_number, password_hash, role, is_active, created_at, updated_at
		FROM users
		ORDER BY CASE WHEN role = 'OWNER' THEN 0 ELSE 1 END, created_at ASC
	`
	rows, err := s.pool.Query(ctx, querySQL)
	if err != nil {
		return nil, fmt.Errorf("list users: %w", err)
	}
	defer rows.Close()

	users := make([]User, 0)
	for rows.Next() {
		var user User
		if err := rows.Scan(
			&user.ID,
			&user.FullName,
			&user.Email,
			&user.MobileNumber,
			&user.PasswordHash,
			&user.Role,
			&user.IsActive,
			&user.CreatedAt,
			&user.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan user: %w", err)
		}
		users = append(users, user)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate users: %w", err)
	}
	return users, nil
}

// SetUserActiveStatus toggles user activation and immediately revokes all sessions on deactivation.
func (s *Store) SetUserActiveStatus(ctx context.Context, userID string, isActive bool) (User, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, fmt.Errorf("begin update user status tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	const updateSQL = `
		UPDATE users
		SET is_active = $2
		WHERE id = $1
		RETURNING id, full_name, email, mobile_number, password_hash, role, is_active, created_at, updated_at
	`
	var user User
	err = tx.QueryRow(ctx, updateSQL, userID, isActive).Scan(
		&user.ID,
		&user.FullName,
		&user.Email,
		&user.MobileNumber,
		&user.PasswordHash,
		&user.Role,
		&user.IsActive,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrUserNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("update user active status: %w", err)
	}

	if !isActive {
		if _, err := tx.Exec(
			ctx,
			`UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
			userID,
		); err != nil {
			return User{}, fmt.Errorf("revoke deactivated user sessions: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return User{}, fmt.Errorf("commit user status update: %w", err)
	}
	return user, nil
}

// UpdatePasswordAndRevokeOtherSessions stores a new password hash and revokes every other session.
func (s *Store) UpdatePasswordAndRevokeOtherSessions(
	ctx context.Context,
	userID string,
	newPasswordHash string,
	keepSessionID string,
) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin password change tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	tag, err := tx.Exec(ctx, `UPDATE users SET password_hash = $2 WHERE id = $1`, userID, newPasswordHash)
	if err != nil {
		return fmt.Errorf("update password hash: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrUserNotFound
	}

	if _, err := tx.Exec(
		ctx,
		`UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL`,
		userID,
		keepSessionID,
	); err != nil {
		return fmt.Errorf("revoke other sessions: %w", err)
	}

	return tx.Commit(ctx)
}

// CreateSession persists a hashed Bearer session token.
func (s *Store) CreateSession(
	ctx context.Context,
	userID string,
	tokenSHA256 string,
	userAgent string,
	ipAddress string,
	expiresAt time.Time,
) (string, error) {
	const insertSQL = `
		INSERT INTO sessions (user_id, token_sha256, user_agent, ip_address, expires_at)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id
	`
	var sessionID string
	err := s.pool.QueryRow(ctx, insertSQL, userID, tokenSHA256, userAgent, ipAddress, expiresAt).Scan(&sessionID)
	if err != nil {
		return "", fmt.Errorf("insert session: %w", err)
	}
	return sessionID, nil
}

// FindActiveSessionByTokenHash resolves a valid, unexpired, unrevoked session for an active user.
func (s *Store) FindActiveSessionByTokenHash(ctx context.Context, tokenSHA256 string) (AuthenticatedSession, error) {
	const querySQL = `
		SELECT
			s.id,
			s.expires_at,
			u.id,
			u.full_name,
			u.email,
			u.mobile_number,
			u.password_hash,
			u.role,
			u.is_active,
			u.created_at,
			u.updated_at
		FROM sessions s
		INNER JOIN users u ON u.id = s.user_id
		WHERE s.token_sha256 = $1
		  AND s.revoked_at IS NULL
		  AND s.expires_at > NOW()
		  AND u.is_active = TRUE
	`
	var result AuthenticatedSession
	err := s.pool.QueryRow(ctx, querySQL, tokenSHA256).Scan(
		&result.SessionID,
		&result.ExpiresAt,
		&result.User.ID,
		&result.User.FullName,
		&result.User.Email,
		&result.User.MobileNumber,
		&result.User.PasswordHash,
		&result.User.Role,
		&result.User.IsActive,
		&result.User.CreatedAt,
		&result.User.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return AuthenticatedSession{}, ErrSessionNotFound
	}
	if err != nil {
		return AuthenticatedSession{}, fmt.Errorf("find active session: %w", err)
	}
	return result, nil
}

// RevokeSession revokes a single session by ID.
func (s *Store) RevokeSession(ctx context.Context, sessionID string) error {
	_, err := s.pool.Exec(ctx, `UPDATE sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL`, sessionID)
	if err != nil {
		return fmt.Errorf("revoke session: %w", err)
	}
	return nil
}

// RevokeAllUserSessions revokes every active session belonging to userID.
func (s *Store) RevokeAllUserSessions(ctx context.Context, userID string) error {
	_, err := s.pool.Exec(ctx, `UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`, userID)
	if err != nil {
		return fmt.Errorf("revoke all user sessions: %w", err)
	}
	return nil
}

// PruneExpiredSessions deletes stale expired/revoked sessions older than 30 days to keep DB storage small.
func (s *Store) PruneExpiredSessions(ctx context.Context) (int64, error) {
	tag, err := s.pool.Exec(
		ctx,
		`DELETE FROM sessions
		 WHERE expires_at < NOW() - INTERVAL '30 days'
		    OR (revoked_at IS NOT NULL AND revoked_at < NOW() - INTERVAL '30 days')`,
	)
	if err != nil {
		return 0, fmt.Errorf("prune expired sessions: %w", err)
	}
	return tag.RowsAffected(), nil
}

// PruneOldAuditLogs deletes audit trail rows older than retentionDays (e.g. 365) so audit_logs never grows unbounded.
func (s *Store) PruneOldAuditLogs(ctx context.Context, retentionDays int) (int64, error) {
	if retentionDays < 30 {
		retentionDays = 30
	}
	tag, err := s.pool.Exec(
		ctx,
		`DELETE FROM audit_logs
		 WHERE created_at < NOW() - ($1 * INTERVAL '1 day')`,
		retentionDays,
	)
	if err != nil {
		return 0, fmt.Errorf("prune old audit logs: %w", err)
	}
	return tag.RowsAffected(), nil
}

// WriteAuditLog records a security-relevant event in audit_logs.
func (s *Store) WriteAuditLog(
	ctx context.Context,
	actorUserID *string,
	action string,
	entityType string,
	entityID *string,
	metadata map[string]any,
	ipAddress string,
) error {
	metadataJSON := []byte("{}")
	if len(metadata) > 0 {
		encoded, err := json.Marshal(metadata)
		if err == nil {
			metadataJSON = encoded
		}
	}

	const insertSQL = `
		INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata, ip_address)
		VALUES ($1, $2, $3, $4, $5::jsonb, $6)
	`
	_, err := s.pool.Exec(ctx, insertSQL, actorUserID, action, entityType, entityID, string(metadataJSON), ipAddress)
	if err != nil {
		return fmt.Errorf("insert audit log: %w", err)
	}
	return nil
}
