package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"math"
	"net/http"
	"net/mail"
	"regexp"
	"strconv"
	"strings"
	"time"

	"patrakosh/backend/internal/auth"
)

var (
	indianMobileRegex = regexp.MustCompile(`^[6-9][0-9]{9}$`)
	uuidRegex         = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
)

// AuthHandler serves authentication, session management, and OWNER-only staff management routes.
type AuthHandler struct {
	store        *auth.Store
	hasher       *auth.PasswordHasher
	sessionTTL   time.Duration
	rateLimiter  *IPRateLimiter
	emailLimiter *IPRateLimiter
	logger       *slog.Logger
}

// NewAuthHandler constructs the AuthHandler with its required dependencies.
func NewAuthHandler(
	store *auth.Store,
	hasher *auth.PasswordHasher,
	sessionTTL time.Duration,
	rateLimiter *IPRateLimiter,
	logger *slog.Logger,
) *AuthHandler {
	return &AuthHandler{
		store:        store,
		hasher:       hasher,
		sessionTTL:   sessionTTL,
		rateLimiter:  rateLimiter,
		emailLimiter: NewIPRateLimiter(10, 15*time.Minute),
		logger:       logger,
	}
}

// RegisterRoutes mounts all /api/v1/auth/* and /api/v1/users* endpoints onto mux.
func (h *AuthHandler) RegisterRoutes(mux *http.ServeMux) {
	requireAuth := RequireAuth(h.store)

	// Public auth routes
	mux.Handle("GET /api/v1/auth/setup-status", http.HandlerFunc(h.handleSetupStatus))
	mux.Handle("POST /api/v1/auth/setup-owner", h.rateLimiter.Middleware(http.HandlerFunc(h.handleSetupOwner)))
	mux.Handle("POST /api/v1/auth/login", h.rateLimiter.Middleware(http.HandlerFunc(h.handleLogin)))

	// Authenticated session & self-service routes
	mux.Handle("GET /api/v1/auth/me", requireAuth(http.HandlerFunc(h.handleMe)))
	mux.Handle("POST /api/v1/auth/logout", requireAuth(http.HandlerFunc(h.handleLogout)))
	mux.Handle("POST /api/v1/auth/logout-all", requireAuth(http.HandlerFunc(h.handleLogoutAll)))
	mux.Handle("POST /api/v1/auth/change-password", requireAuth(http.HandlerFunc(h.handleChangePassword)))

	// Owner-only staff management routes
	mux.Handle("GET /api/v1/users", requireAuth(RequireOwner(http.HandlerFunc(h.handleListUsers))))
	mux.Handle("POST /api/v1/users", requireAuth(RequireOwner(http.HandlerFunc(h.handleCreateUser))))
	mux.Handle("PATCH /api/v1/users/{id}/status", requireAuth(RequireOwner(http.HandlerFunc(h.handleUpdateUserStatus))))
}

func (h *AuthHandler) handleSetupStatus(w http.ResponseWriter, r *http.Request) {
	ownerInitialized, err := h.store.HasAnyUsers(r.Context())
	if err != nil {
		h.logger.Error("setup-status check failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to check setup status")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{
		"ownerInitialized": ownerInitialized,
	})
}

type setupOwnerRequest struct {
	FullName     string  `json:"fullName"`
	Email        string  `json:"email"`
	MobileNumber *string `json:"mobileNumber"`
	Password     string  `json:"password"`
}

