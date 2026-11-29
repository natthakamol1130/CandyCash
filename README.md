# CandyCash — Smart Personal Money & Expense Logging System

CandyCash is a full-stack personal money management and expense logging web application developed for **CPE 334: Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)** by **Team `maimuu` (Section 1)**.

- **Team Members:**
  - นางสาว ณัฏฐกมล มอญปาน (`67070505215`, `@natthakamol1130`)
  - นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์ (`67070505227`, `@Suprawi5227`)
- **Live Cloud Run Deployment:** `https://sb1c2a258-4d7hbszvwq-as.a.run.app`
- **Health & Readiness Endpoints:** `/api/health` (liveness) and `/api/ready` (PostgreSQL connectivity probe)

---

## 1. Key Features & Delivery Status

| Sprint | Feature ID | Capability | Status |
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
| Sprint 3 | `F-12` | Fiscal Month-End Closing Lock (`BR-08`) & Privacy-Safe Admin Unlock (`BR-03`) | Tested (`PR #69`, CI `46304208115` 140/140 PASS -> `v2.1.0-deliverable2-rc`) |
| Sprint 3 | `F-10` | Recurring Bills & Monthly Due Reminder (`AC-25..AC-27`) | Planned (Target: 11–12 Dec 2026) |
| Sprint 3 | `F-11` | Financial Analytics Dashboard, CSV Export & `NFR-04` Benchmark (`AC-28..AC-30`) | Planned (Target: 12 Dec 2026) |

> **Scope Note (`F-01`):** User self-registration (Sign-up) is intentionally out of scope for the current release; accounts are provisioned via seeded `USER` and `ADMIN` credentials with fail-fast environment password injection in production (`POL-01`).

---

## 2. Technology Stack & Architecture

- **Frontend:** Next.js 14 (App Router), React 18, TypeScript 5, Tailwind CSS 3, Lucide React (Light/Dark theme + TH/EN language toggle)
- **Backend:** Next.js Route Handlers, `jose` (HS256 HTTP-only JWT cookies), `bcryptjs` (password & folder PIN hashing)
- **Database & ORM:** PostgreSQL 16 + Prisma ORM 5.22 (`prisma/schema.prisma`, versioned SQL migrations in `prisma/migrations/`)
- **Testing & CI/CD:** Vitest 2 (unit + PostgreSQL 16 integration suites), GitHub Actions (`CI & Docker Build` + `Deploy demo`), Multi-stage Docker (`node:24-alpine`, non-root `USER node`), Google Cloud Run & Cloud SQL

---

## 3. Prerequisites

- **Node.js** `20+` (CI and Docker use `Node 24`) and `npm`
- **Docker** & **Docker Compose** (recommended for running PostgreSQL 16 locally and reproducing production builds)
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

1. Start PostgreSQL 16 (e.g., `docker compose up -d db`).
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

## 6. Build, Typecheck & Automated Verification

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
  tests/f07-envelope-helpers.test.ts \
  tests/f08-transfer-helpers.test.ts \
  tests/f09-jar-predictor.test.ts \
  tests/f09-pin-batch-helpers.test.ts \
  tests/f12-fiscal-helpers.test.ts
```

### Full Test Suite (Unit + PostgreSQL 16 Integration)

With a running PostgreSQL 16 database configured in `DATABASE_URL`:

```bash
npx prisma migrate deploy
npm test
```

GitHub Actions (`.github/workflows/ci-docker.yml`) runs this exact full PostgreSQL 16 test suite (`20 test files / 140 tests`), `npx tsc --noEmit`, `npm run build`, and multi-stage Docker build on every pull request and push to `staging` or `main`.

---

## 7. Cloud Run Deployment & Rollback Overview

- **Automatic CD (`main` branch):** Merging a verified Release PR (`staging -> main`) triggers `.github/workflows/deploy.yml`, which builds and pushes the immutable container image to Artifact Registry, runs the Cloud Run migration Job (`npx prisma migrate deploy` + `prisma/seed.ts`), deploys the new Cloud Run service revision (`sb1c2a258`), and executes live smoke checks against `/api/health` and `/api/ready`.
- **Safe Rollback:** Each major milestone is marked with an immutable Git tag on `main` (`v1.0.0-sprint1`, `v2.0.0-sprint2`, and `v2.1.0-deliverable2-rc`). To roll back instantly without rebuilding, route 100% of Cloud Run traffic back to the prior healthy revision via `gcloud run services update-traffic` (and avoid destructive down-migrations on Cloud SQL).

---

## 8. Key Documentation Index

- `docs/srs.md` — Software Requirements Specification (`FR-01..FR-12`, `BR-01..BR-10`, `NFR-01..NFR-05`)
- `docs/features.md` — Feature Catalog & Status Ledger
- `docs/system-sds.md` — System Architecture, Full 8-Model ERD, Bidirectional RBAC Matrix & Sequence Diagrams
- `docs/traceability.md` — 7-Column Requirement-to-Test-to-Commit Traceability Matrix
- `docs/sprints/plan.md` — Sprint Plan & Delivery Roadmap
- `docs/sprints/sprint-2/contracts.md` — Sprint 2 Contracts (`v3.0`, `F-07..F-09b`, `AC-16..AC-24`, `TEST-16..TEST-24`)
- `docs/sprints/sprint-3/contracts.md` — Sprint 3 Contracts (`v4.0`, `F-10..F-12`, `AC-25..AC-33`, `TEST-25..TEST-33`) & Remaining-Work Plan
