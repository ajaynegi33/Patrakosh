package storage

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	MaxImageSizeBytes int64 = 2 * 1024 * 1024 // 2 MiB ceiling for compressed WebP/JPEG/PNG
	MaxPDFSizeBytes   int64 = 5 * 1024 * 1024 // 5 MiB ceiling for PDF policy & KYC files
	MaxFileNameLength       = 200
)

var (
	ErrDocumentNotFound = errors.New("document not found")
	ErrOwnerNotFound    = errors.New("referenced client, vehicle, or policy not found")

	sha256HexRegex        = regexp.MustCompile(`^[a-f0-9]{64}$`)
	aadhaarLastFourRegex  = regexp.MustCompile(`^[0-9]{4}$`)
	validDocumentTypeList = map[string]struct{}{
		"RC_FRONT":         {},
		"RC_BACK":          {},
		"PREVIOUS_POLICY":  {},
		"NEW_POLICY":       {},
		"PAN":              {},
		"MASKED_AADHAAR":   {},
		"DRIVING_LICENSE":  {},
		"INSPECTION_PHOTO": {},
		"PERMIT":           {},
		"FITNESS":          {},
		"OTHER":            {},
	}
	mimeToExtension = map[string]string{
		"image/webp":      "webp",
		"image/jpeg":      "jpg",
		"image/png":       "png",
		"application/pdf": "pdf",
	}
)

type Document struct {
	ID                    string    `json:"id"`
	ClientID              *string   `json:"clientId,omitempty"`
	VehicleID             *string   `json:"vehicleId,omitempty"`
	PolicyID              *string   `json:"policyId,omitempty"`
	DocumentType          string    `json:"documentType"`
	R2ObjectKey           string    `json:"r2ObjectKey"`
	OriginalFileName      string    `json:"originalFileName"`
	MimeType              string    `json:"mimeType"`
	CompressedSizeBytes   int64     `json:"compressedSizeBytes"`
	SHA256Hash            string    `json:"sha256Hash"`
	AadhaarLastFourDigits *string   `json:"aadhaarLastFourDigits,omitempty"`
	UploadedByUserID      *string   `json:"uploadedByUserId,omitempty"`
	CreatedAt             time.Time `json:"createdAt"`
}

type InsertDocumentInput struct {
	ClientID              *string
	VehicleID             *string
	PolicyID              *string
	DocumentType          string
	R2ObjectKey           string
	OriginalFileName      string
	MimeType              string
	CompressedSizeBytes   int64
	SHA256Hash            string
	AadhaarLastFourDigits *string
	UploadedByUserID      string
}

// DocumentStore handles PostgreSQL metadata and ref-counted deduplication for private R2 documents.
type DocumentStore struct {
	pool *pgxpool.Pool
}

func NewDocumentStore(pool *pgxpool.Pool) *DocumentStore {
	return &DocumentStore{pool: pool}
}

func IsValidDocumentType(docType string) bool {
	_, ok := validDocumentTypeList[docType]
	return ok
}

func IsValidSHA256Hex(hash string) bool {
	return sha256HexRegex.MatchString(hash)
}

func IsValidAadhaarLastFour(digits string) bool {
	return aadhaarLastFourRegex.MatchString(digits)
}

// MaxSizeForMime returns the max allowed byte ceiling for an allowed MIME type.
func MaxSizeForMime(mimeType string) (int64, bool) {
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "image/webp", "image/jpeg", "image/png":
		return MaxImageSizeBytes, true
	case "application/pdf":
		return MaxPDFSizeBytes, true
	default:
		return 0, false
	}
}

// BuildContentAddressedKey builds a deterministic R2 key so identical compressed files share one blob.
func BuildContentAddressedKey(sha256Hash string, mimeType string) (string, error) {
	ext, ok := mimeToExtension[strings.ToLower(strings.TrimSpace(mimeType))]
	if !ok {
		return "", errors.New("unsupported MIME type")
	}
	if !IsValidSHA256Hex(sha256Hash) {
		return "", errors.New("invalid SHA-256 hash")
	}
	return fmt.Sprintf("blobs/%s.%s", sha256Hash, ext), nil
}

