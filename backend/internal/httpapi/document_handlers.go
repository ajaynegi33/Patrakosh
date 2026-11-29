package httpapi

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"patrakosh/backend/internal/storage"
)

// DocumentHandler serves private Cloudflare R2 document upload, dedup, presigned download, and deletion routes.
type DocumentHandler struct {
	store       *storage.DocumentStore
	r2          storage.ObjectStorage
	sessions    SessionLookup
	auditWriter AuditWriter
	logger      *slog.Logger
}

func NewDocumentHandler(
	store *storage.DocumentStore,
	r2 storage.ObjectStorage,
	sessions SessionLookup,
	auditWriter AuditWriter,
	logger *slog.Logger,
) *DocumentHandler {
	return &DocumentHandler{
		store:       store,
		r2:          r2,
		sessions:    sessions,
		auditWriter: auditWriter,
		logger:      logger,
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
	if h.r2 == nil {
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

	// 1. Check if this exact compressed file is already linked to the same owner + slot.
	existingDoc, alreadyLinked, err := h.store.FindByOwnerAndHash(
		r.Context(),
		validated.clientID,
		validated.vehicleID,
		validated.policyID,
		validated.documentType,
		validated.sha256Hash,
	)
	if err != nil {
		h.logger.Error("check owner dedup failed", "error", err)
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

	// 2. Content-addressed dedup: if R2 already holds this exact compressed blob, link it with 0 bytes uploaded.
	existingKey, existingSize, blobExists, err := h.store.FindExistingBlobByHash(r.Context(), validated.sha256Hash)
	if err != nil {
		h.logger.Error("check global blob dedup failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to check storage deduplication")
		return
	}
	if blobExists {
		doc, insertErr := h.store.InsertDocument(r.Context(), storage.InsertDocumentInput{
			ClientID:              validated.clientID,
			VehicleID:             validated.vehicleID,
			PolicyID:              validated.policyID,
			DocumentType:          validated.documentType,
			R2ObjectKey:           existingKey,
			OriginalFileName:      validated.originalFileName,
			MimeType:              validated.mimeType,
			CompressedSizeBytes:   existingSize,
			SHA256Hash:            validated.sha256Hash,
			AadhaarLastFourDigits: validated.aadhaarLastFour,
			UploadedByUserID:      session.User.ID,
		})
		if errors.Is(insertErr, storage.ErrOwnerNotFound) {
			writeError(w, http.StatusNotFound, insertErr.Error())
			return
		}
		if insertErr != nil {
			h.logger.Error("insert deduplicated document failed", "error", insertErr)
			writeError(w, http.StatusInternalServerError, "failed to link deduplicated document")
			return
		}
		h.recordDocAudit(r, session.User.ID, "DOCUMENT_UPLOADED", doc.ID, map[string]any{
			"documentType": doc.DocumentType,
			"deduplicated": true,
		})
		writeJSON(w, http.StatusCreated, map[string]any{
			"status":   "deduplicated",
			"document": doc,
		})
		return
	}

	// 3. Issue a 5-minute presigned R2 PUT URL for direct browser upload.
	objectKey, err := storage.BuildContentAddressedKey(validated.sha256Hash, validated.mimeType)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	uploadURL, err := h.r2.PresignPut(objectKey, validated.mimeType, storage.PresignedURLTTL)
	if err != nil {
		h.logger.Error("presign R2 PUT failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to prepare upload URL")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"status":           "upload_required",
		"r2ObjectKey":      objectKey,
		"uploadUrl":        uploadURL,
		"expiresInSeconds": int(storage.PresignedURLTTL.Seconds()),
		"requiredHeaders": map[string]string{
			"Content-Type": validated.mimeType,
		},
	})
}

type confirmUploadRequest struct {
	ClientID               *string `json:"clientId"`
	VehicleID              *string `json:"vehicleId"`
	PolicyID               *string `json:"policyId"`
	DocumentType           string  `json:"documentType"`
	R2ObjectKey            string  `json:"r2ObjectKey"`
	OriginalFileName       string  `json:"originalFileName"`
	MimeType               string  `json:"mimeType"`
	CompressedSizeBytes    int64   `json:"compressedSizeBytes"`
	SHA256Hash             string  `json:"sha256Hash"`
	AadhaarLastFourDigits  *string `json:"aadhaarLastFourDigits"`
	AadhaarMaskedConfirmed bool    `json:"aadhaarMaskedConfirmed"`
}

func (h *DocumentHandler) handleConfirmUpload(w http.ResponseWriter, r *http.Request) {
	if h.r2 == nil {
		writeError(w, http.StatusServiceUnavailable, "document storage is not configured on this server")
		return
	}
	session, _ := SessionFromContext(r.Context())

	var payload confirmUploadRequest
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

	expectedKey, err := storage.BuildContentAddressedKey(validated.sha256Hash, validated.mimeType)
	if err != nil || strings.TrimSpace(payload.R2ObjectKey) != expectedKey {
		writeError(w, http.StatusBadRequest, "r2ObjectKey does not match content hash and MIME type")
		return
	}

	// Verify the blob truly exists in R2 and check its actual size at the trust boundary.
	actualSizeBytes, exists, err := h.r2.HeadObject(r.Context(), expectedKey)
	if err != nil {
		h.logger.Error("R2 HEAD verify failed", "error", err)
		writeError(w, http.StatusBadGateway, "failed to verify uploaded file in storage")
		return
	}
	if !exists {
		writeError(w, http.StatusBadRequest, "uploaded file was not found in storage; retry upload")
		return
	}
	if actualSizeBytes <= 0 || actualSizeBytes > validated.maxAllowedSize {
		_ = h.r2.DeleteObject(r.Context(), expectedKey)
		writeError(w, http.StatusBadRequest, "uploaded file exceeds the allowed size limit")
		return
	}

	doc, err := h.store.InsertDocument(r.Context(), storage.InsertDocumentInput{
		ClientID:              validated.clientID,
		VehicleID:             validated.vehicleID,
		PolicyID:              validated.policyID,
		DocumentType:          validated.documentType,
		R2ObjectKey:           expectedKey,
		OriginalFileName:      validated.originalFileName,
		MimeType:              validated.mimeType,
		CompressedSizeBytes:   actualSizeBytes,
		SHA256Hash:            validated.sha256Hash,
		AadhaarLastFourDigits: validated.aadhaarLastFour,
		UploadedByUserID:      session.User.ID,
	})
	if errors.Is(err, storage.ErrOwnerNotFound) {
		writeError(w, http.StatusNotFound, err.Error())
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

	objectKey, remainingRefs, err := h.store.DeleteDocumentAndCheckRefCount(r.Context(), documentID)
	if errors.Is(err, storage.ErrDocumentNotFound) {
		writeError(w, http.StatusNotFound, err.Error())
		return
	}
	if err != nil {
		h.logger.Error("delete document row failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to delete document")
		return
	}

	if remainingRefs == 0 {
		if delErr := h.r2.DeleteObject(r.Context(), objectKey); delErr != nil {
			h.logger.Warn("failed to delete unreferenced R2 blob", "r2ObjectKey", objectKey, "error", delErr)
		}
	}

	h.recordDocAudit(r, session.User.ID, "DOCUMENT_DELETED", documentID, map[string]any{
		"blobDeleted": remainingRefs == 0,
	})
	w.WriteHeader(http.StatusNoContent)
}

type validatedDocMetadata struct {
	clientID         *string
	vehicleID        *string
	policyID         *string
	documentType     string
	originalFileName string
	mimeType         string
	maxAllowedSize   int64
	sha256Hash       string
	aadhaarLastFour  *string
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
		clientID:         clientID,
		vehicleID:        vehicleID,
		policyID:         policyID,
		documentType:     docType,
		originalFileName: fileName,
		mimeType:         mimeType,
		maxAllowedSize:   maxSize,
		sha256Hash:       sha256Hash,
		aadhaarLastFour:  aadhaarLastFour,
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
