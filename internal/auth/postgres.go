package auth

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// PostgresStore persists users in the "users" table. It implements the same
// Store interface as MemoryStore, so the handlers work with either.
type PostgresStore struct {
	pool *pgxpool.Pool
}

// NewPostgresStore opens a connection pool and verifies it with a Ping.
func NewPostgresStore(ctx context.Context, connString string) (*PostgresStore, error) {
	pool, err := pgxpool.New(ctx, connString)
	if err != nil {
		return nil, fmt.Errorf("connecting to postgres: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("pinging postgres: %w", err)
	}
	statements := []string{
		`ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1`,
		`CREATE TABLE IF NOT EXISTS password_reset_tokens (
			token_hash TEXT PRIMARY KEY,
			user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
			expires_at TIMESTAMPTZ NOT NULL,
			created_at TIMESTAMPTZ NOT NULL DEFAULT now()
		)`,
		`CREATE INDEX IF NOT EXISTS password_reset_tokens_user_id_idx ON password_reset_tokens (user_id)`,
	}
	for _, statement := range statements {
		if _, err := pool.Exec(ctx, statement); err != nil {
			pool.Close()
			return nil, fmt.Errorf("preparing auth schema: %w", err)
		}
	}
	return &PostgresStore{pool: pool}, nil
}

// Close releases every connection in the pool. Call it on shutdown.
func (s *PostgresStore) Close() { s.pool.Close() }

// Create inserts a new user. A unique index on lower(username) turns a duplicate
// into ErrUserExists rather than a generic database error.
func (s *PostgresStore) Create(ctx context.Context, username, email, passwordHash, firstName, lastName string) (User, error) {
	u := User{
		Username: username, Email: email, FirstName: firstName, LastName: lastName,
		PasswordHash: passwordHash, SessionVersion: 1,
	}
	err := s.pool.QueryRow(ctx,
		`INSERT INTO users (username, email, password_hash, first_name, last_name) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		username, email, passwordHash, firstName, lastName,
	).Scan(&u.ID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" { // unique_violation
			if pgErr.ConstraintName == "users_email_lower_idx" {
				return User{}, ErrEmailExists
			}
			return User{}, ErrUserExists
		}
		return User{}, fmt.Errorf("inserting user: %w", err)
	}
	return u, nil
}

// GetByUsername looks up a user by their (case-insensitive) username.
func (s *PostgresStore) GetByUsername(ctx context.Context, username string) (User, error) {
	return s.scanUser(s.pool.QueryRow(ctx,
		`SELECT id, username, email, first_name, last_name, password_hash, session_version FROM users WHERE lower(username) = lower($1)`,
		username))
}

// GetByEmail looks up a user by their (case-insensitive) email address.
func (s *PostgresStore) GetByEmail(ctx context.Context, email string) (User, error) {
	return s.scanUser(s.pool.QueryRow(ctx,
		`SELECT id, username, email, first_name, last_name, password_hash, session_version FROM users WHERE lower(email) = lower($1)`,
		email))
}

// GetByID looks up a user by their numeric ID.
func (s *PostgresStore) GetByID(ctx context.Context, id int) (User, error) {
	return s.scanUser(s.pool.QueryRow(ctx,
		`SELECT id, username, email, first_name, last_name, password_hash, session_version FROM users WHERE id = $1`, id))
}

// scanUser reads one row into a User, translating "no rows" into ErrUserNotFound.
func (s *PostgresStore) scanUser(row pgx.Row) (User, error) {
	var u User
	err := row.Scan(&u.ID, &u.Username, &u.Email, &u.FirstName, &u.LastName, &u.PasswordHash, &u.SessionVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrUserNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("querying user: %w", err)
	}
	return u, nil
}

// UpdatePassword changes a password and increments the session version so
// existing signed-in sessions are rejected.
func (s *PostgresStore) UpdatePassword(ctx context.Context, id int, passwordHash string) (User, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, fmt.Errorf("beginning password change transaction: %w", err)
	}
	defer tx.Rollback(ctx)

	var user User
	err = tx.QueryRow(ctx,
		`UPDATE users SET password_hash = $2, session_version = session_version + 1
		 WHERE id = $1
		 RETURNING id, username, email, first_name, last_name, password_hash, session_version`,
		id, passwordHash,
	).Scan(&user.ID, &user.Username, &user.Email, &user.FirstName, &user.LastName, &user.PasswordHash, &user.SessionVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrUserNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("updating password: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM password_reset_tokens WHERE user_id = $1`, id); err != nil {
		return User{}, fmt.Errorf("invalidating password reset tokens: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return User{}, fmt.Errorf("committing password change: %w", err)
	}
	return user, nil
}

func (s *PostgresStore) CreatePasswordResetToken(ctx context.Context, userID int, tokenHash string, expiresAt time.Time) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("beginning password reset token transaction: %w", err)
	}
	defer tx.Rollback(ctx)

	if _, err := tx.Exec(ctx, `DELETE FROM password_reset_tokens WHERE user_id = $1 AND expires_at <= now()`, userID); err != nil {
		return fmt.Errorf("cleaning expired password reset tokens: %w", err)
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO password_reset_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
		tokenHash, userID, expiresAt,
	); err != nil {
		return fmt.Errorf("storing password reset token: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("committing password reset token: %w", err)
	}
	return nil
}

func (s *PostgresStore) DeletePasswordResetToken(ctx context.Context, tokenHash string) error {
	if _, err := s.pool.Exec(ctx, `DELETE FROM password_reset_tokens WHERE token_hash = $1`, tokenHash); err != nil {
		return fmt.Errorf("deleting password reset token: %w", err)
	}
	return nil
}

func (s *PostgresStore) PasswordResetTokenValid(ctx context.Context, tokenHash string, now time.Time) (bool, error) {
	var valid bool
	err := s.pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM password_reset_tokens WHERE token_hash = $1 AND expires_at > $2)`,
		tokenHash, now,
	).Scan(&valid)
	if err != nil {
		return false, fmt.Errorf("checking password reset token: %w", err)
	}
	return valid, nil
}

func (s *PostgresStore) ConsumePasswordResetToken(ctx context.Context, tokenHash, passwordHash string, now time.Time) (User, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return User{}, fmt.Errorf("beginning password reset transaction: %w", err)
	}
	defer tx.Rollback(ctx)

	var userID int
	err = tx.QueryRow(ctx,
		`DELETE FROM password_reset_tokens WHERE token_hash = $1 AND expires_at > $2 RETURNING user_id`,
		tokenHash, now,
	).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrResetTokenInvalid
	}
	if err != nil {
		return User{}, fmt.Errorf("consuming password reset token: %w", err)
	}

	var user User
	err = tx.QueryRow(ctx,
		`UPDATE users SET password_hash = $2, session_version = session_version + 1
		 WHERE id = $1
		 RETURNING id, username, email, first_name, last_name, password_hash, session_version`,
		userID, passwordHash,
	).Scan(&user.ID, &user.Username, &user.Email, &user.FirstName, &user.LastName, &user.PasswordHash, &user.SessionVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrResetTokenInvalid
	}
	if err != nil {
		return User{}, fmt.Errorf("updating password after reset: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM password_reset_tokens WHERE user_id = $1`, userID); err != nil {
		return User{}, fmt.Errorf("invalidating consumed password reset tokens: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return User{}, fmt.Errorf("committing password reset: %w", err)
	}
	return user, nil
}
