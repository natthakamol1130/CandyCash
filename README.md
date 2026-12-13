# CandyCash — Smart Personal Money & Expense Logging System

CandyCash is a full-stack personal money management and expense logging web application developed for **CPE 334: Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)** by **Team `maimuu` (Section 1)**.

- **Team Members:**
  - นางสาว ณัฏฐกมล มอญปาน (`67070505215`, `@natthakamol1130`)
  - นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์ (`67070505227`, `@Suprawi5227`)
- **Live Cloud Run Deployment:** `https://sb1c2a258-4d7hbszvwq-as.a.run.app`
- **Health, Readiness & API Spec Endpoints:** `/api/health` (liveness), `/api/ready` (PostgreSQL connectivity probe), and `/api/docs` (protected OpenAPI 3.1.0 JSON summary, `TD-03`)

---

## 1. Key Features & Delivery Status

| Sprint | Feature ID | Capability | Current Status |
| :--- | :--- | :--- | :--- |
| Sprint 1 | `F-01` | Role-based Authentication & Bidirectional RBAC (`USER` vs `ADMIN`, `BR-03`) | Accepted (`v1.0.0-sprint1`) |
| Sprint 1 | `F-02` | Personal Money Folders / Wallets & Reversible Archive | Accepted (`v1.0.0-sprint1`) |
| Sprint 1 | `F-03` | Atomic Income/Expense Recording & Concurrent Overdraft Guard (`BR-01`, `BR-02`) | Accepted (`v1.0.0-sprint1`) |
| Sprint 1 + Lab 7 | `F-04` | Double-Check Move & Cancel with 7-Day Cutoff (`BR-04`, `BR-05a`, `BR-06`) | Accepted (`v1.3.0-lab7-lifecycle-maintenance`) |
| Sprint 1 + Lab 7 | `F-05` | Trash & Double-Check Restore with 7-Day Cutoff (`BR-05b`) | Accepted (`v1.3.0-lab7-lifecycle-maintenance`) |
| Sprint 1 | `F-06` | Safe-to-Spend Daily Budget, Search/Filter & Admin System Catalog | Accepted (`v1.0.0-sprint1` -> `v2.0.0-sprint2`) |
| Sprint 2 | `F-07` | Category Budget Envelopes & Over-Budget Double-Check Guardrail (`409`) | Accepted (`v2.0.0-sprint2`) |
| Sprint 2 | `F-08` | Atomic Inter-Wallet Transfer with `BR-07` Expense Separation | Accepted (`v2.0.0-sprint2`) |
| Sprint 2 | `F-09a` | Savings Goal Jars, Atomic Allocation & Deterministic Target Predictor | Accepted (`v2.0.0-sprint2`) |
| Sprint 2 | `F-09b` | PIN-Locked Spending Folders (`BR-09`), Batch Archive & Unarchive (`BR-10`) | Accepted (`v2.0.0-sprint2`) |
| Sprint 3 | `F-12` | Fiscal Month-End Closing Lock (`BR-08`) & Privacy-Safe Admin Unlock (`BR-03`) | Accepted (`v2.1.0-deliverable2-rc`, `PR #69`, `PR #71`) |
| Sprint 3 | `F-10` | Recurring Bills & Monthly Due Reminder (`AC-25..AC-27`) | Accepted (`v3.0.0`, `PR #77`, `PR #80`) |
| Sprint 3 | `F-11` | Financial Analytics Dashboard, CSV Export & `NFR-04` Benchmark (`AC-28..AC-30`) | Accepted (`v3.0.0`, `PR #77`, `PR #78`, `PR #81`) |

> **Scope Note (`F-01`):** User self-registration (Sign-up) is intentionally out of scope; accounts are provisioned via seeded `USER` and `ADMIN` credentials with fail-fast environment password injection in production (`POL-01`).

---

## 2. Technology Stack & Architecture

