# LifeLedger

> A full-stack personal finance, habit & life planner.

[![CI](https://github.com/andreachico/go-expense-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/andreachico/go-expense-tracker/actions/workflows/ci.yml)
![Go](https://img.shields.io/badge/Go-1.26-00ADD8?logo=go&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)

A full-stack personal **finance, habit & life planner**: a RESTful **Go +
PostgreSQL** API paired with a **Next.js + TypeScript** dashboard, all runnable in
Docker. Beyond money — expenses, income, savings, investments, debts (one-time
payments and installment plans), and a per-month budget sheet — it also tracks
**daily habits** with a check-in grid and streaks, a **Year at a Glance**
calendar (public holidays, birthdays, vacation & sick days), and a **travel fund
planner**. Everything sits behind cookie-based authentication, so each user sees
only their own data. A learning project focused on Go backend development, REST
APIs, database integration, testing, clean project structure, and a modern React
frontend.

## Highlights

- 💸 **Finance** — expenses, income, savings, investments, debts, and a
  per-month budget sheet with spending-overview charts
- 📋 **Budget tables** — rename tables or delete them for a month; Fixkosten and
  Variable Kosten always remain available. The default Credit table shows due
  dates and uses existing legacy Ratenzahlungen rows. New Credit rows select an
  unpaid debt and copy its name, amount and due date. One-time payments use their
  actual date; installments use the selected month. These fields are locked after
  selection; later debt edits do not automatically update the budget row. Existing
  manual rows remain editable.
- 🗓️ **Debt due dates** — record an optional bank deduction day for one-time
  payments and recurring installments. For plans, the day repeats each month;
  the app does not infer a replacement date for shorter months or bank holidays.
  Installment balances equal the monthly rate times unpaid installments and
  decrease only when payments are marked paid; marking a payment paid also
  marks all earlier installments paid. The original amount may differ from the
  scheduled total, for example when fees apply.
- ✅ **Habit tracker** — daily/weekly/weekday habits with a check-in grid,
  per-habit colors, categories, and streak tracking
- 📅 **Year at a Glance** — a whole-year calendar seeding German/Berlin public
  holidays automatically, plus your own birthdays, vacation and sick days (with
  carryover-vacation accounting)
- ✈️ **Travel planner** — plan trips with per-item budgets and derive how much to
  set aside each month, matched against budget-sheet sinking funds
- 🎨 **Personalization** — user-defined expense categories with a pastel icon
  picker, and editable fund/holding catalogs — all stored per account

## Architecture

HTTP requests flow through a router to per-domain handlers, which depend only on a
`Store` **interface** — so the same code runs against either the in-memory or the
PostgreSQL implementation, chosen at startup. Every route except `/health` and
`/auth/*` sits behind `RequireAuth`, which verifies the signed session cookie and
injects the user ID into the request context so each store scopes data per user.

```mermaid
flowchart LR
    browser[Next.js dashboard] -->|/api proxy| mux
    client[HTTP client] --> mux[ServeMux router]
    mux --> mw[logging middleware]
    mw --> pub["/health, /auth/*"]
    mw --> guard[RequireAuth]
    guard --> handlers["expense / budget / income / savings / investment / debt / habit / userdoc handlers"]
    handlers -->|Store interface| iface{{Store}}
    iface --> mem[MemoryStore]
    iface --> pg[PostgresStore]
    pg --> db[(PostgreSQL)]
```

## Project layout

```
go-expense-tracker/
├── main.go                     # entry point: wires auth + every store and route, starts the server
├── Dockerfile                  # multi-stage build -> tiny distroless runtime image
├── .dockerignore               # keeps the Docker build context small
├── docker-compose.yml          # runs the full stack: app + PostgreSQL
├── db/
│   └── schema.sql              # users, expenses, income, savings, investments, debts, budget, habits, documents
├── internal/
│   ├── auth/                   # user accounts, bcrypt passwords, signed session cookies, RequireAuth
│   ├── expense/                # expense model, Store interface, in-memory + Postgres impls, handlers
│   ├── budget/                 # per-month budget sheet + personalized type/category options with icons
│   ├── income/                 # monthly income sources
│   ├── savings/                # monthly savings entries + reusable fund catalog
│   ├── investment/             # monthly investment entries + reusable holding catalog
│   ├── debt/                   # one-time payments + installment plans (Ratenzahlungen)
│   ├── habit/                  # daily/weekly habits with per-date check-ins
│   └── userdoc/                # generic per-user JSON documents (travel plan, year calendar, budget targets)
├── test/
│   └── integration/            # DB-backed tests (run with -tags=integration)
└── web/                        # Next.js frontend (App Router, TypeScript, Tailwind)
    └── src/
        ├── app/                # login + a page per feature (expenses, budget, habits, year, travel, …)
        └── lib/                # typed API client and server-side data loader
```

Each `internal/` package follows the same shape: a model with validation rules, a
`Store` **interface**, and `MemoryStore` + `PostgresStore` implementations that
both satisfy it — so the HTTP handlers are identical no matter which backend is
active.

## Run it

### In-memory (zero setup)

```bash
go run .
# DATABASE_URL not set — using in-memory store
# server running on http://localhost:8080
```

### With PostgreSQL

```bash
# 1. Start the database (requires Docker)
docker compose up -d

# 2. Point the app at it and run
export DATABASE_URL="postgres://expense:expense@localhost:5432/expenses?sslmode=disable"
go run .
# connected to PostgreSQL
```

If port 5432 is already in use by another local Postgres, pick a different host
port and match it in the URL:

```bash
DB_PORT=5433 docker compose up -d
export DATABASE_URL="postgres://expense:expense@localhost:5433/expenses?sslmode=disable"
```

When `DATABASE_URL` is set the app uses Postgres; otherwise it falls back to the
in-memory store. Credentials come from the environment — never hardcoded.
On startup, the debt store adds the `due_day` column to an existing debts table
if needed; the database role needs permission to alter that table for the upgrade.

> Tip: copy `.env.example` to `.env` and the backend loads it automatically on
> startup (via `godotenv`), so `go run .` picks up `DATABASE_URL` without any
> manual `export`. Real environment variables still take precedence.

### Accounts & sessions

Every route except `GET /health`, the login/register/logout/me endpoints, and the
password-reset endpoints requires a logged-in user. Register an account, then log
in — the API sets a signed, HttpOnly `session` cookie that the browser (and the
`/api` proxy) send on every request, scoping all data to that user. Passwords are
stored only as bcrypt hashes.

Two optional environment variables control sessions:

- `SESSION_SECRET` — key used to sign session cookies. Set a long, random value in
  production so logins survive restarts; if unset, a random key is generated and
  everyone is logged out on each restart.
- `COOKIE_SECURE` — set to `true` to mark the cookie HTTPS-only (leave unset for
  `http://localhost` development).

Signed-in users can change their password from the sidebar user controls; this
requires the current password and signs out other sessions. The login page also
supports one-time password-reset links sent to the account email. Reset links
expire after 30 minutes and are stored as hashes.

Password reset email requires a TLS-enabled SMTP relay. Configure `SMTP_HOST`,
`SMTP_PORT` (defaults to `587`), `SMTP_FROM`, and optionally `SMTP_USERNAME` /
`SMTP_PASSWORD` together. `SMTP_TLS_MODE` is `starttls` by default, or `implicit`
for implicit TLS. `APP_BASE_URL` sets the frontend origin in reset links and
defaults to `http://localhost:3000`; non-local URLs must use HTTPS. Without
SMTP configuration, password-change while signed in remains available, while
forgot-password requests report that email delivery is unavailable.

### Frontend (Next.js)

A small dashboard UI lives in `web/`. Run both the frontend and API together:

```bash
cd web
npm install   # first time only
npm run dev
```

`npm run dev` starts Next.js on `http://localhost:3000`, starts the PostgreSQL
service on port 5433, and runs the Go API on `http://localhost:8080`. Docker
Desktop must be running. To run only the frontend or API, use `npm run dev:web`
or `npm run dev:api`. Use `npm run dev:memory` to start both Next.js and the API
with an in-memory store without PostgreSQL, or `npm run dev:api:memory` to run
only the API in memory.

Open http://localhost:3000. The browser calls same-origin `/api/*`, which
Next.js proxies to the Go API on `:8080` (configured in `web/next.config.ts`),
so there's no CORS setup. You'll land on the login page first — register an
account, then the sidebar gives you expenses, the budget sheet, income, savings,
investments, debts, the habit tracker, the Year at a Glance calendar, and the
travel planner. Initial data is server-rendered; create/update/delete happen
client-side.

### Safely moving data from an in-memory server

The in-memory store is erased when its API process stops. Use **Backup & Restore**
in the signed-in app to download a local JSON backup before stopping it. Choose
an income month range that covers all of your history; the legacy income API
does not provide an all-month listing. The backup contains no passwords.

To migrate while leaving the old in-memory API running:

1. On the old app (`http://localhost:3000`), open **Backup & Restore** and
   download the JSON file. Keep the old API process running.
2. Start PostgreSQL if needed: `DB_PORT=5433 docker compose up -d db`.
3. In a separate terminal at the repository root, start a persistent API on a
   second port:

   ```bash
   DATABASE_URL="postgres://expense:expense@localhost:5433/expenses?sslmode=disable" \
     PORT=8081 go run .
   ```

4. In another terminal, start an isolated Next.js dev instance that proxies to
   that API. Use `127.0.0.1` rather than `localhost` so its session cookie does
   not replace the old app's cookie; the separate build directory also avoids
   the existing Next.js dev server's lock and build files:

   ```bash
   cd web
   NEXT_DIST_DIR=.next-migration BACKEND_URL=http://127.0.0.1:8081 \
     npm run dev:web -- --port 3001
   ```

5. Open `http://127.0.0.1:3001`, register with the same username, email, and
   name as the backup but a new password, then upload and restore it from
   **Backup & Restore**. Restore checks that the account is empty and matches
   the backup profile.
6. Review the restored expenses, budgets, income, savings, investments, debts,
   habits, and saved documents. Keep the downloaded backup. Only after verifying
   the persistent account should you stop the old in-memory server.

If restore reports an error after it has started writing, keep the original
backup and do not retry into the partially restored account.

### Full stack in Docker (app + database)

Run everything in containers — no local Go toolchain needed:

```bash
docker compose up --build
# expense-db   ... healthy
# expense-app  connected to PostgreSQL
# API on http://localhost:8080
```

The app image is a multi-stage build: a Go image compiles a static binary, which
is copied into a minimal `distroless` runtime (~20 MB, no shell). Inside the
compose network the app reaches the database at host `db`, so the published
`DB_PORT` is only for connecting from your laptop.

## API

All responses are JSON. Every route **except** `GET /health` and the `/auth/*`
endpoints requires authentication: send the signed `session` cookie set by
register/login. Unauthenticated requests get `401`. Validation failures return
`400` with `{"error": "..."}`.

### Authentication

| Method | Path             | Body (JSON)                                        | Success |
|--------|------------------|----------------------------------------------------|---------|
| POST   | `/auth/register` | `{username, email, password, firstName, lastName}` | 201     |
| POST   | `/auth/login`    | `{username, password}`                             | 200     |
| POST   | `/auth/logout`   | –                                                  | 204     |
| GET    | `/auth/me`       | –                                                  | 200     |

### Expenses

| Method | Path             | Body (JSON)                             | Success |
|--------|------------------|-----------------------------------------|---------|
| GET    | `/expenses`      | –                                       | 200     |
| POST   | `/expenses`      | `{amount, category, description, date}` | 201     |
| GET    | `/expenses/{id}` | –                                       | 200     |
| PUT    | `/expenses/{id}` | `{amount, category, description, date}` | 200     |
| DELETE | `/expenses/{id}` | –                                       | 204     |

Validation: `amount` must be greater than 0 and `category` is required.

### Income, savings & investments

Three sibling resources with the same shape, grouped by a `YYYY-MM` month.

| Method | Path                  | Body (JSON)               | Success |
|--------|-----------------------|---------------------------|---------|
| GET    | `/income?month=`      | –                         | 200 (omitted month returns all income) |
| POST   | `/income`             | `{source, amount, month}` | 201     |
| DELETE | `/income/{id}`        | –                         | 204     |
| GET    | `/savings?month=`     | –                         | 200     |
| POST   | `/savings`            | `{name, amount, month}`   | 201     |
| DELETE | `/savings/{id}`       | –                         | 204     |
| GET    | `/investments?month=` | –                         | 200     |
| POST   | `/investments`        | `{name, amount, month}`   | 201     |
| DELETE | `/investments/{id}`   | –                         | 204     |

### Debts

One-time payments and installment plans (Ratenzahlungen). A one-time debt is
stored as a single-month plan; `PATCH` advances how many months have been paid.

| Method | Path          | Body (JSON)                                                                     | Success |
|--------|---------------|--------------------------------------------------------------------------------|---------|
| GET    | `/debts`      | –                                                                              | 200     |
| POST   | `/debts`      | installment: `{kind:"installment", name, totalAmount, monthlyRate, termMonths, startMonth}` · one-time: `{kind:"onetime", name, totalAmount, startMonth}` | 201 |
| GET    | `/debts/{id}` | –                                                                              | 200     |
| PUT    | `/debts/{id}` | same shape as `POST`                                                            | 200     |
| PATCH  | `/debts/{id}` | `{paidMonths}`                                                                  | 200     |
| DELETE | `/debts/{id}` | –                                                                              | 204     |

### Budget sheet

A month's plan is a flat map of `"section:row"` keys to entries; saving replaces
the whole month. The Type/Category dropdowns are personalized per account via
`type-options` (each option carries an optional preset icon).

| Method | Path                     | Body (JSON)                                           | Success |
|--------|--------------------------|-------------------------------------------------------|---------|
| GET    | `/budget?month=`         | –                                                     | 200     |
| PUT    | `/budget?month=`         | `{ "fix:miete": {type, category, amount, due}, ... }` | 200     |
| GET    | `/budget/breakdown`      | –                                                     | 200     |
| GET    | `/budget/type-options`   | –                                                     | 200     |
| PUT    | `/budget/type-options`   | `{ "variable": [{name, icon?}, ...], ... }`           | 200     |

### Habits

Daily/weekly/weekday habits with a per-date check-in grid. Each habit has a name,
category, accent color, and schedule; check-ins are `YYYY-MM-DD` dates toggled
one at a time.

| Method | Path                            | Body (JSON)                                              | Success |
|--------|---------------------------------|---------------------------------------------------------|---------|
| GET    | `/habits`                       | –                                                       | 200     |
| POST   | `/habits`                       | `{name, category, color, frequency, weekdays?}`         | 201     |
| PUT    | `/habits/{id}`                  | same shape as `POST`                                    | 200     |
| DELETE | `/habits/{id}`                  | –                                                       | 204     |
| PUT    | `/habits/{id}/checkins/{date}`  | –                                                       | 204     |
| DELETE | `/habits/{id}/checkins/{date}`  | –                                                       | 204     |

`frequency` is one of `daily`, `weekly`, or `weekdays`; `weekdays` is an array of
`0`=Sunday .. `6`=Saturday, used only when `frequency` is `"weekdays"`.

### Reusable catalogs

Savings funds and investment holdings are reusable, per-account name catalogs that
power the dropdowns on those pages (renaming/deleting here updates future rows).

| Method | Path                        | Body (JSON)              | Success |
|--------|-----------------------------|-------------------------|---------|
| GET    | `/savings/funds`            | –                       | 200     |
| POST   | `/savings/funds`            | `{name}`                | 201     |
| PATCH  | `/savings/funds`            | `{oldName, newName}`    | 200     |
| DELETE | `/savings/funds?name=`      | –                       | 204     |
| GET    | `/investments/holdings`     | –                       | 200     |
| POST   | `/investments/holdings`     | `{name}`                | 201     |
| PATCH  | `/investments/holdings`     | `{oldName, newName}`    | 200     |
| DELETE | `/investments/holdings?name=` | –                     | 204     |

### Per-user documents

A generic key/value store of opaque JSON blobs scoped per account — it backs
features whose shape is owned entirely by the frontend (the travel plan, the Year
at a Glance calendar, and monthly budget targets), so their data syncs across
devices. Keys match `^[a-zA-Z0-9_.-]{1,64}$` and bodies are capped at ~1 MiB.

| Method | Path             | Body (JSON)          | Success |
|--------|------------------|----------------------|---------|
| GET    | `/userdoc/{key}` | –                    | 200     |
| PUT    | `/userdoc/{key}` | any valid JSON value | 204     |

Reading a key that was never saved returns `null`. Current keys:
`travel-destinations`, `year-events`, `expense-budgets`.

### Examples

```bash
# register an account (saves the session cookie to a jar file)
curl -c jar -X POST localhost:8080/auth/register \
  -d '{"username":"ada","email":"ada@example.com","password":"s3cret!!","firstName":"Ada","lastName":"Lovelace"}'

# ...or log in to an existing account
curl -c jar -X POST localhost:8080/auth/login \
  -d '{"username":"ada","password":"s3cret!!"}'

# create an expense (reuse the cookie jar)
curl -b jar -X POST localhost:8080/expenses \
  -d '{"amount":12.5,"category":"food","description":"lunch","date":"2026-10-07"}'

# list your expenses
curl -b jar localhost:8080/expenses

# add income for a month, then list it
curl -b jar -X POST localhost:8080/income \
  -d '{"source":"salary","amount":3200,"month":"2026-10"}'
curl -b jar 'localhost:8080/income?month=2026-10'
```

## Tests

```bash
# fast unit tests (no database needed)
go test ./... -race

# integration tests against a real Postgres
docker compose up -d db
export TEST_DATABASE_URL="postgres://expense:expense@localhost:5432/expenses?sslmode=disable"
go test -tags=integration ./test/integration/...
```

## Features

- Multi-resource personal finance API: expenses, income, savings, investments, debts (one-time + installment plans), and a per-month budget sheet
- Habit tracker: daily/weekly/weekday habits with a per-date check-in grid, per-habit colors, categories, and streaks
- Year at a Glance: whole-year calendar seeding German/Berlin public holidays automatically, plus user birthdays, vacation & sick days with carryover-vacation accounting
- Travel planner: trips with per-item budgets and derived monthly set-aside, matched against budget-sheet sinking funds
- Personalization stored per account: user-defined expense categories with a pastel icon picker, and reusable savings-fund / investment-holding catalogs
- Generic per-user document store (`/userdoc/{key}`) so frontend-owned data (travel, year calendar, budget targets) syncs across devices
- Cookie-based authentication: bcrypt password hashing, signed HttpOnly session cookies, and `RequireAuth` middleware — all data scoped per user
- A `Store` interface per domain so storage can be swapped without touching the handlers
- In-memory and PostgreSQL (`pgx`) storage backends, selected at startup
- `context.Context`-aware store methods and environment-based config (no hardcoded credentials)
- Unit tests (`httptest`, interface stubs) and integration tests (`-tags=integration`), `go vet` + `go test -race` clean
- Multi-stage `Dockerfile` (~20 MB distroless image) and full stack via `docker compose up --build`
- Graceful shutdown (SIGINT/SIGTERM), request logging middleware, and GitHub Actions CI
- Frontend: Next.js (App Router) + TypeScript + Tailwind CSS, with login/register, a sidebar workspace, and a page per feature
- Spending overview charts and inline row editing (e.g. editable debt rows with payment-progress tracking)
- Server-rendered initial data; create/update/delete handled client-side via a typed, reusable API client
- Same-origin `/api/*` proxy to the Go backend (no CORS) and `.env` auto-loading via `godotenv`

### Next up
- [ ] Filtering and sorting by category, date range, and amount
- [ ] Pagination for large lists (API + UI)
- [ ] Containerize the frontend and add it to `docker compose`
- [ ] End-to-end tests for the frontend (Playwright)
- [ ] Store money amounts as integer cents / `NUMERIC` to avoid float rounding