// FindByOwnerAndHash detects an identical upload already linked to the exact same owner and document slot.
func (s *DocumentStore) FindByOwnerAndHash(
	ctx context.Context,
	clientID *string,
	vehicleID *string,
	policyID *string,
	documentType string,
	sha256Hash string,
) (Document, bool, error) {
	const querySQL = `
		SELECT id, client_id, vehicle_id, policy_id, document_type, r2_object_key,
		       original_file_name, mime_type, compressed_size_bytes, sha256_hash,
		       aadhaar_last_four_digits, uploaded_by_user_id, created_at
		FROM documents
		WHERE sha256_hash = $1
		  AND document_type = $2
		  AND client_id IS NOT DISTINCT FROM $3
		  AND vehicle_id IS NOT DISTINCT FROM $4
		  AND policy_id IS NOT DISTINCT FROM $5
		LIMIT 1
	`
	var doc Document
	err := s.pool.QueryRow(ctx, querySQL, sha256Hash, documentType, clientID, vehicleID, policyID).Scan(
		&doc.ID, &doc.ClientID, &doc.VehicleID, &doc.PolicyID, &doc.DocumentType, &doc.R2ObjectKey,
		&doc.OriginalFileName, &doc.MimeType, &doc.CompressedSizeBytes, &doc.SHA256Hash,
		&doc.AadhaarLastFourDigits, &doc.UploadedByUserID, &doc.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return Document{}, false, nil
	}
	if err != nil {
		return Document{}, false, fmt.Errorf("find owner document by hash: %w", err)
	}
	return doc, true, nil
}

// FindExistingBlobByHash checks whether an identical compressed file is already stored in R2.
func (s *DocumentStore) FindExistingBlobByHash(ctx context.Context, sha256Hash string) (r2Key string, sizeBytes int64, found bool, err error) {
	err = s.pool.QueryRow(
		ctx,
		`SELECT r2_object_key, compressed_size_bytes FROM documents WHERE sha256_hash = $1 LIMIT 1`,
		sha256Hash,
	).Scan(&r2Key, &sizeBytes)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, false, nil
	}
	if err != nil {
		return "", 0, false, fmt.Errorf("find existing blob by hash: %w", err)
	}
	return r2Key, sizeBytes, true, nil
}

func (s *DocumentStore) InsertDocument(ctx context.Context, input InsertDocumentInput) (Document, error) {
	const insertSQL = `
		INSERT INTO documents (
			client_id, vehicle_id, policy_id, document_type, r2_object_key,
			original_file_name, mime_type, compressed_size_bytes, sha256_hash,
			aadhaar_last_four_digits, uploaded_by_user_id
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
		RETURNING id, client_id, vehicle_id, policy_id, document_type, r2_object_key,
		          original_file_name, mime_type, compressed_size_bytes, sha256_hash,
		          aadhaar_last_four_digits, uploaded_by_user_id, created_at
	`
	var doc Document
	err := s.pool.QueryRow(
		ctx,
		insertSQL,
		input.ClientID, input.VehicleID, input.PolicyID, input.DocumentType, input.R2ObjectKey,
		input.OriginalFileName, input.MimeType, input.CompressedSizeBytes, input.SHA256Hash,
		input.AadhaarLastFourDigits, input.UploadedByUserID,
	).Scan(
		&doc.ID, &doc.ClientID, &doc.VehicleID, &doc.PolicyID, &doc.DocumentType, &doc.R2ObjectKey,
		&doc.OriginalFileName, &doc.MimeType, &doc.CompressedSizeBytes, &doc.SHA256Hash,
		&doc.AadhaarLastFourDigits, &doc.UploadedByUserID, &doc.CreatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23503" {
			return Document{}, ErrOwnerNotFound
		}
		return Document{}, fmt.Errorf("insert document: %w", err)
	}
	return doc, nil
}