func (h *AuthHandler) handleSetupOwner(w http.ResponseWriter, r *http.Request) {
	var payload setupOwnerRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	normalizedFullName, normalizedEmail, normalizedMobile, err := validateUserIdentity(
		payload.FullName,
		payload.Email,
		payload.MobileNumber,
	)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	if err := auth.ValidatePasswordStrength(payload.Password); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	passwordHash, err := h.hasher.Hash(r.Context(), payload.Password)
	if err != nil {
		h.logger.Error("failed to hash initial owner password", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to process password")
		return
	}

	owner, err := h.store.CreateInitialOwner(r.Context(), auth.CreateUserInput{
		FullName:     normalizedFullName,
		Email:        normalizedEmail,
		MobileNumber: normalizedMobile,
		PasswordHash: passwordHash,
		Role:         auth.RoleOwner,
	})
	if errors.Is(err, auth.ErrOwnerAlreadyInitialized) {
		writeError(w, http.StatusForbidden, "owner account is already initialized")
		return
	}
	if err != nil {
		h.logger.Error("failed to create initial owner", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to create owner account")
		return
	}

	rawToken, expiresAt, err := h.issueSession(r.Context(), owner.ID, r)
	if err != nil {
		h.logger.Error("failed to issue initial owner session", "error", err)
		writeError(w, http.StatusInternalServerError, "owner created but failed to start session")
		return
	}

	h.recordAudit(r.Context(), &owner.ID, "OWNER_INITIALIZED", "user", &owner.ID, nil, extractClientIP(r))

	writeJSON(w, http.StatusCreated, map[string]any{
		"accessToken": rawToken,
		"expiresAt":   expiresAt,
		"user":        owner,
	})
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (h *AuthHandler) handleLogin(w http.ResponseWriter, r *http.Request) {
	var payload loginRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	normalizedEmail := strings.ToLower(strings.TrimSpace(payload.Email))
	if normalizedEmail == "" || payload.Password == "" {
		writeError(w, http.StatusBadRequest, "email and password are required")
		return
	}

	if allowed, retryAfter := h.emailLimiter.Allow(normalizedEmail); !allowed {
		retrySeconds := int(math.Ceil(retryAfter.Seconds()))
		if retrySeconds < 1 {
			retrySeconds = 1
		}
		w.Header().Set("Retry-After", strconv.Itoa(retrySeconds))
		writeError(w, http.StatusTooManyRequests, "too many login attempts for this account; please try again later")
		return
	}

	clientIP := extractClientIP(r)
	user, err := h.store.FindUserByEmail(r.Context(), normalizedEmail)
	if errors.Is(err, auth.ErrUserNotFound) {
		// Spend identical Argon2id work to prevent email-enumeration timing leaks.
		h.hasher.VerifyDummy(r.Context(), payload.Password)
		h.recordAudit(r.Context(), nil, "LOGIN_FAILED", "user", nil, map[string]any{"email": normalizedEmail}, clientIP)
		writeError(w, http.StatusUnauthorized, "invalid email or password")
		return
	}
	if err != nil {
		h.logger.Error("login user lookup failed", "error", err)
		writeError(w, http.StatusInternalServerError, "authentication service error")
		return
	}

	passwordMatches, err := h.hasher.Verify(r.Context(), user.PasswordHash, payload.Password)
	if err != nil {
		h.logger.Error("argon2 verify error", "error", err)
		writeError(w, http.StatusInternalServerError, "authentication service error")
		return
	}
	if !passwordMatches || !user.IsActive {
		h.recordAudit(r.Context(), &user.ID, "LOGIN_FAILED", "user", &user.ID, map[string]any{"isActive": user.IsActive}, clientIP)
		writeError(w, http.StatusUnauthorized, "invalid email or password")
		return
	}

	rawToken, expiresAt, err := h.issueSession(r.Context(), user.ID, r)
	if err != nil {
		h.logger.Error("failed to create login session", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to create session")
		return
	}

	h.recordAudit(r.Context(), &user.ID, "LOGIN_SUCCESS", "user", &user.ID, nil, clientIP)

	writeJSON(w, http.StatusOK, map[string]any{
		"accessToken": rawToken,
		"expiresAt":   expiresAt,
		"user":        user,
	})
}

func (h *AuthHandler) handleMe(w http.ResponseWriter, r *http.Request) {
	session, ok := SessionFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"user":      session.User,
		"expiresAt": session.ExpiresAt,
	})
}

func (h *AuthHandler) handleLogout(w http.ResponseWriter, r *http.Request) {
	session, ok := SessionFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "authentication required")
		return
	}

	if err := h.store.RevokeSession(r.Context(), session.SessionID); err != nil {
		h.logger.Error("logout session revoke failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to log out")
		return
	}

	h.recordAudit(r.Context(), &session.User.ID, "LOGOUT", "session", &session.SessionID, nil, extractClientIP(r))
	w.WriteHeader(http.StatusNoContent)
}

