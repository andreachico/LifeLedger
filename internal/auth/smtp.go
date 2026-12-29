package auth

import (
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/mail"
	"net/smtp"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

type smtpMailer struct {
	host     string
	address  string
	username string
	password string
	from     string
	baseURL  *url.URL
	tlsMode  string
}

type tlsPlainAuth struct {
	username string
	password string
}

func (a tlsPlainAuth) Start(*smtp.ServerInfo) (string, []byte, error) {
	return "PLAIN", []byte("\x00" + a.username + "\x00" + a.password), nil
}

func (tlsPlainAuth) Next(_ []byte, more bool) ([]byte, error) {
	if more {
		return nil, errors.New("unexpected SMTP authentication challenge")
	}
	return nil, nil
}

// NewSMTPMailerFromEnv creates an SMTP mailer when SMTP_HOST is configured.
// It returns nil when email delivery is not configured, so local development
// can still start while password reset requests fail explicitly.
func NewSMTPMailerFromEnv() (PasswordResetMailer, error) {
	host := strings.TrimSpace(os.Getenv("SMTP_HOST"))
	if host == "" {
		for _, key := range []string{"SMTP_PORT", "SMTP_USERNAME", "SMTP_PASSWORD", "SMTP_FROM", "SMTP_TLS_MODE"} {
			if strings.TrimSpace(os.Getenv(key)) != "" {
				return nil, fmt.Errorf("%s requires SMTP_HOST", key)
			}
		}
		return nil, nil
	}

	port := strings.TrimSpace(os.Getenv("SMTP_PORT"))
	if port == "" {
		port = "587"
	}
	portNumber, err := strconv.Atoi(port)
	if err != nil || portNumber < 1 || portNumber > 65535 {
		return nil, errors.New("SMTP_PORT must be between 1 and 65535")
	}
	username := os.Getenv("SMTP_USERNAME")
	password := os.Getenv("SMTP_PASSWORD")
	if (username == "") != (password == "") {
		return nil, errors.New("SMTP_USERNAME and SMTP_PASSWORD must be configured together")
	}
	from := strings.TrimSpace(os.Getenv("SMTP_FROM"))
	if !validEmail(from) {
		return nil, errors.New("SMTP_FROM must be a valid email address")
	}

	baseURLValue := strings.TrimSpace(os.Getenv("APP_BASE_URL"))
	if baseURLValue == "" {
		baseURLValue = "http://localhost:3000"
	}
	baseURL, err := url.Parse(baseURLValue)
	if err != nil || baseURL.Host == "" || (baseURL.Scheme != "https" && baseURL.Scheme != "http") {
		return nil, errors.New("APP_BASE_URL must be an absolute HTTP or HTTPS URL")
	}
	if baseURL.Scheme != "https" && !isLoopbackHost(baseURL.Hostname()) {
		return nil, errors.New("APP_BASE_URL must use HTTPS except on localhost")
	}
	if baseURL.User != nil || baseURL.RawQuery != "" || baseURL.Fragment != "" {
		return nil, errors.New("APP_BASE_URL must not include credentials, a query, or a fragment")
	}
	baseURL.Path = strings.TrimRight(baseURL.Path, "/")

	tlsMode := strings.ToLower(strings.TrimSpace(os.Getenv("SMTP_TLS_MODE")))
	if tlsMode == "" {
		tlsMode = "starttls"
	}
	if tlsMode != "starttls" && tlsMode != "implicit" {
		return nil, errors.New("SMTP_TLS_MODE must be starttls or implicit")
	}

	return &smtpMailer{
		host:     host,
		address:  net.JoinHostPort(host, port),
		username: username,
		password: password,
		from:     from,
		baseURL:  baseURL,
		tlsMode:  tlsMode,
	}, nil
}

func isLoopbackHost(host string) bool {
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func (m *smtpMailer) SendPasswordReset(to, token string) error {
	if !validEmail(to) {
		return errors.New("recipient email address is invalid")
	}
	link := *m.baseURL
	link.Path += "/reset-password"
	query := link.Query()
	query.Set("token", token)
	link.RawQuery = query.Encode()

	dialer := &net.Dialer{Timeout: 10 * time.Second}
	var conn net.Conn
	var err error
	if m.tlsMode == "implicit" {
		conn, err = tls.DialWithDialer(dialer, "tcp", m.address, &tls.Config{
			MinVersion: tls.VersionTLS12,
			ServerName: m.host,
		})
	} else {
		conn, err = dialer.Dial("tcp", m.address)
	}
	if err != nil {
		return fmt.Errorf("connecting to SMTP server: %w", err)
	}
	defer conn.Close()
	if err := conn.SetDeadline(time.Now().Add(20 * time.Second)); err != nil {
		return fmt.Errorf("setting SMTP deadline: %w", err)
	}

	client, err := smtp.NewClient(conn, m.host)
	if err != nil {
		return fmt.Errorf("starting SMTP session: %w", err)
	}
	defer client.Close()

	if m.tlsMode == "starttls" {
		if ok, _ := client.Extension("STARTTLS"); !ok {
			return errors.New("SMTP server does not offer STARTTLS")
		}
		if err := client.StartTLS(&tls.Config{MinVersion: tls.VersionTLS12, ServerName: m.host}); err != nil {
			return fmt.Errorf("starting SMTP TLS: %w", err)
		}
	}
	if m.username != "" {
		if err := client.Auth(tlsPlainAuth{username: m.username, password: m.password}); err != nil {
			return fmt.Errorf("authenticating with SMTP server: %w", err)
		}
	}
	if err := client.Mail(m.from); err != nil {
		return fmt.Errorf("setting SMTP sender: %w", err)
	}
	if err := client.Rcpt(to); err != nil {
		return fmt.Errorf("setting SMTP recipient: %w", err)
	}
	writer, err := client.Data()
	if err != nil {
		return fmt.Errorf("opening SMTP message: %w", err)
	}
	fromHeader := (&mail.Address{Address: m.from}).String()
	toHeader := (&mail.Address{Address: to}).String()
	_, writeErr := fmt.Fprintf(writer,
		"From: %s\r\nTo: %s\r\nSubject: Reset your LifeLedger password\r\n"+
			"MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n"+
			"Use this link to reset your LifeLedger password. It expires in 30 minutes and can only be used once:\r\n\r\n%s\r\n\r\n"+
			"If you did not request this, you can ignore this email.\r\n",
		fromHeader, toHeader, link.String(),
	)
	closeErr := writer.Close()
	if writeErr != nil {
		return fmt.Errorf("writing SMTP message: %w", writeErr)
	}
	if closeErr != nil {
		return fmt.Errorf("sending SMTP message: %w", closeErr)
	}
	if err := client.Quit(); err != nil && !errors.Is(err, io.EOF) {
		log.Printf("could not gracefully close SMTP session after accepted message: %v", err)
	}
	return nil
}
