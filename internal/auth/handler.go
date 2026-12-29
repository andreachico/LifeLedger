package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"
)

// cookieName is the name of the HttpOnly session cookie.
const cookieName = "session"

// Handler exposes the auth routes and the RequireAuth middleware. It holds the
// user Store, the secret used to sign session tokens, and whether cookies must
// be marked Secure (true in production over HTTPS, false for local HTTP dev).
type Handler struct {
	store     Store
	secret    []byte
	secure    bool
	mailer    PasswordResetMailer
	resetMu   sync.Mutex
	resetSent map[int]time.Time
}

// PasswordResetMailer sends a link containing the one-time reset token.
type PasswordResetMailer interface {
	SendPasswordReset(to, token string) error
}

// NewHandler builds an auth Handler. secret signs session tokens; secure marks
// cookies HTTPS-only; mailer sends password reset links, or is nil to disable
// the reset-request endpoint.
func NewHandler(store Store, secret []byte, secure bool, mailer PasswordResetMailer) *Handler {
	return &Handler{
		store: store, secret: secret, secure: secure, mailer: mailer,
		resetSent: make(map[int]time.Time),
	}
}

// Register wires the public auth routes. Login, register and logout are open;
// "me" verifies the cookie itself and returns 401 when not logged in.
func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /auth/register", h.register)
	mux.HandleFunc("POST /auth/login", h.login)
	mux.HandleFunc("POST /auth/logout", h.logout)
	mux.HandleFunc("GET /auth/me", h.me)
	mux.HandleFunc("POST /auth/password/reset/request", h.requestPasswordReset)
	mux.HandleFunc("POST /auth/password/reset", h.resetPassword)
	mux.Handle("POST /auth/password/change", h.RequireAuth(http.HandlerFunc(h.changePassword)))
}

// credentials is the JSON body for register and login. First and last name are
// only used on register.
type credentials struct {
	Username  string `json:"username"`
	Email     string `json:"email"`
	Password  string `json:"password"`
	FirstName string `json:"firstName"`
	LastName  string `json:"lastName"`
}

func (h *Handler) register(w http.ResponseWriter, r *http.Request) {
	creds, ok := decodeCredentials(w, r)
	if !ok {
		return
	}
	creds.FirstName = strings.TrimSpace(creds.FirstName)
	creds.LastName = strings.TrimSpace(creds.LastName)
	creds.Email = strings.TrimSpace(creds.Email)

	if len(creds.Username) < 3 {
		writeError(w, http.StatusBadRequest, "username must be at least 3 characters")
		return
	}
	if !validEmail(creds.Email) {
		writeError(w, http.StatusBadRequest, "a valid email address is required")
		return
	}
	if creds.FirstName == "" || creds.LastName == "" {
		writeError(w, http.StatusBadRequest, "first and last name are required")
		return
	}
	if ok, reason := strongPassword(creds.Password); !ok {
		writeError(w, http.StatusBadRequest, reason)
		return
	}

	hash, err := hashPassword(creds.Password)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	user, err := h.store.Create(r.Context(), creds.Username, creds.Email, hash, creds.FirstName, creds.LastName)
	if errors.Is(err, ErrUserExists) {
		writeError(w, http.StatusConflict, "username already taken")
		return
	}
	if errors.Is(err, ErrEmailExists) {
		writeError(w, http.StatusConflict, "email already in use")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}

	h.setSessionCookie(w, user.ID, user.SessionVersion)
	writeJSON(w, http.StatusCreated, user)
}

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	creds, ok := decodeCredentials(w, r)
	if !ok {
		return
	}

	user, err := h.store.GetByUsername(r.Context(), creds.Username)
	// Return the same error whether the username or the password was wrong, so
	// an attacker can't tell which usernames exist.
	if err != nil || !checkPassword(user.PasswordHash, creds.Password) {
		writeError(w, http.StatusUnauthorized, "invalid username or password")
		return
	}

	h.setSessionCookie(w, user.ID, user.SessionVersion)
	writeJSON(w, http.StatusOK, user)
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	// Overwrite the cookie with an expired one to clear it in the browser.
	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    "",
		Path:     "/",
		HttpOnly: true,
		Secure:   h.secure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	})
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	user, ok, err := h.userFromCookie(r)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	if !ok {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	writeJSON(w, http.StatusOK, user)
}