func (h *AuthHandler) handleLogoutAll(w http.ResponseWriter, r *http.Request) {
	session, ok := SessionFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "authentication required")
		return
	}

	if err := h.store.RevokeAllUserSessions(r.Context(), session.User.ID); err != nil {
		h.logger.Error("logout-all failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to revoke sessions")
		return
	}

	h.recordAudit(r.Context(), &session.User.ID, "LOGOUT_ALL", "user", &session.User.ID, nil, extractClientIP(r))
	w.WriteHeader(http.StatusNoContent)
}

type changePasswordRequest struct {
	CurrentPassword string `json:"currentPassword"`
	NewPassword     string `json:"newPassword"`
}

func (h *AuthHandler) handleChangePassword(w http.ResponseWriter, r *http.Request) {
	session, ok := SessionFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "authentication required")
		return
	}

	var payload changePasswordRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	if err := auth.ValidatePasswordStrength(payload.NewPassword); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	matches, err := h.hasher.Verify(r.Context(), session.User.PasswordHash, payload.CurrentPassword)
	if err != nil {
		h.logger.Error("verify current password failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to verify current password")
		return
	}
	if !matches {
		writeError(w, http.StatusUnauthorized, "current password is incorrect")
		return
	}

	newPasswordHash, err := h.hasher.Hash(r.Context(), payload.NewPassword)
	if err != nil {
		h.logger.Error("hash new password failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to hash new password")
		return
	}

	if err := h.store.UpdatePasswordAndRevokeOtherSessions(
		r.Context(),
		session.User.ID,
		newPasswordHash,
		session.SessionID,
	); err != nil {
		h.logger.Error("update password failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to update password")
		return
	}

	h.recordAudit(r.Context(), &session.User.ID, "PASSWORD_CHANGED", "user", &session.User.ID, nil, extractClientIP(r))
	writeJSON(w, http.StatusOK, map[string]string{"status": "password updated"})
}

func (h *AuthHandler) handleListUsers(w http.ResponseWriter, r *http.Request) {
	users, err := h.store.ListUsers(r.Context())
	if err != nil {
		h.logger.Error("list users failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to load users")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"users": users})
}

type createUserRequest struct {
	FullName     string  `json:"fullName"`
	Email        string  `json:"email"`
	MobileNumber *string `json:"mobileNumber"`
	Password     string  `json:"password"`
	Role         string  `json:"role"`
}

func (h *AuthHandler) handleCreateUser(w http.ResponseWriter, r *http.Request) {
	actorSession, _ := SessionFromContext(r.Context())

	var payload createUserRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	normalizedFullName, normalizedEmail, normalizedMobile, err := validateUserIdentity(
		payload.FullName,
		payload.Email,
		payload.MobileNumber,
	)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	role := strings.ToUpper(strings.TrimSpace(payload.Role))
	if role == "" {
		role = auth.RoleStaff
	}
	if role != auth.RoleStaff && role != auth.RoleOwner {
		writeError(w, http.StatusBadRequest, "role must be OWNER or STAFF")
		return
	}

	if err := auth.ValidatePasswordStrength(payload.Password); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	passwordHash, err := h.hasher.Hash(r.Context(), payload.Password)
	if err != nil {
		h.logger.Error("hash staff password failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to process password")
		return
	}

	createdUser, err := h.store.CreateUser(r.Context(), auth.CreateUserInput{
		FullName:     normalizedFullName,
		Email:        normalizedEmail,
		MobileNumber: normalizedMobile,
		PasswordHash: passwordHash,
		Role:         role,
	})
	if errors.Is(err, auth.ErrEmailAlreadyExists) {
		writeError(w, http.StatusConflict, "a user with this email already exists")
		return
	}
	if err != nil {
		h.logger.Error("create user failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to create user")
		return
	}

	h.recordAudit(
		r.Context(),
		&actorSession.User.ID,
		"USER_CREATED",
		"user",
		&createdUser.ID,
		map[string]any{"role": createdUser.Role},
		extractClientIP(r),
	)

	writeJSON(w, http.StatusCreated, map[string]any{"user": createdUser})
}

