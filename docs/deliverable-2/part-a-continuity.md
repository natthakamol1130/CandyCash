# Deliverable 2 — Part A: Sprint 1 Continuity & Change Status (`docs/deliverable-2/part-a-continuity.md`)

**Product:** CandyCash — Smart Personal Money & Expense Logging System  
**Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)  
**Deliverable:** Project Deliverable 2 — Part A (5 Points)  
**Team:** `maimuu` (Section 1, GCP Prefix: `sb1c2a258`)  
**Author:** นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์ (`67070505227`, `@Suprawi5227`) | **Reviewer:** นางสาว ณัฏฐกมล มอญปาน (`67070505215`, `@natthakamol1130`)  
**Repository:** `https://github.com/natthakamol1130/CandyCash`  
**Live Deployment URL:** `https://sb1c2a258-4d7hbszvwq-as.a.run.app`

---

## A.1 Accepted Sprint 1 Baseline & Continuity Release Chain

| Milestone / Stage | Git Tag / Release Label | Commit SHA | PR / CI Reference | Cloud Run / Deployment Proof | Verification Summary |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Original Accepted Sprint 1** | `v1.0.0-sprint1` *(Git Tag)* | `5c484bb` (`5c484bb54736c87223f7a25df1bb7d9cd0f51a8b`) | Sprint 1 Release (`F-01..F-06`) | Local / Pre-Cloud | 52/52 Vitest (`TEST-01..TEST-12`), TDD Red→Green, Pair Review |
| **Lab 5 Cloud Baseline** | `v1.2.1-lab5-seed-fix` *(Release label on `main` commit)* | `486b210` (`486b210e592e61e680c5ba9a89b8311a4c90b0f6`) | PR `#35`, `#36` | `sb1c2a258-00006-fpl` | Cloud SQL PostgreSQL 16 + WIF CI/CD + Smoke tests PASS |
| **Lab 6 UAT Accepted Baseline** | `v1.2.2-lab6-uat-fixes` *(Release label on `main` commit)* | `8d3a43f` (`8d3a43f24a88c4ad1ba2432a267c3a53c0ba07e2`) | PR `#47`, `#48` | `sb1c2a258-00007-zz8` | 7/7 Partner UAT defects (`#40..#46`) resolved; Independent Retest **ACCEPTED** by Team กลุ่มครีมสุ (73/73 CI tests) |
| **Lab 7 Maintained Baseline** | `v1.3.0-lab7-lifecycle-maintenance` *(Release label on `main` commit)* | `7a982b1` (`7a982b1a9facc55cf1580144ceedd1bc9ad61955`) | PR `#50`, `#51`, `#52` / CI `46273813321` | `sb1c2a258-00008-dl2` (Deploy `46274303424`) | `CR-L7-01` (`BR-05a`, `BR-05b`, `BR-06`) via RED→GREEN; **84/84** CI tests PASS |
| **Sprint 2 Accepted Release** | **`v2.0.0-sprint2`** *(Git Tag)* | **`1d421bd`** (`1d421bd80a502607a3704451065fb38d0f89fca2`) | PR `#60`–`#66` / CI `46301597978` | Cloud Run `sb1c2a258` (Deploy `46301993351` **PASS**) | All Sprint 2 features (`F-07..F-09`) + `POL-01..POL-06` complete; **18 test files / 134/134** PostgreSQL 16 CI tests PASS (0 failed, 0 skipped) |
| **Deliverable 2 Integrated RC** | `v2.1.0-deliverable2-rc` *(Target Git Tag)* | `staging` integrated at `11f9359` (Final `main` SHA upon Release PR merge) | PR `#67`, `#68`, `#69` / CI `46304208115` | *(Final Cloud Run revision upon Release PR merge)* | Integrates Sprint 1 + Sprint 2 + Sprint 3 `F-12` (`BR-08`); **20 test files / 140/140** PostgreSQL 16 CI tests PASS (0 failed, 0 skipped) |

---

## A.2 Sprint 1 Critical Domain Journey Continuity Matrix

