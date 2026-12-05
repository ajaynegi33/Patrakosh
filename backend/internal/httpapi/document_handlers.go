package httpapi

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"patrakosh/backend/internal/storage"
)

// DocumentHandler serves private Cloudflare R2 document upload, magic-byte confirmation, presigned download, and 1-to-1 deletion.
type DocumentHandler struct {
	store       *storage.DocumentStore
	r2          storage.ObjectStorage
	tokenSigner *storage.UploadTokenSigner
	sessions    SessionLookup
	auditWriter AuditWriter
	logger      *slog.Logger
	nowFunc     func() time.Time
}

func NewDocumentHandler(
	store *storage.DocumentStore,
	r2 storage.ObjectStorage,
	tokenSigner *storage.UploadTokenSigner,
	sessions SessionLookup,
	auditWriter AuditWriter,
	logger *slog.Logger,
) *DocumentHandler {
	return &DocumentHandler{
		store:       store,
		r2:          r2,
		tokenSigner: tokenSigner,
		sessions:    sessions,
		auditWriter: auditWriter,
		logger:      logger,
		nowFunc:     time.Now,
	}
}

func (h *DocumentHandler) RegisterRoutes(mux *http.ServeMux) {
	requireAuth := RequireAuth(h.sessions)

	mux.Handle("GET /api/v1/documents", requireAuth(http.HandlerFunc(h.handleListDocuments)))
	mux.Handle("POST /api/v1/documents/presign-upload", requireAuth(http.HandlerFunc(h.handlePresignUpload)))
	mux.Handle("POST /api/v1/documents/confirm", requireAuth(http.HandlerFunc(h.handleConfirmUpload)))
	mux.Handle("GET /api/v1/documents/{id}/download-url", requireAuth(http.HandlerFunc(h.handleDownloadURL)))
	mux.Handle("DELETE /api/v1/documents/{id}", requireAuth(RequireOwner(http.HandlerFunc(h.handleDeleteDocument))))
}

func (h *DocumentHandler) handleListDocuments(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	clientID, err := parseOptionalUUIDParam("clientId", q.Get("clientId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	vehicleID, err := parseOptionalUUIDParam("vehicleId", q.Get("vehicleId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	policyID, err := parseOptionalUUIDParam("policyId", q.Get("policyId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if clientID == nil && vehicleID == nil && policyID == nil {
		writeError(w, http.StatusBadRequest, "provide at least one of clientId, vehicleId, or policyId")
		return
	}

	docs, err := h.store.ListDocuments(r.Context(), clientID, vehicleID, policyID)
	if err != nil {
		h.logger.Error("list documents failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to load documents")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"documents": docs})
}

type presignUploadRequest struct {
	ClientID               *string `json:"clientId"`
	VehicleID              *string `json:"vehicleId"`
	PolicyID               *string `json:"policyId"`
	DocumentType           string  `json:"documentType"`
	OriginalFileName       string  `json:"originalFileName"`
	MimeType               string  `json:"mimeType"`
	CompressedSizeBytes    int64   `json:"compressedSizeBytes"`
	SHA256Hash             string  `json:"sha256Hash"`
	AadhaarLastFourDigits  *string `json:"aadhaarLastFourDigits"`
	AadhaarMaskedConfirmed bool    `json:"aadhaarMaskedConfirmed"`
}

func (h *DocumentHandler) handlePresignUpload(w http.ResponseWriter, r *http.Request) {
	if h.r2 == nil || h.tokenSigner == nil {
		writeError(w, http.StatusServiceUnavailable, "document storage is not configured on this server")
		return
	}
	session, _ := SessionFromContext(r.Context())

	var payload presignUploadRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	validated, err := validateDocumentMetadata(
		payload.ClientID,
		payload.VehicleID,
		payload.PolicyID,
		payload.DocumentType,
		payload.OriginalFileName,
		payload.MimeType,
		payload.CompressedSizeBytes,
		payload.SHA256Hash,
		payload.AadhaarLastFourDigits,
		payload.AadhaarMaskedConfirmed,
	)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	// Same-owner duplicate check only (prevents accidental double-uploads without cross-record blob sharing).
	existingDoc, alreadyLinked, err := h.store.FindByOwnerAndHash(
		r.Context(),
		validated.clientID,
		validated.vehicleID,
		validated.policyID,
		validated.documentType,
		validated.sha256Hash,
	)
	if err != nil {
		h.logger.Error("check same-owner duplicate failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to check document status")
		return
	}
	if alreadyLinked {
		writeJSON(w, http.StatusOK, map[string]any{
			"status":   "already_exists",
			"document": existingDoc,
		})
		return
	}

	// Generate an exclusive server-owned UUID key (documents/<uuid>.<ext>) so clients can never pick/overwrite keys.
	objectKey, err := storage.GenerateUniqueObjectKey(validated.mimeType)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to generate storage key")
		return
	}

	// Sign exact Content-Length + Content-Type so Cloudflare R2 rejects oversized/undersized uploads before storing.
	uploadURL, err := h.r2.PresignPut(objectKey, validated.mimeType, validated.compressedSizeBytes, storage.PresignedURLTTL)
	if err != nil {
		h.logger.Error("presign R2 PUT failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to prepare upload URL")
		return
	}

	uploadToken, err := h.tokenSigner.Sign(storage.PendingUploadClaims{
		R2ObjectKey:           objectKey,
		ClientID:              validated.clientID,
		VehicleID:             validated.vehicleID,
		PolicyID:              validated.policyID,
		DocumentType:          validated.documentType,
		OriginalFileName:      validated.originalFileName,
		MimeType:              validated.mimeType,
		ExpectedSizeBytes:     validated.compressedSizeBytes,
		SHA256Hash:            validated.sha256Hash,
		AadhaarLastFourDigits: validated.aadhaarLastFour,
		UploadedByUserID:      session.User.ID,
		ExpiresAt:             h.nowFunc().UTC().Add(storage.UploadTokenTTL),
	})
	if err != nil {
		h.logger.Error("sign upload token failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to prepare upload token")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"status":           "upload_required",
		"uploadUrl":        uploadURL,
		"uploadToken":      uploadToken,
		"expiresInSeconds": int(storage.PresignedURLTTL.Seconds()),
		"requiredHeaders": map[string]string{
			"Content-Type": validated.mimeType,
		},
	})
}

