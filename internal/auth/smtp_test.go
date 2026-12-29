package auth

import (
	"bytes"
	"testing"
)

func clearSMTPEnv(t *testing.T) {
	t.Helper()
	for _, key := range []string{
		"SMTP_HOST", "SMTP_PORT", "SMTP_USERNAME", "SMTP_PASSWORD",
		"SMTP_FROM", "SMTP_TLS_MODE", "APP_BASE_URL",
	} {
		t.Setenv(key, "")
	}
}

func TestNewSMTPMailerFromEnvDisabledByDefault(t *testing.T) {
	clearSMTPEnv(t)
	mailer, err := NewSMTPMailerFromEnv()
	if err != nil {
		t.Fatal(err)
	}
	if mailer != nil {
		t.Fatal("expected SMTP email to be disabled without SMTP_HOST")
	}
}

func TestNewSMTPMailerFromEnvRequiresTLSAndValidPublicURL(t *testing.T) {
	clearSMTPEnv(t)
	t.Setenv("SMTP_HOST", "smtp.example.test")
	t.Setenv("SMTP_FROM", "ledger@example.test")
	t.Setenv("APP_BASE_URL", "http://app.example.test")
	if _, err := NewSMTPMailerFromEnv(); err == nil {
		t.Fatal("expected non-local HTTP reset URL to be rejected")
	}
}

func TestNewSMTPMailerFromEnvAllowsLocalhostForDevelopment(t *testing.T) {
	clearSMTPEnv(t)
	t.Setenv("SMTP_HOST", "127.0.0.1")
	t.Setenv("SMTP_FROM", "ledger@example.test")
	t.Setenv("SMTP_USERNAME", "user")
	t.Setenv("SMTP_PASSWORD", "password")
	t.Setenv("APP_BASE_URL", "http://localhost:3000")
	mailer, err := NewSMTPMailerFromEnv()
	if err != nil {
		t.Fatal(err)
	}
	if mailer == nil {
		t.Fatal("expected SMTP mailer")
	}
}

func TestTLSPlainAuthEncodesCredentials(t *testing.T) {
	auth := tlsPlainAuth{username: "user", password: "pass"}
	mechanism, payload, err := auth.Start(nil)
	if err != nil {
		t.Fatal(err)
	}
	if mechanism != "PLAIN" || !bytes.Equal(payload, []byte("\x00user\x00pass")) {
		t.Fatalf("Start = (%q, %q), want PLAIN credentials", mechanism, payload)
	}
}

func TestNewSMTPMailerFromEnvRejectsPartialConfiguration(t *testing.T) {
	clearSMTPEnv(t)
	t.Setenv("SMTP_USERNAME", "user")
	if _, err := NewSMTPMailerFromEnv(); err == nil {
		t.Fatal("expected partial SMTP configuration to be rejected")
	}
}
