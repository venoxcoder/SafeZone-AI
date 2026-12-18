# SAFEZONE AI — Public Safety Platform

A modern public safety platform: citizen reports, officer & admin dashboards, mahalla geo-detection, territory assessments, 4 locales, 3 themes, winter UI.

## Tech stack

| Layer    | Tech                                                        |
| -------- | ----------------------------------------------------------- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS 4, React Router, Axios |
| i18n     | Custom dictionary-based i18n — 4 locales, persisted choice  |
| Theming  | Light / Dark / System (OS-aware), persisted, no-flash init  |
| Backend  | Python 3.12+, FastAPI, SQLAlchemy 2, Alembic, PyJWT         |
| Security | Argon2id password hashing, JWT access + refresh tokens, login rate limiting |
| Database | PostgreSQL 17 (SQLite supported for local dev/tests)        |

## Project structure

```
MyProject/
├── backend/
│   ├── alembic/                  # DB migrations
│   ├── alembic.ini
│   ├── app/
│   │   ├── api/v1/               # auth, users, reports, officer, admin routers
│   │   ├── core/                 # config, security, deps, rate_limit
│   │   ├── db/                   # engine, session, Base
│   │   ├── models/               # User, TokenSession, Role, District, OfficerProfile, Report*, AuditLog
│   │   ├── schemas/              # Pydantic request/response models
│   │   ├── scripts/              # seed_admin.py, seed_district.py
│   │   ├── services/             # auth, report, audit, classifier, serializers
│   │   └── main.py               # FastAPI app
│   ├── tests/                    # pytest suite (SQLite)
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   └── src/
│       ├── api/client.ts         # axios instance + token handling
│       ├── components/           # shells (RoleShell, CitizenShell), Badges, Modal, StatCard, ui kit
│       ├── context/              # AuthContext, PreferencesContext (locale + theme)
│       ├── i18n/                 # types + 4 locale dictionaries + helpers
│       └── pages/                # auth pages, citizen reports, officer/, admin/ dashboards
├── docker-compose.yml
├── .env.example                  # root env for docker-compose
└── README.md
```

## Quick start on Windows

### Prerequisites

- **Node.js 20+** (LTS) — install from https://nodejs.org or `winget install OpenJS.NodeJS.LTS`
- **Python 3.12+** — install from https://python.org (tick "Add python.exe to PATH")
- **PostgreSQL 16/17** — either local install (`winget install PostgreSQL.PostgreSQL.17`) or Docker Desktop

### 1. Database

If you installed PostgreSQL locally, create the role and database once (adjust user/password):

```powershell
psql -U postgres -c "CREATE USER safezone WITH PASSWORD 'safezone';"
psql -U postgres -c "CREATE DATABASE safezone OWNER safezone;"
```

Or skip local Postgres and use Docker just for the DB:

```powershell
docker compose up -d db
```