type confirmUploadRequest struct {
	UploadToken string `json:"uploadToken"`
}

func (h *DocumentHandler) handleConfirmUpload(w http.ResponseWriter, r *http.Request) {
	if h.r2 == nil || h.tokenSigner == nil {
		writeError(w, http.StatusServiceUnavailable, "document storage is not configured on this server")
		return
	}
	session, _ := SessionFromContext(r.Context())

	var payload confirmUploadRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	claims, err := h.tokenSigner.Verify(payload.UploadToken, h.nowFunc())
	if errors.Is(err, storage.ErrExpiredUploadToken) {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid uploadToken")
		return
	}
	if claims.UploadedByUserID != session.User.ID {
		writeError(w, http.StatusForbidden, "uploadToken belongs to a different user")
		return
	}

	maxAllowedSize, allowed := storage.MaxSizeForMime(claims.MimeType)
	if !allowed {
		writeError(w, http.StatusBadRequest, "unsupported MIME type")
		return
	}

	// Read only the first 16 bytes from R2 to verify existence, exact byte size, and real binary magic bytes.
	headerBytes, actualSizeBytes, exists, err := h.r2.InspectObjectHeader(r.Context(), claims.R2ObjectKey)
	if err != nil {
		h.logger.Error("R2 header inspect failed", "error", err)
		writeError(w, http.StatusBadGateway, "failed to verify uploaded file in storage")
		return
	}
	if !exists {
		writeError(w, http.StatusBadRequest, "uploaded file was not found in storage; retry upload")
		return
	}
	if actualSizeBytes <= 0 || actualSizeBytes != claims.ExpectedSizeBytes || actualSizeBytes > maxAllowedSize {
		_ = h.r2.DeleteObject(r.Context(), claims.R2ObjectKey)
		writeError(w, http.StatusBadRequest, "uploaded file size does not match declared size or exceeds limit")
		return
	}
	if !storage.VerifyMagicBytes(claims.MimeType, headerBytes) {
		_ = h.r2.DeleteObject(r.Context(), claims.R2ObjectKey)
		writeError(w, http.StatusBadRequest, "uploaded file content does not match declared file type")
		return
	}

	doc, err := h.store.InsertDocument(r.Context(), storage.InsertDocumentInput{
		ClientID:              claims.ClientID,
		VehicleID:             claims.VehicleID,
		PolicyID:              claims.PolicyID,
		DocumentType:          claims.DocumentType,
		R2ObjectKey:           claims.R2ObjectKey,
		OriginalFileName:      claims.OriginalFileName,
		MimeType:              claims.MimeType,
		CompressedSizeBytes:   actualSizeBytes,
		SHA256Hash:            claims.SHA256Hash,
		AadhaarLastFourDigits: claims.AadhaarLastFourDigits,
		UploadedByUserID:      session.User.ID,
	})
	if errors.Is(err, storage.ErrOwnerNotFound) {
		_ = h.r2.DeleteObject(r.Context(), claims.R2ObjectKey)
		writeError(w, http.StatusNotFound, err.Error())
		return
	}
	if errors.Is(err, storage.ErrAlreadyConfirmed) {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		h.logger.Error("confirm document insert failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to save document record")
		return
	}

	h.recordDocAudit(r, session.User.ID, "DOCUMENT_UPLOADED", doc.ID, map[string]any{
		"documentType": doc.DocumentType,
		"sizeBytes":    actualSizeBytes,
	})

	writeJSON(w, http.StatusCreated, map[string]any{"document": doc})
}