| Continuity Check | Linked Feature / Rule | Automated Regression Suite (PostgreSQL 16 CI) | Status on `v2.0.0-sprint2` (`1d421bd`) | Preserved Invariants |
| :--- | :--- | :--- | :---: | :--- |
| **1. Auth & Bidirectional RBAC** | `F-01`, `BR-03`, `NFR-01`, `NFR-03` | `tests/f01-auth.test.ts`, `tests/s2-foundation.test.ts` | **PASS** | `HttpOnly` JWT cookie; Guest `401`; `ADMIN -> 403` across all 8 personal prefixes; `USER -> 403` on `/api/admin/*` |
| **2. Custom Folders & Archive Guard** | `F-02`, `BR-01`, `BR-06` | `tests/f02-wallets.test.ts`, `tests/f09-pin-batch-archive.test.ts` | **PASS** | `initialBalance >= 0`; `confirmed: true` archive; archived wallet blocks new tx & cancel; `pinHash` never exposed |
| **3. Atomic Income/Expense & Overdraft** | `F-03`, `BR-01`, `BR-02`, `NFR-02` | `tests/f03-transactions.test.ts`, `tests/f07-envelopes.test.ts` | **PASS** | Atomic `prisma.$transaction` balance math; concurrent `Promise.all` overdraft `422 INSUFFICIENT_BALANCE` remains hard stop even with `overBudgetConfirmed: true` |
| **4. Double-Check Move/Cancel & 7-Day Cutoff** | `F-04`, `BR-04`, `BR-05a`, `BR-06` | `tests/f04-move-cancel.test.ts`, `tests/l7-lifecycle-policy.test.ts`, `tests/f08-transfer.test.ts` | **PASS** | Two-way move balance check; `422 CANCELLATION_WINDOW_EXPIRED` (>7d); `400 WALLET_ARCHIVED`; single-leg transfer guard `400` |
| **5. Trash History & 7-Day Restore** | `F-05`, `BR-05`, `BR-05b` | `tests/f05-trash.test.ts`, `tests/l7-lifecycle-policy.test.ts` | **PASS** | Cancelled entries listed in Trash; restore reverses balance within 7d; >7d rejected `422 RESTORE_WINDOW_EXPIRED` |
| **6. Daily Safe-to-Spend & Admin Catalog** | `F-06`, `BR-03`, `BR-07` | `tests/f06-safe-to-spend-admin.test.ts`, `tests/l6-uat-regressions.test.ts` | **PASS** | `spentThisMonth` & `dailySafeToSpend` exclude `TRANSFER_*` and `SAVINGS_ALLOCATION` (`BR-07`); Admin CRUD + `409 CATEGORY_IN_USE` safe delete |

---

## A.3 Complete Change & Defect Register (7 Columns — Labs 5–7 & Sprint 2)