### 2. Backend

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env        # then edit .env (JWT secret, DB URL, admin seed creds)
alembic upgrade head          # create tables (0001 + 0002)
python -m app.scripts.seed_admin
python -m app.scripts.seed_district   # 6 Tashkent districts
uvicorn app.main:app --reload --port 8000
```

API docs (Swagger UI): http://localhost:8000/docs

### 3. Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 — Vite proxies `/api` to `localhost:8000`.

### 4. Tests

```powershell
cd backend
pytest
```

Tests run against a temporary SQLite database — no Postgres needed.

```powershell
npm run verify:i18n   # in frontend/ — checks 213-key parity across 4 locales
```

## Docker (alternative)

```powershell
copy .env.example .env   # set JWT_SECRET_KEY and SEED_ADMIN_PASSWORD
docker compose up --build
```

## API overview

| Method | Endpoint                    | Auth     | Description                              |
| ------ | --------------------------- | -------- | ---------------------------------------- |
| POST   | `/api/v1/auth/register`     | public   | Create CITIZEN account                   |
| POST   | `/api/v1/auth/login`        | public   | Email **or** username + password → JWT pair |
| POST   | `/api/v1/auth/refresh`      | refresh  | Rotate refresh token, new access token   |
| POST   | `/api/v1/auth/logout`       | Bearer   | Revoke refresh token server-side         |
| POST   | `/api/v1/auth/forgot-password` | public | Stub — always returns generic 202        |
| GET    | `/api/v1/users/me`          | Bearer   | Current user profile                     |
| GET    | `/health`                   | public   | Health check                             |
| POST   | `/api/v1/reports`           | Bearer   | Submit report (multipart, ≤5 photos)     |
| POST   | `/api/v1/reports/json`      | Bearer   | Submit report (JSON, no photos)          |
| GET    | `/api/v1/reports/mine`      | Bearer   | Citizen's own reports                    |
| GET    | `/api/v1/reports/{id}`      | Bearer   | Report detail (role-scoped, notes hidden from citizens) |
| GET    | `/api/v1/districts`         | Bearer   | Public district list for forms           |
| GET    | `/api/v1/officer/dashboard` | OFFICER  | Officer stats (assigned/new/in-progress/resolved/high-priority) |
| GET    | `/api/v1/officer/reports`   | OFFICER  | Reports in officer's scope (assigned or district queue) |
| POST   | `/api/v1/officer/reports/{id}/accept` | OFFICER | Self-assign an unassigned district report |
| PATCH  | `/api/v1/officer/reports/{id}` | OFFICER | Status change / internal note / resolution (assigned officer only) |
| POST   | `/api/v1/officer/reports/{id}/notes` | OFFICER | Add internal note |
| GET    | `/api/v1/admin/dashboard`   | ADMIN    | Platform analytics aggregates            |
| GET/POST/PATCH | `/api/v1/admin/users[...]` | ADMIN  | User search/filter, activate/deactivate, password reset (temp password returned once) |
| GET/POST/PATCH | `/api/v1/admin/officers[...]` | ADMIN | Officer CRUD, district assignment, assigned-report counts |
| GET/POST | `/api/v1/admin/districts[...]` | ADMIN | District management |
| GET/POST | `/api/v1/admin/reports[...]` | ADMIN  | All reports w/ filters, assign/reassign to officers |
| GET    | `/api/v1/admin/audit-logs`  | ADMIN    | Audit trail (logins, officer creation, assignments, status changes, ...) |

## Roles & privileged accounts

- Public registration **always** creates `CITIZEN`. The request schema has no role field; even if a client sends `role`, it is ignored.
- `ADMIN` accounts are provisioned only via `python -m app.scripts.seed_admin` (env-driven).
- `OFFICER` accounts are created **only** by an ADMIN through `POST /api/v1/admin/officers` — the server generates a temporary password (returned once, shown in the admin UI) or accepts an admin-set one. All privileged actions write `audit_logs` rows.

## Localization & appearance

- **Locales** (`frontend/src/i18n/locales/`): `uz-Latn-new` (default, updated 2026 Uzbek Latin alphabet with Ö/Ğ/Ş/Ç), `uz-Cyrl`, `ru`, `en`. Every dictionary is a complete, hand-written `Translation`; `npm run verify:i18n` checks key parity (213 keys each) and alphabet correctness. The alphabet conversion was applied via `scripts/apply-uz-latn.mjs` (one-shot codemod — do not re-run it on the converted file).
- **Language selector**: top-right on auth pages, header on dashboard. Choice persists in `localStorage` (`sz_locale`); initial locale also respects `navigator.language`.
- **Themes**: Light / Dark / System. System follows `prefers-color-scheme` live. Choice persists in `localStorage` (`sz_theme`) and is applied before first paint via an inline script in `index.html` (no flash). Dark mode uses Tailwind's `dark:` variant (`@custom-variant dark` in `index.css`).

## Security notes

- Passwords hashed with **Argon2id** (tunable cost parameters in `.env`). Plain-text passwords are never stored or logged.
- Access tokens: JWT, 15 min expiry, carry `sub` + `role`. Refresh tokens: JWT, 7 days, stored **hashed** in `token_sessions` and rotated on use; logout revokes them.
- Login rate limit: 5 attempts / 5 min per IP+identifier (in-memory — see limitations).
- All secrets live in `backend/.env` (git-ignored). The frontend never sees DB credentials or the JWT secret.
- `.env.example` files document every variable.

## Phase 2 features

- **Citizen**: submit reports (category, description, location, district, up to 5 photos ≤8 MB), track own reports, view status history. Citizens never see internal notes or assignments.
- **Officer** (`/officer`): stats dashboard, scoped report queue (assigned to them or unassigned in their district), accept unassigned reports, change status, add internal notes, write resolutions.
- **Admin** (`/admin`): analytics dashboard with recharts (totals, reports by category/status/district), user management (search/filter, activate/deactivate, secure password reset → one-time temp password), officer management (create, district assignment, badge/phone, reassignment via report assignment), report management (filters + assign), district CRUD, paginated audit log.
- **RBAC**: enforced server-side via `require_role`/`get_current_user`; citizens get 403 on officer/admin endpoints, officers get 403 on admin endpoints and on reports outside their scope. Frontend `RoleGuard` redirects by role.
- **AI priority**: heuristic classifier (`app/services/classifier.py`) suggests category/priority on submission — no external AI dependency yet.
- **Audit log**: admin logins, officer creation, account status changes, report assignments, status changes, password resets.

## Known limitations

1. **Password reset is a stub.** `/forgot-password` returns a generic 202 but sends no email — no SMTP/provider is configured. Admin-initiated resets return a one-time temp password instead.
2. **AI classification is heuristic** (keyword rules), not an ML model — swap `classifier.py` for a real service later.
3. **Photo storage is local disk** (`backend/uploads/`, served at `/uploads`) — use object storage (S3/etc.) for production.
4. **In-memory rate limiting** is per-process; use Redis for multi-instance deployments.
5. **Tokens in `localStorage`** are exposed to XSS. For production prefer `httpOnly` + `Secure` + `SameSite` cookies with CSRF protection.
6. **No email verification** on registration; temp passwords are shown once in the UI (no email delivery yet).
7. **No refresh-token reuse detection / family revocation** beyond per-token revocation.
8. JWT secret in dev `.env` is 31 bytes (below the 32-byte HMAC recommendation) — regenerate a longer `JWT_SECRET_KEY` for production.

## GitHub Pages deployment (demo)

Live demo: **https://venoxcoder.github.io/SafeZone-AI/** — frontend on GitHub Pages (`gh-pages` branch), backend on Render (`render.yaml` blueprint, free tier).

The frontend is a static Vite build; the FastAPI backend runs separately (Pages is static-only).

To redeploy the frontend after changes:

```powershell
cd frontend
$env:VITE_BASE="/SafeZone-AI/"
$env:VITE_API_URL="https://<your-backend>/api/v1"
npm run build
# copy dist/* into a gh-pages checkout and push
```

Notes:
- `VITE_BASE=/SafeZone-AI/` matches the project-site subpath; `BrowserRouter` basename derives from `import.meta.env.BASE_URL`.
- `404.html` (copy of `index.html`) is required on `gh-pages` for client-side routes.
- This repo uses the **SHA-256** object format — GitHub Actions `actions/checkout` cannot fetch it, so Pages is deployed from the `gh-pages` branch instead of a workflow.
- Backend `CORS_ORIGINS` must include `https://<user>.github.io`.

## Winter UI & effects

- Canvas snowfall (`components/Snowfall.tsx`), route fade/slide transitions (framer-motion `AnimatePresence`), glass surfaces, press/lift micro-animations, animated stat counters.
- Settings gear (top-right menu): **Snowfall** and **Interface animations** toggles persisted in `localStorage` (`sz_snow`, `sz_animations`). `prefers-reduced-motion` only changes the *defaults* — explicit user choices win. Themes (Light/Dark/System) unchanged.