func (h *DocumentHandler) handleDownloadURL(w http.ResponseWriter, r *http.Request) {
	if h.r2 == nil {
		writeError(w, http.StatusServiceUnavailable, "document storage is not configured on this server")
		return
	}
	session, _ := SessionFromContext(r.Context())

	documentID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(documentID) {
		writeError(w, http.StatusBadRequest, "invalid document ID")
		return
	}

	doc, err := h.store.GetDocumentByID(r.Context(), documentID)
	if errors.Is(err, storage.ErrDocumentNotFound) {
		writeError(w, http.StatusNotFound, err.Error())
		return
	}
	if err != nil {
		h.logger.Error("get document for download failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to load document")
		return
	}

	disposition := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("disposition")))
	inline := disposition != "attachment"

	signedURL, err := h.r2.PresignGet(doc.R2ObjectKey, doc.OriginalFileName, inline, storage.PresignedURLTTL)
	if err != nil {
		h.logger.Error("presign R2 GET failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to generate document access link")
		return
	}

	h.recordDocAudit(r, session.User.ID, "DOCUMENT_ACCESSED", doc.ID, map[string]any{
		"documentType": doc.DocumentType,
		"inline":       inline,
	})

	writeJSON(w, http.StatusOK, map[string]any{
		"url":              signedURL,
		"expiresInSeconds": int(storage.PresignedURLTTL.Seconds()),
		"document":         doc,
	})
}

func (h *DocumentHandler) handleDeleteDocument(w http.ResponseWriter, r *http.Request) {
	if h.r2 == nil {
		writeError(w, http.StatusServiceUnavailable, "document storage is not configured on this server")
		return
	}
	session, _ := SessionFromContext(r.Context())

	documentID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(documentID) {
		writeError(w, http.StatusBadRequest, "invalid document ID")
		return
	}

	objectKey, err := h.store.DeleteDocument(r.Context(), documentID)
	if errors.Is(err, storage.ErrDocumentNotFound) {
		writeError(w, http.StatusNotFound, err.Error())
		return
	}
	if err != nil {
		h.logger.Error("delete document row failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to delete document")
		return
	}

	// Clean 1-to-1 object deletion — zero shared-blob ref-counting race conditions.
	if delErr := h.r2.DeleteObject(r.Context(), objectKey); delErr != nil {
		h.logger.Warn("failed to delete R2 document object", "r2ObjectKey", objectKey, "error", delErr)
	}

	h.recordDocAudit(r, session.User.ID, "DOCUMENT_DELETED", documentID, nil)
	w.WriteHeader(http.StatusNoContent)
}

type validatedDocMetadata struct {
	clientID            *string
	vehicleID           *string
	policyID            *string
	documentType        string
	originalFileName    string
	mimeType            string
	compressedSizeBytes int64
	sha256Hash          string
	aadhaarLastFour     *string
}

