package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

type testMailer struct {
	sent    chan sentPasswordReset
	sendErr error
}

type sentPasswordReset struct {
	token     string
	recipient string
}

func (m *testMailer) SendPasswordReset(to, token string) error {
	m.sent <- sentPasswordReset{token: token, recipient: to}
	return m.sendErr
}

func newTestAuthServer(mailer PasswordResetMailer) (*MemoryStore, *httptest.Server) {
	store := NewMemoryStore()
	mux := http.NewServeMux()
	NewHandler(store, []byte("test-secret"), false, mailer).Register(mux)
	return store, httptest.NewServer(mux)
}

func postJSON(t *testing.T, client *http.Client, url string, body any, cookie *http.Cookie) *http.Response {
	t.Helper()
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(encoded))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	if cookie != nil {
		req.AddCookie(cookie)
	}
	response, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	return response
}

func registerTestUser(t *testing.T, client *http.Client, baseURL string) *http.Cookie {
	t.Helper()
	response := postJSON(t, client, baseURL+"/auth/register", map[string]string{
		"username": "andrea", "email": "andrea@example.test", "password": "OldPass1!",
		"firstName": "Andrea", "lastName": "Chico",
	}, nil)
	defer response.Body.Close()
	if response.StatusCode != http.StatusCreated {
		t.Fatalf("register status = %d, want %d", response.StatusCode, http.StatusCreated)
	}
	for _, cookie := range response.Cookies() {
		if cookie.Name == cookieName {
			return cookie
		}
	}
	t.Fatal("register response did not set a session cookie")
	return nil
}

func TestPasswordResetTokenIsSingleUseAndRevokesSessions(t *testing.T) {
	mailer := &testMailer{sent: make(chan sentPasswordReset, 1)}
	store, server := newTestAuthServer(mailer)
	defer server.Close()
	client := server.Client()
	oldSession := registerTestUser(t, client, server.URL)

	response := postJSON(t, client, server.URL+"/auth/password/reset/request", map[string]string{"email": "andrea@example.test"}, nil)
	defer response.Body.Close()
	if response.StatusCode != http.StatusAccepted {
		t.Fatalf("reset request status = %d, want %d", response.StatusCode, http.StatusAccepted)
	}
	var sent sentPasswordReset
	select {
	case sent = <-mailer.sent:
	case <-time.After(time.Second):
		t.Fatal("reset email was not sent")
	}
	if sent.recipient != "andrea@example.test" || sent.token == "" {
		t.Fatalf("reset email not sent: recipient=%q token=%q", sent.recipient, sent.token)
	}
	store.mu.Lock()
	_, tokenStoredByHash := store.resetTokens[hashResetToken(sent.token)]
	store.mu.Unlock()
	if !tokenStoredByHash {
		t.Fatal("reset token was not stored by its hash")
	}

	response = postJSON(t, client, server.URL+"/auth/password/reset", map[string]string{
		"token": sent.token, "password": "NewPass2@",
	}, nil)
	response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("reset status = %d, want %d", response.StatusCode, http.StatusOK)
	}
	newSession := response.Cookies()[0]

	response = postJSON(t, client, server.URL+"/auth/password/reset", map[string]string{
		"token": sent.token, "password": "OtherPass3#",
	}, nil)
	response.Body.Close()
	if response.StatusCode != http.StatusBadRequest {
		t.Fatalf("reused token status = %d, want %d", response.StatusCode, http.StatusBadRequest)
	}

	req, _ := http.NewRequest(http.MethodGet, server.URL+"/auth/me", nil)
	req.AddCookie(oldSession)
	response, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusUnauthorized {
		t.Fatalf("old session status = %d, want %d", response.StatusCode, http.StatusUnauthorized)
	}

	response = postJSON(t, client, server.URL+"/auth/login", map[string]string{
		"username": "andrea", "password": "NewPass2@",
	}, nil)
	response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("login with reset password status = %d, want %d", response.StatusCode, http.StatusOK)
	}
	if newSession.Value == "" {
		t.Fatal("reset response did not set a replacement session cookie")
	}
}