// RequireAuth is middleware that rejects requests without a valid session and,
// on success, injects the user's ID into the request context for downstream
// handlers and stores.
func (h *Handler) RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, ok, err := h.userFromCookie(r)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "internal server error")
			return
		}
		if !ok {
			writeError(w, http.StatusUnauthorized, "not authenticated")
			return
		}
		next.ServeHTTP(w, r.WithContext(WithUserID(r.Context(), user.ID)))
	})
}

// userFromCookie verifies the session signature and checks that its version is
// still current, which revokes all old sessions after a password change.
func (h *Handler) userFromCookie(r *http.Request) (User, bool, error) {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return User{}, false, nil
	}
	id, version, ok := verifyToken(c.Value, h.secret)
	if !ok {
		return User{}, false, nil
	}
	user, err := h.store.GetByID(r.Context(), id)
	if errors.Is(err, ErrUserNotFound) {
		return User{}, false, nil
	}
	if err != nil {
		return User{}, false, err
	}
	if user.SessionVersion != version {
		return User{}, false, nil
	}
	return user, true, nil
}

// setSessionCookie signs a fresh token for userID and writes it as an HttpOnly
// cookie.
func (h *Handler) setSessionCookie(w http.ResponseWriter, userID, sessionVersion int) {
	expiry := time.Now().Add(sessionTTL)
	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    signToken(userID, sessionVersion, expiry, h.secret),
		Path:     "/",
		HttpOnly: true,
		Secure:   h.secure,
		SameSite: http.SameSiteLaxMode,
		Expires:  expiry,
	})
}

const resetTokenTTL = 30 * time.Minute

type resetRequest struct {
	Email string `json:"email"`
}

type resetSubmission struct {
	Token    string `json:"token"`
	Password string `json:"password"`
}

type passwordChange struct {
	CurrentPassword string `json:"currentPassword"`
	NewPassword     string `json:"newPassword"`
}

const resetRequestMessage = "If an account exists for that email, password reset instructions will be sent."

func (h *Handler) requestPasswordReset(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if h.mailer == nil {
		writeError(w, http.StatusServiceUnavailable, "password reset email is not configured")
		return
	}
	var body resetRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	email := strings.TrimSpace(body.Email)
	if validEmail(email) {
		user, err := h.store.GetByEmail(r.Context(), email)
		switch {
		case errors.Is(err, ErrUserNotFound):
			// Keep the response identical for known and unknown addresses.
		case err != nil:
			log.Printf("could not look up account for password reset: %v", err)
			writeError(w, http.StatusInternalServerError, "internal server error")
			return
		default:
			if !h.allowResetEmail(user.ID, time.Now()) {
				writeJSON(w, http.StatusAccepted, map[string]string{"message": resetRequestMessage})
				return
			}
			tokenBytes := make([]byte, 32)
			if _, err := rand.Read(tokenBytes); err != nil {
				h.clearResetEmail(user.ID)
				log.Printf("could not generate password reset token for user %d: %v", user.ID, err)
				writeError(w, http.StatusInternalServerError, "internal server error")
				return
			}
			token := hex.EncodeToString(tokenBytes)
			tokenHash := hashResetToken(token)
			if err := h.store.CreatePasswordResetToken(r.Context(), user.ID, tokenHash, time.Now().Add(resetTokenTTL)); err != nil {
				h.clearResetEmail(user.ID)
				log.Printf("could not store password reset token for user %d: %v", user.ID, err)
				writeError(w, http.StatusInternalServerError, "internal server error")
				return
			}
			mailer := h.mailer
			userID := user.ID
			recipient := user.Email
			go func() {
				if err := mailer.SendPasswordReset(recipient, token); err != nil {
					h.clearResetEmail(userID)
					ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
					defer cancel()
					if deleteErr := h.store.DeletePasswordResetToken(ctx, tokenHash); deleteErr != nil {
						log.Printf("could not delete undelivered password reset token for user %d: %v", userID, deleteErr)
					}
					log.Printf("could not send password reset email for user %d: %v", userID, err)
				}
			}()
		}
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"message": resetRequestMessage})
}