func validateDocumentMetadata(
	rawClientID *string,
	rawVehicleID *string,
	rawPolicyID *string,
	rawDocType string,
	rawFileName string,
	rawMimeType string,
	sizeBytes int64,
	rawSHA256 string,
	rawAadhaarLastFour *string,
	aadhaarMaskedConfirmed bool,
) (validatedDocMetadata, error) {
	clientID, err := normalizeOptionalUUID("clientId", rawClientID)
	if err != nil {
		return validatedDocMetadata{}, err
	}
	vehicleID, err := normalizeOptionalUUID("vehicleId", rawVehicleID)
	if err != nil {
		return validatedDocMetadata{}, err
	}
	policyID, err := normalizeOptionalUUID("policyId", rawPolicyID)
	if err != nil {
		return validatedDocMetadata{}, err
	}
	if clientID == nil && vehicleID == nil && policyID == nil {
		return validatedDocMetadata{}, errors.New("at least one of clientId, vehicleId, or policyId is required")
	}

	docType := strings.ToUpper(strings.TrimSpace(rawDocType))
	if !storage.IsValidDocumentType(docType) {
		return validatedDocMetadata{}, errors.New("invalid documentType")
	}

	switch docType {
	case "RC_FRONT", "RC_BACK", "PREVIOUS_POLICY", "NEW_POLICY", "INSPECTION_PHOTO", "PERMIT", "FITNESS":
		if vehicleID == nil {
			return validatedDocMetadata{}, errors.New("select a vehicle: " + docType + " must be attached to a specific vehicle")
		}
	case "PAN", "MASKED_AADHAAR", "DRIVING_LICENSE":
		if clientID == nil {
			return validatedDocMetadata{}, errors.New("clientId is required for client KYC documents")
		}
		// Client-level KYC documents never belong to a specific vehicle or policy.
		vehicleID = nil
		policyID = nil
	}

	fileName, err := validateBoundedString("originalFileName", rawFileName, 1, storage.MaxFileNameLength)
	if err != nil {
		return validatedDocMetadata{}, err
	}

	mimeType := strings.ToLower(strings.TrimSpace(rawMimeType))
	maxSize, allowed := storage.MaxSizeForMime(mimeType)
	if !allowed {
		return validatedDocMetadata{}, errors.New("mimeType must be image/webp, image/jpeg, image/png, or application/pdf")
	}
	if sizeBytes <= 0 || sizeBytes > maxSize {
		return validatedDocMetadata{}, errors.New("file exceeds maximum allowed compressed size")
	}

	sha256Hash := strings.ToLower(strings.TrimSpace(rawSHA256))
	if !storage.IsValidSHA256Hex(sha256Hash) {
		return validatedDocMetadata{}, errors.New("sha256Hash must be a valid 64-character lowercase hex string")
	}

	var aadhaarLastFour *string
	if rawAadhaarLastFour != nil && strings.TrimSpace(*rawAadhaarLastFour) != "" {
		digits := strings.TrimSpace(*rawAadhaarLastFour)
		if !storage.IsValidAadhaarLastFour(digits) {
			return validatedDocMetadata{}, errors.New("aadhaarLastFourDigits must contain ONLY the last 4 digits (UIDAI masking rule)")
		}
		aadhaarLastFour = &digits
	}

	if docType == "MASKED_AADHAAR" && !aadhaarMaskedConfirmed {
		return validatedDocMetadata{}, errors.New("aadhaarMaskedConfirmed must be true: confirm first 8 digits are masked before uploading Aadhaar")
	}

	return validatedDocMetadata{
		clientID:            clientID,
		vehicleID:           vehicleID,
		policyID:            policyID,
		documentType:        docType,
		originalFileName:    fileName,
		mimeType:            mimeType,
		compressedSizeBytes: sizeBytes,
		sha256Hash:          sha256Hash,
		aadhaarLastFour:     aadhaarLastFour,
	}, nil
}

func normalizeOptionalUUID(fieldName string, raw *string) (*string, error) {
	if raw == nil || strings.TrimSpace(*raw) == "" {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*raw)
	if !uuidRegex.MatchString(trimmed) {
		return nil, errors.New("invalid " + fieldName)
	}
	return &trimmed, nil
}

func parseOptionalUUIDParam(fieldName string, raw string) (*string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, nil
	}
	if !uuidRegex.MatchString(trimmed) {
		return nil, errors.New("invalid " + fieldName)
	}
	return &trimmed, nil
}

func (h *DocumentHandler) recordDocAudit(r *http.Request, userID string, action string, docID string, metadata map[string]any) {
	if h.auditWriter == nil {
		return
	}
	if err := h.auditWriter.WriteAuditLog(r.Context(), &userID, action, "document", &docID, metadata, extractClientIP(r)); err != nil {
		h.logger.Warn("failed to write document audit log", "action", action, "error", err)
	}
}