func TestChangePasswordRequiresCurrentPasswordAndRevokesSessions(t *testing.T) {
	_, server := newTestAuthServer(nil)
	defer server.Close()
	client := server.Client()
	oldSession := registerTestUser(t, client, server.URL)

	response := postJSON(t, client, server.URL+"/auth/password/change", map[string]string{
		"currentPassword": "wrong", "newPassword": "NewPass2@",
	}, oldSession)
	response.Body.Close()
	if response.StatusCode != http.StatusUnauthorized {
		t.Fatalf("wrong current password status = %d, want %d", response.StatusCode, http.StatusUnauthorized)
	}

	response = postJSON(t, client, server.URL+"/auth/password/change", map[string]string{
		"currentPassword": "OldPass1!", "newPassword": "NewPass2@",
	}, oldSession)
	response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("change status = %d, want %d", response.StatusCode, http.StatusOK)
	}

	req, _ := http.NewRequest(http.MethodGet, server.URL+"/auth/me", nil)
	req.AddCookie(oldSession)
	response, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusUnauthorized {
		t.Fatalf("old session status = %d, want %d", response.StatusCode, http.StatusUnauthorized)
	}

	response = postJSON(t, client, server.URL+"/auth/login", map[string]string{
		"username": "andrea", "password": "NewPass2@",
	}, nil)
	response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("login with new password status = %d, want %d", response.StatusCode, http.StatusOK)
	}
}

func TestPasswordResetRequestDoesNotRevealUnknownEmail(t *testing.T) {
	mailer := &testMailer{sent: make(chan sentPasswordReset, 1)}
	_, server := newTestAuthServer(mailer)
	defer server.Close()
	client := server.Client()

	unknown := postJSON(t, client, server.URL+"/auth/password/reset/request", map[string]string{"email": "nobody@example.test"}, nil)
	defer unknown.Body.Close()
	registerTestUser(t, client, server.URL)
	known := postJSON(t, client, server.URL+"/auth/password/reset/request", map[string]string{"email": "andrea@example.test"}, nil)
	defer known.Body.Close()
	select {
	case <-mailer.sent:
	case <-time.After(time.Second):
		t.Fatal("reset email was not sent")
	}

	if unknown.StatusCode != known.StatusCode || unknown.StatusCode != http.StatusAccepted {
		t.Fatalf("reset request status differs for known and unknown emails: %d / %d", unknown.StatusCode, known.StatusCode)
	}
	var unknownBody, knownBody bytes.Buffer
	if _, err := unknownBody.ReadFrom(unknown.Body); err != nil {
		t.Fatal(err)
	}
	if _, err := knownBody.ReadFrom(known.Body); err != nil {
		t.Fatal(err)
	}
	if unknownBody.String() != knownBody.String() {
		t.Fatalf("reset request responses differ:\nknown:   %s\nunknown: %s", knownBody.String(), unknownBody.String())
	}
}

func TestConsumePasswordResetTokenRejectsExpiredToken(t *testing.T) {
	store := NewMemoryStore()
	user, err := store.Create(context.Background(), "andrea", "andrea@example.test", "old-hash", "Andrea", "Chico")
	if err != nil {
		t.Fatal(err)
	}
	if err := store.CreatePasswordResetToken(context.Background(), user.ID, "hashed-token", time.Now().Add(-time.Second)); err != nil {
		t.Fatal(err)
	}
	_, err = store.ConsumePasswordResetToken(context.Background(), "hashed-token", "new-hash", time.Now())
	if !errors.Is(err, ErrResetTokenInvalid) {
		t.Fatalf("ConsumePasswordResetToken error = %v, want ErrResetTokenInvalid", err)
	}
}

func TestVerifyTokenAcceptsCurrentAndLegacyVersions(t *testing.T) {
	secret := []byte("test-secret")
	expiry := time.Now().Add(time.Hour)

	for _, test := range []struct {
		name        string
		token       string
		wantVersion int
	}{
		{name: "current", token: signToken(7, 3, expiry, secret), wantVersion: 3},
		{name: "legacy", token: "7." + formatUnix(expiry) + "." + sign("7."+formatUnix(expiry), secret), wantVersion: 1},
	} {
		t.Run(test.name, func(t *testing.T) {
			id, version, ok := verifyToken(test.token, secret)
			if !ok || id != 7 || version != test.wantVersion {
				t.Fatalf("verifyToken = (%d, %d, %t), want (7, %d, true)", id, version, ok, test.wantVersion)
			}
		})
	}
}

func TestStrongPasswordRespectsBcryptByteLimit(t *testing.T) {
	if ok, _ := strongPassword(strings.Repeat("Aa1!", 18)); !ok {
		t.Fatal("72-byte strong password should be accepted")
	}
	if ok, reason := strongPassword(strings.Repeat("Aa1!", 19)); ok || reason == "" {
		t.Fatal("76-byte password should be rejected with a reason")
	}
}

func formatUnix(value time.Time) string {
	return strconv.FormatInt(value.Unix(), 10)
}