func (h *Handler) resetPassword(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var body resetSubmission
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	if len(body.Token) != 64 {
		writeError(w, http.StatusBadRequest, "reset link is invalid or expired")
		return
	}
	if _, err := hex.DecodeString(body.Token); err != nil {
		writeError(w, http.StatusBadRequest, "reset link is invalid or expired")
		return
	}
	if ok, reason := strongPassword(body.Password); !ok {
		writeError(w, http.StatusBadRequest, reason)
		return
	}
	tokenHash := hashResetToken(body.Token)
	tokenValid, err := h.store.PasswordResetTokenValid(r.Context(), tokenHash, time.Now())
	if err != nil {
		log.Printf("could not validate password reset token: %v", err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	if !tokenValid {
		writeError(w, http.StatusBadRequest, "reset link is invalid or expired")
		return
	}
	hash, err := hashPassword(body.Password)
	if err != nil {
		log.Printf("could not hash password from reset request: %v", err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	user, err := h.store.ConsumePasswordResetToken(r.Context(), tokenHash, hash, time.Now())
	if errors.Is(err, ErrResetTokenInvalid) {
		writeError(w, http.StatusBadRequest, "reset link is invalid or expired")
		return
	}
	if err != nil {
		log.Printf("could not complete password reset: %v", err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	h.setSessionCookie(w, user.ID, user.SessionVersion)
	writeJSON(w, http.StatusOK, map[string]string{"message": "password updated"})
}

func (h *Handler) changePassword(w http.ResponseWriter, r *http.Request) {
	var body passwordChange
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	if ok, reason := strongPassword(body.NewPassword); !ok {
		writeError(w, http.StatusBadRequest, reason)
		return
	}
	user, err := h.store.GetByID(r.Context(), UserID(r.Context()))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	if !checkPassword(user.PasswordHash, body.CurrentPassword) {
		writeError(w, http.StatusUnauthorized, "current password is incorrect")
		return
	}
	if body.CurrentPassword == body.NewPassword {
		writeError(w, http.StatusBadRequest, "new password must differ from current password")
		return
	}
	hash, err := hashPassword(body.NewPassword)
	if err != nil {
		log.Printf("could not hash new password: %v", err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	updated, err := h.store.UpdatePassword(r.Context(), user.ID, hash)
	if err != nil {
		log.Printf("could not change password for user %d: %v", user.ID, err)
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	h.setSessionCookie(w, updated.ID, updated.SessionVersion)
	writeJSON(w, http.StatusOK, map[string]string{"message": "password updated"})
}

func hashResetToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func (h *Handler) allowResetEmail(userID int, now time.Time) bool {
	h.resetMu.Lock()
	defer h.resetMu.Unlock()

	for id, sentAt := range h.resetSent {
		if now.Sub(sentAt) >= time.Minute {
			delete(h.resetSent, id)
		}
	}
	if sentAt, ok := h.resetSent[userID]; ok && now.Sub(sentAt) < time.Minute {
		return false
	}
	h.resetSent[userID] = now
	return true
}

func (h *Handler) clearResetEmail(userID int) {
	h.resetMu.Lock()
	delete(h.resetSent, userID)
	h.resetMu.Unlock()
}

// decodeCredentials reads and trims the JSON credentials body.
func decodeCredentials(w http.ResponseWriter, r *http.Request) (credentials, bool) {
	var creds credentials
	if err := json.NewDecoder(r.Body).Decode(&creds); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON body")
		return credentials{}, false
	}
	creds.Username = strings.TrimSpace(creds.Username)
	return creds, true
}

// writeJSON encodes a value as JSON with the given status code.
func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

// writeError returns a consistent {"error": "..."} JSON shape.
func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