| ID | Source | Affected Req / Feature | Accepted Decision | Resolved / Remaining Status | Fix / Change Release | Re-test Outcome |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **L5-CHG-01** | Lab 5 Deployment (`PR #30`) | `NFR-05`, Cloud Run Migrate Job | Bind GCP Secret Manager secrets to `sb1c2a258-migrate` job before updating Cloud Run service | **Resolved** | `v1.2.0` (PR `#30`, `#31`, `47b4c31`) | **PASS** — Deploy `45066805664` & `/api/ready` `200 db=connected` |
| **L5-CHG-02** | Lab 5 Deployment (`PR #35`) | `F-01`, `NFR-03`, Seed Upsert | Update admin & demo password hashes on non-destructive seed upsert | **Resolved** *(hardened in `POL-01`)* | `v1.2.1-lab5-seed-fix` (PR `#35`, `#36`, `486b210`) | **PASS** — Cloud Run `sb1c2a258-00006-fpl` verified; env hardening completed in `POL-01` |
| **DEFECT-01** (`#40`) | Lab 6 Partner UAT (กลุ่มครีมสุ) | `F-06` Daily Safe-to-Spend | Add TH/EN visual confirmation banner when user saves monthly budget target | **Resolved** | `v1.2.2-lab6-uat-fixes` (PR `#47`, `#48`, `8d3a43f`) | **PASS** — `tests/l6-uat-regressions.test.ts` + Partner UAT **ACCEPTED** (`sb1c2a258-00007-zz8`) |
| **DEFECT-02** (`#41`) | Lab 6 Partner UAT (กลุ่มครีมสุ) | `F-01`, `F-02`, `F-03`, `F-06` | Localize `USER`/`ADMIN` role badges, `INCOME`/`EXPENSE` badges, and bilingual labels in Thai mode | **Resolved** | `v1.2.2-lab6-uat-fixes` (PR `#47`, `#48`, `8d3a43f`) | **PASS** — Automated regression + Partner UAT **ACCEPTED** |
| **DEFECT-03** (`#42`) | Lab 6 Partner UAT (`UAT-11`) | `F-03`, `BR-01` | Reset `txCategoryId` when toggling `EXPENSE <-> INCOME` tabs and show validation error inside Record Entry modal | **Resolved** | `v1.2.2-lab6-uat-fixes` (PR `#47`, `#48`, `8d3a43f`) | **PASS** — Automated regression + Partner UAT **ACCEPTED** |
| **DEFECT-04** (`#43`) | Lab 6 Partner UAT (`UAT-12`) | `F-04`, `F-05`, `BR-04`, `BR-05` | Detect projected negative balance in Move/Cancel/Restore modals, disable confirm button, and render in-modal error | **Resolved** *(extended in `POL-05`)* | `v1.2.2-lab6-uat-fixes` (PR `#47`, `#48`, `8d3a43f`) | **PASS** — Automated regression + Partner UAT **ACCEPTED** |
| **DEFECT-05** (`#44`) | Lab 6 Partner UAT (`UAT-10`) | `F-06` Admin System Categories | Reject duplicate system category `(name, type)` case-insensitively with `409 CATEGORY_ALREADY_EXISTS` | **Resolved** | `v1.2.2-lab6-uat-fixes` (PR `#47`, `#48`, `8d3a43f`) | **PASS** — `tests/f06-safe-to-spend-admin.test.ts` + Partner UAT **ACCEPTED** |
| **DEFECT-06** (`#45`) | Lab 6 Partner UAT (`UAT-14`) | `F-06` Admin Dark Mode & Templates | Apply dark-mode card styling on all Admin cards, show `recommendedMonthlyBudget`, and reject duplicate template name with `409 TEMPLATE_ALREADY_EXISTS` | **Resolved** | `v1.2.2-lab6-uat-fixes` (PR `#47`, `#48`, `8d3a43f`) | **PASS** — Automated regression + Partner UAT **ACCEPTED** |
| **DEFECT-07** (`#46`) | Lab 6 Partner UAT (`UAT-13`) | `F-02`, `F-03`, `BR-06` | Reconcile `txWalletId` when selected wallet is archived so forms never submit against an archived wallet | **Resolved** | `v1.2.2-lab6-uat-fixes` (PR `#47`, `#48`, `8d3a43f`) | **PASS** — `tests/l6-dashboard-helpers.test.ts` + Partner UAT **ACCEPTED** |
| **CR-L7-01** (`#49`) | Lab 7 Maintenance Review | `F-02`, `F-04`, `F-05`, `BR-05a`, `BR-05b`, `BR-06` | Enforce 7-day (168h) Cancel/Restore cutoff (`422`) and block cancelling entries in archived wallets (`400 WALLET_ARCHIVED`); zero DB migration | **Resolved** | `v1.3.0-lab7-lifecycle-maintenance` (PR `#50`–`#52`, `7a982b1`) | **PASS** — 11/11 lifecycle tests + 84/84 CI + Live Cloud Run (`sb1c2a258-00008-dl2`) |
| **POL-01** (`#53`) | Sprint 2 Code Audit (`NFR-05`) | `F-01`, `NFR-05`, `prisma/seed.ts` | Fix `bcrypt.hash()` to use resolved `ADMIN_PASSWORD`/`DEMO_USER_PASSWORD` env vars, add production fail-fast, and seed idempotent Sprint 2 demo envelopes/jars | **Resolved** | `v2.0.0-sprint2` (PR `#61`, `#66`, `0136bd7` → `1d421bd`) | **PASS** — CI Run `46291637204` + CI Run `46301597978` + Deploy Run `46301993351` (`sb1c2a258-migrate` **PASS**) |
| **POL-02** (`#55`) | Lab 7 Tech Debt Register | `F-04`, `BR-06`, Cancel Modal | Inspect `Boolean(cancelTarget.wallet?.isArchived \|\| sourceW?.isArchived)` in Cancel Modal so archived-wallet warning always renders | **Resolved** | `v2.0.0-sprint2` (PR `#62`, `#66`, `cf84bfe` → `1d421bd`) | **PASS** — CI Run `46293450414` + CI Run `46301597978` (134/134 PASS) + Deploy Run `46301993351` |
| **POL-03** (`#54`) | Lab 6 Peer Review Notes | `F-06` Admin Console & `BR-03` | Resolve `fetchSession()` role before firing user-only APIs on dashboard mount (eliminates browser console `403` noise while keeping backend `403` guards intact) | **Resolved** | `v2.0.0-sprint2` (PR `#63`, `#66`, `70631b2` → `1d421bd`) | **PASS** — `tests/f07-envelope-helpers.test.ts` + CI Run `46296253724` + CI Run `46301597978` + Deploy Run `46301993351` |
| **POL-04** (`#54`) | Lab 6 Peer Review Notes | `F-06` Admin Console & `F-07` | Support custom template ratios (`needs+wants+savings=100`), success toast, `Active` badge, recommended budget in User dropdown, TH/EN labels, and safe delete (`409 CORE_CATEGORY_PROTECTED` / `409 CATEGORY_IN_USE`) | **Resolved** | `v2.0.0-sprint2` (PR `#63`, `#66`, `70631b2` → `1d421bd`) | **PASS** — `tests/f07-envelopes.test.ts` + CI Run `46296253724` + CI Run `46301597978` + Deploy Run `46301993351` |
| **POL-05 / POL-06** (`#57`) | Lab 6 Peer Review & Lab 7 Debt | `F-02`, `F-03`, `F-04` | Disable Record Entry submit when amount is blank/`<= 0`, translate wallet types in Thai mode, and add `transactionDate` picker for backdated entries | **Resolved** | `v2.0.0-sprint2` (PR `#65`, `#66`, `44c97bc` → `1d421bd`) | **PASS** — `tests/f09-pin-batch-helpers.test.ts` + CI Run `46300657005` + CI Run `46301597978` + Deploy Run `46301993351` |
| **TD-01..TD-05** | Lab 7 & Sprint 2 Debt Audit | `NFR-04`, `NFR-05`, CD Smoke, Precision | Tracked bounded items: local Docker test runner doc (`TD-01`), shared route validators & OpenAPI summary (`TD-02`/`TD-03`), `SMOKE_EMAIL`/`SMOKE_PASSWORD` CD secret, `Float -> Decimal(12,2)` note (`TD-04`/`TD-05`) | **Remaining (Planned)** | Target: Final Release `v3.0.0` (12–13 Dec 2026) | Planned — explicitly tracked in Part C Remaining-Work Plan |