- **Frontend:** Next.js 14 (App Router), React 18, TypeScript 5, Tailwind CSS 3, Lucide React (Light/Dark theme + TH/EN language toggle)
- **Backend:** Next.js Route Handlers, Edge Middleware (`BR-03` 10-prefix isolation), `jose` (HS256 HTTP-only JWT cookies), `bcryptjs` (password & folder PIN hashing), shared validators (`src/lib/input-validators.ts`, `TD-02`), OpenAPI 3.1.0 JSON spec (`GET /api/docs`, `TD-03`)
- **Database & ORM:** PostgreSQL 16 + Prisma ORM 5.22 (`prisma/schema.prisma`, 9 models, 4 versioned additive SQL migrations in `prisma/migrations/`)
- **Testing & CI/CD:** Vitest 2 (unit + PostgreSQL 16 integration + `NFR-04` 1,000-row benchmark), GitHub Actions (`CI & Docker Build` + `Deploy demo`), Multi-stage Docker (`node:24-alpine`, non-root `USER node`), Google Cloud Run & Cloud SQL

---

## 3. Prerequisites

- **Node.js** `20+` (CI and Docker use `Node 24`) and `npm`
- **Docker** & **Docker Compose** (recommended for running PostgreSQL 16 locally, executing the full integration test suite, and reproducing production builds)
- **PostgreSQL 16** (if running outside Docker Compose)

---

## 4. Environment Variables

Copy `.env.example` to `.env` and fill in local values. **Never commit `.env` or real secrets.**

| Variable | Required | Description | Example Placeholder |
| :--- | :---: | :--- | :--- |
| `DATABASE_URL` | Yes | PostgreSQL 16 connection string | `postgresql://candycash:change-me@localhost:5432/candycash?schema=public` |
| `JWT_SECRET` | Yes | Secret key used to sign HS256 HTTP-only session cookies | `change-me-to-a-long-random-secret` |
| `NODE_ENV` | No | Runtime mode (`development` or `production`) | `development` |
| `PORT` | No | HTTP server port (Cloud Run injects `PORT` automatically) | `3000` |
| `ADMIN_PASSWORD` | Prod only | Admin account password hashed by `prisma/seed.ts` (required when `NODE_ENV=production`) | `change-me` |
| `SEED_DEMO_DATA` | No | Set `true` to seed demo `USER` accounts & sample records (`false` by default in prod) | `true` |
| `DEMO_USER_PASSWORD` | When seeding demo in prod | Password hashed by `prisma/seed.ts` for seeded demo `USER` accounts | `change-me` |

---

## 5. Quick Start & Reproduction

### Option A: One-Command Docker Compose (App + PostgreSQL 16 + Migration + Seed)

```bash
docker compose up --build
```

This starts:
1. `candycash-db` (`postgres:16-alpine` on port `5432`)
2. `candycash-migrate` (runs `npx prisma migrate deploy && npm run prisma:seed`)
3. `candycash-server` (Next.js production build listening at `http://localhost:3000`)

Verify readiness:

```bash
curl http://localhost:3000/api/health
curl http://localhost:3000/api/ready
```

### Option B: Local Development with Node.js + PostgreSQL 16

1. Start PostgreSQL 16: `docker compose up -d db`.
2. Configure `.env` from `.env.example`.
3. Install dependencies, generate Prisma Client, run migrations, and seed data:

```bash
npm ci
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
```

4. Start the development server:

```bash
npm run dev
```

Open `http://localhost:3000/login` in your browser.

---

## 6. Build, Typecheck, Local Docker Test Runner (`TD-01`) & `NFR-04` Benchmark

### TypeScript & Production Build Check

```bash
npx prisma validate
npx prisma generate
npx tsc --noEmit
npm run build
```

### Pure Unit & Policy Tests (No Database Required)

```bash
npx vitest run \
  tests/l6-dashboard-helpers.test.ts \
  tests/l7-lifecycle-policy.test.ts \
  tests/s2-foundation.test.ts \
  tests/s3-foundation.test.ts \
  tests/td02-validators.test.ts \
  tests/td03-openapi-docs.test.ts \
  tests/f07-envelope-helpers.test.ts \
  tests/f08-transfer-helpers.test.ts \
  tests/f09-jar-predictor.test.ts \
  tests/f09-pin-batch-helpers.test.ts \
  tests/f10-recurring-helpers.test.ts \
  tests/f11-analytics-helpers.test.ts \
  tests/f12-fiscal-helpers.test.ts
```

### Local Docker Compose PostgreSQL 16 Test Runner (`TD-01`)

Run the complete automated integration suite against an isolated local PostgreSQL 16 container:

```bash
docker compose up -d db
DATABASE_URL="postgresql://candycash:candycash_local_dev@localhost:5432/candycash?schema=public" npx prisma migrate deploy
DATABASE_URL="postgresql://candycash:candycash_local_dev@localhost:5432/candycash?schema=public" npm run prisma:seed
DATABASE_URL="postgresql://candycash:candycash_local_dev@localhost:5432/candycash?schema=public" npm test
```