func (s *DocumentStore) GetDocumentByID(ctx context.Context, documentID string) (Document, error) {
	const querySQL = `
		SELECT id, client_id, vehicle_id, policy_id, document_type, r2_object_key,
		       original_file_name, mime_type, compressed_size_bytes, sha256_hash,
		       aadhaar_last_four_digits, uploaded_by_user_id, created_at
		FROM documents
		WHERE id = $1
	`
	var doc Document
	err := s.pool.QueryRow(ctx, querySQL, documentID).Scan(
		&doc.ID, &doc.ClientID, &doc.VehicleID, &doc.PolicyID, &doc.DocumentType, &doc.R2ObjectKey,
		&doc.OriginalFileName, &doc.MimeType, &doc.CompressedSizeBytes, &doc.SHA256Hash,
		&doc.AadhaarLastFourDigits, &doc.UploadedByUserID, &doc.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return Document{}, ErrDocumentNotFound
	}
	if err != nil {
		return Document{}, fmt.Errorf("get document by id: %w", err)
	}
	return doc, nil
}

// ListDocuments lists documents belonging to a specific client, vehicle, or policy.
func (s *DocumentStore) ListDocuments(ctx context.Context, clientID, vehicleID, policyID *string) ([]Document, error) {
	whereClauses := make([]string, 0, 3)
	args := make([]any, 0, 3)

	if clientID != nil {
		args = append(args, *clientID)
		whereClauses = append(whereClauses, fmt.Sprintf("client_id = $%d", len(args)))
	}
	if vehicleID != nil {
		args = append(args, *vehicleID)
		whereClauses = append(whereClauses, fmt.Sprintf("vehicle_id = $%d", len(args)))
	}
	if policyID != nil {
		args = append(args, *policyID)
		whereClauses = append(whereClauses, fmt.Sprintf("policy_id = $%d", len(args)))
	}

	querySQL := fmt.Sprintf(`
		SELECT id, client_id, vehicle_id, policy_id, document_type, r2_object_key,
		       original_file_name, mime_type, compressed_size_bytes, sha256_hash,
		       aadhaar_last_four_digits, uploaded_by_user_id, created_at
		FROM documents
		WHERE %s
		ORDER BY created_at DESC
		LIMIT 100
	`, strings.Join(whereClauses, " AND "))

	rows, err := s.pool.Query(ctx, querySQL, args...)
	if err != nil {
		return nil, fmt.Errorf("list documents: %w", err)
	}
	defer rows.Close()

	docs := make([]Document, 0)
	for rows.Next() {
		var doc Document
		if err := rows.Scan(
			&doc.ID, &doc.ClientID, &doc.VehicleID, &doc.PolicyID, &doc.DocumentType, &doc.R2ObjectKey,
			&doc.OriginalFileName, &doc.MimeType, &doc.CompressedSizeBytes, &doc.SHA256Hash,
			&doc.AadhaarLastFourDigits, &doc.UploadedByUserID, &doc.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan document: %w", err)
		}
		docs = append(docs, doc)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate documents: %w", err)
	}
	return docs, nil
}

// DeleteDocumentAndCheckRefCount deletes a document row and reports how many other rows still use its R2 blob.
func (s *DocumentStore) DeleteDocumentAndCheckRefCount(ctx context.Context, documentID string) (r2ObjectKey string, remainingRefs int, err error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return "", 0, fmt.Errorf("begin delete document tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	err = tx.QueryRow(
		ctx,
		`DELETE FROM documents WHERE id = $1 RETURNING r2_object_key`,
		documentID,
	).Scan(&r2ObjectKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, ErrDocumentNotFound
	}
	if err != nil {
		return "", 0, fmt.Errorf("delete document row: %w", err)
	}

	if err := tx.QueryRow(
		ctx,
		`SELECT COUNT(*) FROM documents WHERE r2_object_key = $1`,
		r2ObjectKey,
	).Scan(&remainingRefs); err != nil {
		return "", 0, fmt.Errorf("count remaining blob references: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return "", 0, fmt.Errorf("commit delete document tx: %w", err)
	}
	return r2ObjectKey, remainingRefs, nil
}