---

## A.4 Approved Baseline Revisions & Rationale

1. **Retention of Seeded `USER`/`ADMIN` Accounts (No Public Sign-Up in Deliverable 2):**
   - *Rationale:* Retains `F-01` seeded accounts (`bcrypt` + `HttpOnly` JWT Cookie) without adding public registration so team capacity stays focused on core financial domain workflows (`F-07..F-09`, `F-12`) and rigorous ACID/concurrency/RBAC verification.
2. **7-Day Transaction Lifecycle Cutoff & Archived-Wallet Cancel Lock (`CR-L7-01`, `BR-05a`, `BR-05b`, `BR-06`):**
   - *Rationale:* Prevents unbounded historical edits from skewing past monthly reports and prevents orphaned Trash records belonging to archived folders; approved internally under Lab 7 course guidance and released as `v1.3.0-lab7-lifecycle-maintenance`.
3. **Expansion of `F-09` with PIN-Locked Folders (`BR-09`) & Multi-Select Batch Archive + Reversible Unarchive (`BR-10`):**
   - *Rationale:* Strengthens spending self-control (blocking impulsive outflows while permitting inflows) and ensures multi-folder archival is double-checked, atomic all-or-nothing, and reversible without bypassing PIN lock (`isLocked` preserved on `unarchive`).
4. **API-Level Uniqueness on `Category` & `BudgetTemplate` (Zero-Downtime Cloud SQL Guard):**
   - *Rationale:* Production Cloud SQL retains legacy UAT duplicate rows from Lab 6; adding DB-level `@@unique` on `Category`/`BudgetTemplate` would break `prisma migrate deploy`. Instead, DB `@@unique([userId, categoryId])` is enforced on `BudgetEnvelope`, while `Category`/`BudgetTemplate` enforce case-insensitive API `409` checks plus `409 CATEGORY_IN_USE` safe deletion.
5. **PostgreSQL Monetary Column Compatibility (`Float` vs. `DECIMAL(12,2)`):**
   - *Rationale:* Existing Sprint 1 Cloud SQL columns use PostgreSQL `DOUBLE PRECISION` (`Float` in Prisma). Sprint 2–3 retain column compatibility to avoid destructive casting on live Cloud SQL while strictly enforcing 2-decimal precision validation (`BR-01`) and `Number(val.toFixed(2))` rounding at every service boundary (transparently logged in Part D).