type updateUserStatusRequest struct {
	IsActive *bool `json:"isActive"`
}

func (h *AuthHandler) handleUpdateUserStatus(w http.ResponseWriter, r *http.Request) {
	actorSession, _ := SessionFromContext(r.Context())

	targetUserID := strings.TrimSpace(r.PathValue("id"))
	if !uuidRegex.MatchString(targetUserID) {
		writeError(w, http.StatusBadRequest, "invalid user ID")
		return
	}

	var payload updateUserStatusRequest
	if err := decodeJSONStrict(w, r, &payload); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if payload.IsActive == nil {
		writeError(w, http.StatusBadRequest, "isActive boolean is required")
		return
	}

	if targetUserID == actorSession.User.ID && !*payload.IsActive {
		writeError(w, http.StatusBadRequest, "you cannot deactivate your own owner account")
		return
	}

	updatedUser, err := h.store.SetUserActiveStatus(r.Context(), targetUserID, *payload.IsActive)
	if errors.Is(err, auth.ErrUserNotFound) {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}
	if err != nil {
		h.logger.Error("update user active status failed", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to update user status")
		return
	}

	actionName := "USER_ACTIVATED"
	if !updatedUser.IsActive {
		actionName = "USER_DEACTIVATED"
	}
	h.recordAudit(r.Context(), &actorSession.User.ID, actionName, "user", &updatedUser.ID, nil, extractClientIP(r))

	writeJSON(w, http.StatusOK, map[string]any{"user": updatedUser})
}

func (h *AuthHandler) issueSession(ctx context.Context, userID string, r *http.Request) (string, time.Time, error) {
	rawToken, tokenSHA256, err := auth.GenerateSessionToken()
	if err != nil {
		return "", time.Time{}, err
	}

	expiresAt := time.Now().UTC().Add(h.sessionTTL)
	userAgent := strings.TrimSpace(r.UserAgent())
	if len(userAgent) > 256 {
		userAgent = userAgent[:256]
	}

	if _, err := h.store.CreateSession(ctx, userID, tokenSHA256, userAgent, extractClientIP(r), expiresAt); err != nil {
		return "", time.Time{}, err
	}
	return rawToken, expiresAt, nil
}

func (h *AuthHandler) recordAudit(
	ctx context.Context,
	actorUserID *string,
	action string,
	entityType string,
	entityID *string,
	metadata map[string]any,
	ipAddress string,
) {
	if err := h.store.WriteAuditLog(ctx, actorUserID, action, entityType, entityID, metadata, ipAddress); err != nil {
		h.logger.Warn("failed to write audit log", "action", action, "error", err)
	}
}

func validateUserIdentity(
	rawFullName string,
	rawEmail string,
	rawMobile *string,
) (fullName string, email string, mobile *string, err error) {
	fullName = strings.TrimSpace(rawFullName)
	if len(fullName) < 2 || len(fullName) > 120 {
		return "", "", nil, errors.New("fullName must be between 2 and 120 characters")
	}

	emailCandidate := strings.ToLower(strings.TrimSpace(rawEmail))
	parsedAddr, parseErr := mail.ParseAddress(emailCandidate)
	if parseErr != nil || parsedAddr.Address != emailCandidate || !strings.Contains(emailCandidate, ".") {
		return "", "", nil, errors.New("valid email address is required")
	}
	email = emailCandidate

	if rawMobile != nil {
		trimmedMobile := strings.TrimSpace(*rawMobile)
		if trimmedMobile != "" {
			if !indianMobileRegex.MatchString(trimmedMobile) {
				return "", "", nil, errors.New("mobileNumber must be a valid 10-digit Indian mobile number")
			}
			mobile = &trimmedMobile
		}
	}

	return fullName, email, mobile, nil
}