### `NFR-04` 1,000-Row Query Latency Benchmark (`AC-30` / `TEST-30`)

Verify that the composite index `Transaction_createdById_isCancelled_transactionDate_idx` is active and that 30 warmed requests across 1,000 synthetic transactions achieve `p95 < 300ms`:

```bash
DATABASE_URL="postgresql://candycash:candycash_local_dev@localhost:5432/candycash?schema=public" npx tsx scripts/benchmark-nfr04.ts
```

GitHub Actions (`.github/workflows/ci-docker.yml`) automatically runs all migrations, seed, full PostgreSQL 16 test suite (28 test files / 175 automated tests, including `tests/nfr04-latency.test.ts` measuring both `/api/transactions` and `/api/analytics/summary`), `npx tsc --noEmit`, `npm run build`, and multi-stage Docker build on every pull request and push to `staging` or `main`.

---

## 7. Cloud Run Deployment, Rollback & Bounded Technical Debt (`TD-04`, `TD-05`)

- **Automatic CD (`main` branch):** Merging a verified Release PR (`staging -> main`) triggers `.github/workflows/deploy.yml`, which builds and pushes an immutable container image by digest to Artifact Registry, runs the Cloud Run migration Job (`sb1c2a258-migrate`: `npx prisma migrate deploy` + `prisma/seed.ts`), deploys the new Cloud Run service revision (`sb1c2a258`), and executes live smoke checks against `/api/health`, `/api/ready`, `/`, and `/login`.
- **Safe Rollback:** Each major milestone is marked with an immutable Git tag on `main` (`v1.0.0-sprint1`, `v2.0.0-sprint2`, `v2.1.0-deliverable2-rc`, and final `v3.0.0`). Route 100% traffic to any prior healthy revision instantaneously via `gcloud run services update-traffic sb1c2a258 --to-revisions=<REVISION>=100 --region=asia-southeast1` without destructive down-migrations.
- **Documented Bounded Technical Debt & Security Policies:**
  - **Stateless JWT Session Policy (`TD-05`):** Auth tokens are HS256-signed HTTP-only `SameSite=Lax` cookies (`candycash_session`) with bounded expiration; logout clears cookies immediately. Server-side token revocation blocklists are deferred as bounded post-course hardening.
  - **Monetary Column Compatibility:** PostgreSQL columns retain `DOUBLE PRECISION` (`Float` in Prisma) to preserve zero-downtime live Cloud SQL upgrades while enforcing strict 2-decimal precision (`BR-01`) via `src/lib/input-validators.ts` (`TD-02`) and `roundCurrency()` at every service boundary.
  - **Optional CD Login Smoke Secret (`TD-04`):** `deploy/smoke_test.py` always checks `/api/health`, `/api/ready`, `/`, and `/login` (`4/4 PASS`); optional authenticated smoke round-trip runs automatically whenever `SMOKE_EMAIL` and `SMOKE_PASSWORD` repository secrets are configured.

---

## 8. Key Documentation Index

- `docs/srs.md` — Software Requirements Specification (`FR-01..FR-12`, `BR-01..BR-10`, `NFR-01..NFR-05`)
- `docs/features.md` — Feature Catalog & Status Ledger
- `docs/system-sds.md` — System Architecture, Full 9-Model ERD, 20-Row Bidirectional RBAC Matrix & Sequence Diagrams (`v5.0`)
- `docs/traceability.md` — 7-Column Requirement-to-Test-to-Commit Traceability Matrix
- `docs/sprints/plan.md` — Three-Sprint Delivery Plan & Release Ledger
- `docs/sprints/sprint-1/contracts.md` — Sprint 1 & Lab 7 Contracts (`F-01..F-06`, `AC-01..AC-15`, `TEST-01..TEST-15`)
- `docs/sprints/sprint-2/contracts.md` — Sprint 2 Contracts (`v3.0`, `F-07..F-09b`, `AC-16..AC-24`, `TEST-16..TEST-24`)
- `docs/sprints/sprint-3/contracts.md` — Sprint 3 Contracts (`v4.0`, `F-10..F-12`, `AC-25..AC-33`, `TEST-25..TEST-33`)
