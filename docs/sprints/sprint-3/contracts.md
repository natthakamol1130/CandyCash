# Sprint 3 Engineering Contracts, AC, STS & Controlled Remaining-Work Plan — CandyCash (`docs/sprints/sprint-3/contracts.md`)

**Product:** CandyCash — Smart Personal Money & Expense Logging System  
**Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)  
**Deliverable:** Project Deliverable 2 — Part C (Sprint 3 Contracts & Working Progress, 15 Points)  
**Team:** `maimuu` (Section 1, GCP Prefix: `sb1c2a258`)  
**Authors & Reviewers:** นางสาว ณัฏฐกมล มอญปาน (`67070505215`, `@natthakamol1130`) & นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์ (`67070505227`, `@Suprawi5227`)  
**Contract Version:** `v4.0` (Pre-Implementation Baseline for Sprint 3 — Must be reviewed and merged to `staging` BEFORE `F-12` code commit)  
**Prior Sprint Baseline:** `v2.0.0-sprint2` (Commit `1d421bd80a502607a3704451065fb38d0f89fca2`, PR `#66`, `F-01..F-09` complete, `AC-01..AC-24` / `TEST-01..TEST-24`, `18 test files / 134 tests passing`)  
**Deliverable 2 Release Candidate Target:** `v2.1.0-deliverable2-rc` (`F-12` implemented & tested; `F-10` & `F-11` specified & planned for bounded completion by 13 December 2026)

---

## 1. Engineering Contract Version History & Honest Status Classification

| Version | Date | Author / Reviewer | Summary of Specification Changes & Justification |
| :--- | :--- | :--- | :--- |
| `v1.0 - v2.1` | 2026-11-01 to 2026-11-29 | Both Team Members | Sprint 1 (`F-01..F-06`) & Lab 7 Lifecycle Maintenance (`CR-L7-01`, `AC-01..AC-15`, `TEST-01..TEST-15`). |
| `v3.0` | 2026-11-29 | Both Team Members | Sprint 2 Core Expansion (`F-07..F-09`, `AC-16..AC-24`, `TEST-16..TEST-24`, `POL-01..POL-06`). Released on `main` as `v2.0.0-sprint2` (`PR #66`, Commit `1d421bd8`, `134/134` tests green). |
| **`v4.0`** | **2026-11-29** | **`@Suprawi5227` & `@natthakamol1130`** | **Sprint 3 Baseline Specification & Checkpoint Progress:** Defines full UI/API/Data contracts, `AC-25..AC-33`, and `TEST-25..TEST-33` for **`F-10`** (Recurring Bills & Due Reminder), **`F-11`** (Financial Analytics Dashboard & CSV Export), and **`F-12`** (Fiscal Month-End Closing Lock & Admin Unlock `BR-08`). For Deliverable 2, **`F-12` is selected for full implementation, cross-feature regression testing, and deployment**, while `F-10`, `F-11`, and `NFR-04` benchmark remain explicitly **Planned** under a controlled post-exam schedule finishing by 13 December 2026. |

### 1.1 Sprint 3 Feature Status Matrix (5-Level Rubric Classification)

 Status definitions strictly follow Deliverable 2 Section 3.3: **`Planned`** (contracted, code not started) | **`In Progress`** (partial code, not yet passing all AC) | **`Implemented`** (code complete, awaiting full verification) | **`Tested`** (all automated AC tests executed & passing) | **`Accepted`** (teammate-reviewed PR merged & deployed on `main`).

| Feature ID | GitHub Issue | Feature Name | Primary Owner | Reviewer | Checkpoint Target Status (29 Nov) | Final Release Target (13 Dec) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`F-10`** | **#58** | Recurring Bills & Monthly Due Reminder (`FR-10`) | `@Suprawi5227` | `@natthakamol1130` | **`Planned`** (Contract, AC-25..27 & STS TEST-25..27 complete; 0 code executed) | **`Accepted`** (`v3.0.0`, 12 Dec 2026) |
| **`F-11`** | **#58** | Financial Analytics Dashboard & CSV Export (`FR-11`, `NFR-04`) | `@Suprawi5227` | `@natthakamol1130` | **`Planned`** (Contract, AC-28..30 & STS TEST-28..30 complete; 0 code executed) | **`Accepted`** (`v3.0.0`, 12 Dec 2026) |
| **`F-12`** | **#59** | Fiscal Month-End Closing Lock & Admin Unlock (`FR-12`, `BR-08`, `BR-03`) | `@natthakamol1130` | `@Suprawi5227` | **`Accepted`** (Implemented, `TEST-31..33` passing on PG16, reviewed & deployed in `v2.1.0-deliverable2-rc`) | **`Accepted`** (Retained & regression-checked in `v3.0.0`) |

---

## 2. Feature Contract: `F-10` — Recurring Bills & Monthly Due Reminder (Status at Checkpoint: `Planned`)

- **Contract Author:** `@Suprawi5227` | **Reviewer:** `@natthakamol1130`
- **Linked Requirements:** `FR-10`, `BR-01`, `BR-02`, `BR-03`, `BR-08`, `BR-09`, `NFR-01`, `NFR-02`
- **Dependencies:** `F-02` (Wallets), `F-03` (Atomic Expense Logging), `F-12` (`BR-08` Closed Period Guard)

### 2.1 Feature SDS & Layer Definitions (`F-10`)

| Layer | Specification |
| :--- | :--- |
| **UI Layer** | Planned component `src/components/RecurringBillsPanel.tsx`: (1) Bill template list showing title, amount, category, default wallet, due day (`1..31`), and reminder badge (`Due Soon <= 3 days` amber, `Overdue` red, `Paid This Month` green); (2) Create / Edit / Pause / Delete Recurring Bill modal; (3) One-click **"Mark Paid & Post Expense"** Double-Check modal (`confirmed: true`) that creates a real `EXPENSE` transaction in the selected wallet and records `lastPaidMonth = 'YYYY-MM'`. |
| **API Layer** | Planned routes: `GET /api/recurring-bills`, `POST /api/recurring-bills`, `PATCH /api/recurring-bills/:id`, `DELETE /api/recurring-bills/:id`, and `POST /api/recurring-bills/:id/pay`. |
| **Data Layer** | Planned Prisma model `RecurringBill`: `id UUID PK`, `userId UUID FK`, `walletId UUID FK`, `categoryId UUID FK`, `title String`, `amount Float (> 0)`, `dueDayOfMonth Int (1..31)`, `remindDaysBefore Int @default(3)`, `isActive Boolean @default(true)`, `lastPaidPeriod String? ("YYYY-MM")`, `createdAt`, `updatedAt`. Index on `(userId, isActive)`. |

### 2.2 API, Validation, Boundary & Permission Rules (`F-10`)
- **`GET /api/recurring-bills` (`USER` only; `401` guest, `403` `ADMIN`):** Computes due status relative to current date (`PAID`, `UPCOMING`, `DUE_SOON`, `OVERDUE`; months with fewer than 31 days clamp `dueDayOfMonth` to last day of month, e.g., `31 -> 28/29 Feb` or `30 Nov`).
- **`POST /api/recurring-bills` (`USER` only):** Validates `amount > 0` (`400 INVALID_AMOUNT`), `dueDayOfMonth` integer `1..31` (`400 INVALID_DUE_DAY`), `category.type === 'EXPENSE'` (`422 INVALID_BILL_CATEGORY`), and wallet ownership (`403 FORBIDDEN`).
- **`POST /api/recurring-bills/:id/pay` (`USER` owner only):**
  - Requires `{ "confirmed": true, "walletId"?: "uuid", "pin"?: "1234", "overBudgetConfirmed"?: boolean }`.
  - Rejects duplicate payment for the same `YYYY-MM` period with `409 BILL_ALREADY_PAID_THIS_PERIOD`.
  - Delegates atomically to expense creation rules: enforces `BR-02` (`422 INSUFFICIENT_BALANCE`), `BR-06` (`400 WALLET_ARCHIVED`), `BR-08` (`422 PERIOD_CLOSED`), `BR-09` (`403 FOLDER_LOCKED_PIN_REQUIRED`), and `F-07` (`409 OVER_BUDGET_CONFIRMATION_REQUIRED`).

### 2.3 Numbered Acceptance Criteria & DoD (`F-10`)
- **`AC-25` (Recurring Bill CRUD & Due-Day Clamping):** `USER` can create, view, update, pause, and delete recurring `EXPENSE` bills (`dueDayOfMonth 1..31`, clamped on shorter months) with accurate `UPCOMING` / `DUE_SOON` / `OVERDUE` / `PAID` badges; `ADMIN` and cross-user access return `403 FORBIDDEN`.
- **`AC-26` (Atomic Bill Payment & Duplicate-Month Guard):** Confirming `POST /api/recurring-bills/:id/pay` (`confirmed: true`) atomically debits the wallet, creates a linked `EXPENSE` ledger record, and marks `lastPaidPeriod = 'YYYY-MM'`. Paying an already-paid period returns `409 BILL_ALREADY_PAID_THIS_PERIOD`.
- **`AC-27` (Cross-Feature Guard Preservation on Bill Payment):** Paying a recurring bill respects wallet overdraft (`422`), archived wallet (`400`), PIN-locked folder (`403`), over-budget confirmation (`409`), and closed fiscal period (`422 PERIOD_CLOSED`).
- **DoD (`F-10`):** Migration + `tests/f10-recurring-bills.test.ts` (`TEST-25..27`) RED->GREEN + `RecurringBillsPanel.tsx` reviewed & merged by 12 Dec 2026.

---

## 3. Feature Contract: `F-11` — Financial Analytics Dashboard & CSV Export (Status at Checkpoint: `Planned`)

- **Contract Author:** `@Suprawi5227` | **Reviewer:** `@natthakamol1130`
- **Linked Requirements:** `FR-11`, `BR-03`, `BR-07`, `NFR-01`, `NFR-04` (`p95 < 300ms` at 1,000 records)
- **Dependencies:** `F-03` (Transactions), `F-07` (Category Envelopes), `F-08` & `F-09a` (`BR-07` Separation)

### 3.1 Feature SDS & Layer Definitions (`F-11`)

| Layer | Specification & Explicit No-Change Declaration |
| :--- | :--- |
| **UI Layer** | Planned component `src/components/AnalyticsAndExportPanel.tsx`: (1) Month selector (`YYYY-MM`) with Month-over-Month (`MoM`) comparison cards (`Total Income`, `Total Expense`, `Net Cashflow`, `Savings Allocated`, `% delta vs previous month`); (2) Daily cashflow trend chart & category share breakdown; (3) **"Export CSV"** button downloading UTF-8 BOM CSV (`\uFEFF` for Excel Thai compatibility) filtered by date range / wallet / type. |
| **API Layer** | Planned routes: `GET /api/analytics/summary?month=YYYY-MM` and `GET /api/transactions/export?startDate=...&endDate=...&walletId=...` (`Content-Type: text/csv; charset=utf-8`). |
| **Data Layer** | **No new table required.** Add composite database index `@@index([createdById, isCancelled, transactionDate])` on `Transaction` to guarantee `NFR-04` (`p95 < 300ms` across 1,000 records). |

### 3.2 API, CSV Injection Safety & Permission Rules (`F-11`)
- **`GET /api/analytics/summary` (`USER` only; `401` / `403` for `ADMIN`):**
  - Aggregates non-cancelled records for target month `M` and prior month `M-1`:
    - `totalIncome` (`type === 'INCOME'`), `totalExpense` (`type === 'EXPENSE'`), `totalSavingsAllocated` (`type === 'SAVINGS_ALLOCATION'`), `totalTransferred` (`type === 'TRANSFER_OUT'`).
    - Strictly enforces `BR-07`: `TRANSFER_OUT`/`TRANSFER_IN` and `SAVINGS_ALLOCATION` are excluded from `totalExpense` and `expenseChangePercent`.
    - Returns daily series `[{ date: "YYYY-MM-DD", income, expense }]` and `previousMonthComparison` (`deltaAmount`, `deltaPercent`, `null` if prior month is `0`).
- **`GET /api/transactions/export` (`USER` only; `401` / `403` for `ADMIN`):**
  - Streams only `createdById === session.userId` rows (`BR-03`).
  - Prepends UTF-8 BOM (`\uFEFF`) so Thai text renders cleanly in Microsoft Excel.
  - Neutralizes CSV formula injection: any `note`, `wallet.name`, or `category.name` starting with `=`, `+`, `-`, or `@` is prefixed with a single quote `'` and properly RFC-4180 quoted.

### 3.3 Numbered Acceptance Criteria & DoD (`F-11`)
- **`AC-28` (Monthly Cashflow & Month-over-Month Analytics with `BR-07`):** `GET /api/analytics/summary` returns accurate daily series, category shares, and MoM deltas for `USER` while excluding cancelled rows, transfers, and savings allocations from expenses (`BR-07`). `ADMIN` requests return `403 FORBIDDEN`.
- **`AC-29` (UTF-8 CSV Export, Ownership Isolation & Formula Sanitization):** `GET /api/transactions/export` returns valid RFC-4180 UTF-8 BOM CSV containing strictly the caller's own filtered records, escaping dangerous leading formula characters (`=`, `+`, `-`, `@`), and rejecting `ADMIN` or cross-user wallet filters (`403`).
- **`AC-30` (`NFR-04` Latency Target `p95 < 300ms`):** Automated benchmark seeding 1,000 synthetic transactions for one user verifies `p95 < 300ms` on both `GET /api/transactions` and `GET /api/analytics/summary`.
- **DoD (`F-11`):** Composite DB index + `tests/f11-analytics-export.test.ts` (`TEST-28..30`) RED->GREEN + benchmark script + UI reviewed & merged by 12 Dec 2026.

---

## 4. Feature Contract: `F-12` — Fiscal Month-End Closing Lock & Admin Unlock Recovery (Status Target at Checkpoint: `Accepted`)

- **Primary Author:** `@natthakamol1130` (นางสาว ณัฏฐกมล มอญปาน)
- **Reviewer:** `@Suprawi5227` (นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์)
- **Linked Requirements:** `FR-12`, `BR-03` (Admin Privacy Isolation), `BR-08` (Closed Fiscal Period Immutability), `NFR-01`, `NFR-02`, `NFR-05`
- **Dependencies:** `F-01` (Auth/RBAC), `F-03` (Add), `F-04` (Move/Cancel), `F-05` (Restore), `F-08` (Transfer), `F-09a` (Savings Allocation)

### 4.1 Feature SDS & Cross-Feature State Machine (`F-12`)

```mermaid
stateDiagram-v2
    [*] --> OPEN : Default for any (userId, year, month)
    OPEN --> CLOSED : POST /api/fiscal-periods/close (USER confirmed=true)
    CLOSED --> REJECTED_422 : Any Add / Move / Cancel / Restore / Transfer / Allocate in that month -> 422 PERIOD_CLOSED (BR-08)
    CLOSED --> UNLOCK_REQUESTED : POST /api/fiscal-periods/:id/request-unlock (USER supplies reason; Period STILL locked!)
    UNLOCK_REQUESTED --> REJECTED_422 : Mutations in month STILL blocked -> 422 PERIOD_CLOSED
    UNLOCK_REQUESTED --> OPEN : POST /api/admin/fiscal-periods/:id/unlock (ADMIN approves; zero wallet/tx leak per BR-03)
```

```mermaid
sequenceDiagram
    autonumber
    actor User as Authenticated USER
    actor Admin as System ADMIN
    participant UI as FiscalPeriodPanel / Admin Console
    participant API as Fiscal & Ledger APIs
    participant Policy as assertFiscalPeriodOpen (fiscal-policy.ts)
    participant DB as PostgreSQL (Prisma)

    User->>API: POST /api/fiscal-periods/close { year: 2026, month: 11, confirmed: true }
    API->>DB: Upsert FiscalPeriod(userId, 2026, 11) status="CLOSED"
    API-->>User: 200 OK (Period 2026-11 CLOSED)

    User->>API: POST /api/transactions (or Move / Cancel / Restore / Transfer in 2026-11)
    API->>Policy: assertFiscalPeriodOpen(tx, userId, targetDate)
    Policy->>DB: Check FiscalPeriod(userId, 2026, 11)
    DB-->>Policy: status = "CLOSED"
    Policy-->>API: Throw 422 PERIOD_CLOSED
    API-->>User: 422 Unprocessable Entity { code: "PERIOD_CLOSED" }

    User->>API: POST /api/fiscal-periods/:id/request-unlock { reason: "ลืมคีย์ใบเสร็จค่าไฟ" }
    API->>DB: Update status="UNLOCK_REQUESTED", unlockReason
    API-->>User: 200 OK

    Admin->>API: GET /api/admin/fiscal-periods/requests
    API->>DB: Select ONLY period metadata + user email/fullName (NO wallets, NO balances, NO transactions - BR-03)
    API-->>Admin: 200 OK [ { id, userEmail, year: 2026, month: 11, unlockReason, status } ]
    Admin->>API: POST /api/admin/fiscal-periods/:id/unlock { confirmed: true }
    API->>DB: Update status="OPEN", unlockedByAdminId=admin.id, unlockedAt=now()
    API-->>Admin: 200 OK (Period reopened for USER)
```

### 4.2 Layer Definitions (`F-12`)

| Layer | Specification & Explicit No-Change Declaration |
| :--- | :--- |
| **UI Layer** | Create `src/components/FiscalPeriodPanel.tsx` for `USER` (select `YYYY-MM`, view `OPEN` / `CLOSED` / `UNLOCK_REQUESTED` badge, Double-Check **"Close Month-End / ปิดงวดบัญชีสิ้นเดือน"** modal, and **"Request Admin Unlock / ขอปลดล็อกงวด"** modal with reason input). Extend Admin Console with a privacy-safe **"Fiscal Period Unlock Requests"** card allowing `ADMIN` to approve unlock requests without viewing any user financial figures (`BR-03`). |
| **API Layer** | New `USER` routes: `GET /api/fiscal-periods`, `POST /api/fiscal-periods/close`, `POST /api/fiscal-periods/:id/request-unlock`. New `ADMIN` routes: `GET /api/admin/fiscal-periods/requests`, `POST /api/admin/fiscal-periods/:id/unlock`. Shared policy helper `src/lib/fiscal-policy.ts` (`assertFiscalPeriodOpen`) wired into `createTransaction` (`F-03`), `moveTransaction` (`F-04`), `cancelTransaction` (`F-04`), `restoreTransaction` (`F-05`), `createTransfer` (`F-08`), and `allocateToJar` (`F-09a`). |
| **Data Layer** | New Prisma model `FiscalPeriod`:<br>`id String @id @default(uuid())`, `userId String`, `year Int`, `month Int`, `status String @default("OPEN")` (`"OPEN" \| "CLOSED" \| "UNLOCK_REQUESTED"`), `closedAt DateTime?`, `unlockReason String?`, `unlockRequestedAt DateTime?`, `unlockedAt DateTime?`, `unlockedByAdminId String?`, `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt`, with `@@unique([userId, year, month])` and FK `user User @relation(...)`. |

### 4.3 API Contracts, Validation & Permission Rules (`F-12`)

#### `GET /api/fiscal-periods` (`USER` only — `401` / `403` for `ADMIN`)
- Returns the authenticated user's recorded `FiscalPeriod` entries ordered by `year desc, month desc`. Any `(year, month)` without a row is implicitly `OPEN`.

#### `POST /api/fiscal-periods/close` (`USER` only — `401` / `403` for `ADMIN`)
- **Request Body:** `{ "year": 2026, "month": 11, "confirmed": true }`
- **Validation & Errors:**
  - `400 CONFIRMATION_REQUIRED`: `confirmed !== true`.
  - `400 INVALID_FISCAL_PERIOD`: `year < 2000 || year > 2100` or `month < 1 || month > 12` (non-integer).
  - `409 PERIOD_ALREADY_CLOSED`: period status is already `CLOSED` or `UNLOCK_REQUESTED`.
- **Success (`200 OK`):** Upserts `(userId, year, month)` to `status: "CLOSED"`, `closedAt: now()`, clears stale `unlockReason`.

#### `POST /api/fiscal-periods/:id/request-unlock` (`USER` owner only)
- **Request Body:** `{ "reason": "ลืมบันทึกใบเสร็จค่าน้ำเดือนพฤศจิกายน" }`
- **Validation & Errors:**
  - `400 UNLOCK_REASON_REQUIRED`: `reason.trim().length < 3`.
  - `403 FORBIDDEN`: `ADMIN` role or `period.userId !== session.userId`.
  - `404 FISCAL_PERIOD_NOT_FOUND`: invalid `:id`.
  - `409 PERIOD_NOT_CLOSED`: period is currently `OPEN` or already `UNLOCK_REQUESTED`.
- **Success (`200 OK`):** Sets `status: "UNLOCK_REQUESTED"`, `unlockReason`, `unlockRequestedAt: now()`. **Important:** While `UNLOCK_REQUESTED`, the period remains strictly immutable (`422 PERIOD_CLOSED` still enforced until `ADMIN` unlocks!).

#### `GET /api/admin/fiscal-periods/requests` (`ADMIN` only — `401` / `403` for `USER`)
- Returns pending (`UNLOCK_REQUESTED`) and recently resolved requests containing **ONLY**:
  `{ id, year, month, status, closedAt, unlockReason, unlockRequestedAt, unlockedAt, user: { id, email, fullName } }`.
- **Strict `BR-03` Invariant:** Response MUST NOT query or include `wallets`, `balance`, `monthlyBudgetTarget`, `transactions`, `envelopes`, or `savingsJars`.

#### `POST /api/admin/fiscal-periods/:id/unlock` (`ADMIN` only — `401` / `403` for `USER`)
- **Request Body:** `{ "confirmed": true }` (`400 CONFIRMATION_REQUIRED` if omitted).
- **Errors:**
  - `403 FORBIDDEN`: any `USER` attempting to unlock their own or another user's period!
  - `404 FISCAL_PERIOD_NOT_FOUND`.
  - `409 UNLOCK_NOT_REQUESTED`: period status is `OPEN` (or optionally allow `ADMIN` emergency unlock of `CLOSED` / require `UNLOCK_REQUESTED` -> contract requires `status === 'UNLOCK_REQUESTED'` so `ADMIN` only acts upon user request per `FR-12`!).
- **Success (`200 OK`):** Updates `status: "OPEN"`, `unlockedAt: now()`, `unlockedByAdminId: adminSession.userId`.

#### Cross-Feature Immutability Rule (`BR-08` via `assertFiscalPeriodOpen`)
- Derived `(year, month)` uses UTC/Bangkok consistent year-month of `transactionDate` (for `Move`, `Cancel`, `Restore`, checks `txRecord.transactionDate`).
- If `FiscalPeriod` for `(userId, year, month)` has `status !== 'OPEN'` (`'CLOSED'` or `'UNLOCK_REQUESTED'`), immediately throw **`422 Unprocessable Entity`** with code **`PERIOD_CLOSED`** before mutating any wallet or ledger row.

### 4.4 Numbered Acceptance Criteria & DoD (`F-12`)
- **`AC-31` (Month-End Lock & Cross-Feature `BR-08` Enforcement):** Authenticated `USER` can close `(year, month)` with `confirmed: true`. Once `CLOSED` (or `UNLOCK_REQUESTED`), attempting `createTransaction` (`F-03`), `moveTransaction` (`F-04`), `cancelTransaction` (`F-04`), `restoreTransaction` (`F-05`), `createTransfer` (`F-08`), or `allocateToJar` (`F-09a`) dated in that month is rejected with `422 PERIOD_CLOSED`, while transactions in other `OPEN` months continue to work normally.
- **`AC-32` (User Unlock Request & Self-Unlock Prohibition):** `USER` owner can transition a `CLOSED` period to `UNLOCK_REQUESTED` by supplying a non-empty `reason`, cannot access another user's period (`403`), and is strictly forbidden from calling `POST /api/admin/fiscal-periods/:id/unlock` (`403 FORBIDDEN`).
- **`AC-33` (`ADMIN` Privacy-Safe Unlock Recovery — `BR-03` + `FR-12`):** `ADMIN` can list `UNLOCK_REQUESTED` items via `GET /api/admin/fiscal-periods/requests` with zero wallet/balance/transaction fields exposed (`BR-03`), and approve unlock (`confirmed: true`) to reopen the period (`status: "OPEN"`), immediately allowing `USER` to record/modify valid transactions in that month again.
- **DoD (`DoD-F12`):**
  - [x] `FiscalPeriod` Prisma migration (`20261129200000_sprint3_fiscal_period`) committed and passing `prisma migrate deploy` cleanly (PR `#69`, CI Run `46304208115`).
  - [x] `tests/f12-fiscal-lock.test.ts` committed RED (`70b0c32`) first, then passing GREEN (`cfcd6c8`) on PostgreSQL 16 (`TEST-31`, `TEST-32`, `TEST-33`; 20 files / 140/140 PASS).
  - [x] `FiscalPeriodPanel.tsx` and Admin unlock queue implemented in Light/Dark and TH/EN modes and reviewed/merged to `staging` by `@Suprawi5227` (PR `#69`, `88cfbff`).
  - [ ] Deployed on `main` and verified live on Cloud Run in Release Candidate `v2.1.0-deliverable2-rc`.

---

## 5. Software Test Specification (STS — `TEST-25 .. TEST-33`)

| Test ID | Feature | AC | Execution Status (Deliverable 2) | Test Level | Owner | Preconditions & Input | Action | Expected Observable Result |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TEST-25** | `F-10` | `AC-25` | **Planned** (Target: 12 Dec) | API / Unit | `@Suprawi5227` | `user1` logged in; Housing (`EXPENSE`) & Salary (`INCOME`) exist. | Create bill (`dueDayOfMonth: 31`, `1500`); query in Nov (30 days); attempt `INCOME` category; `ADMIN` calls `GET /api/recurring-bills`. | Clamps effective due date to 30 Nov, computes badge; `INCOME` rejected `422`; `ADMIN` rejected `403`. |
| **TEST-26** | `F-10` | `AC-26` | **Planned** (Target: 12 Dec) | API / DB Integration | `@Suprawi5227` | Active bill `1500` unpaid in `2026-12`; Wallet A has `5000`. | 1) `POST /pay` (`confirmed: true`); 2) Repeat `POST /pay` in same month `2026-12`. | 1) `200`, Wallet A = `3500`, `EXPENSE` row created, `lastPaidPeriod = '2026-12'`; 2) `409 BILL_ALREADY_PAID_THIS_PERIOD`. |
| **TEST-27** | `F-10` | `AC-27` | **Planned** (Target: 12 Dec) | Cross-Feature Integration | `@Suprawi5227` | Active bill `1500`; test against low-balance (`500`), PIN-locked wallet, and `CLOSED` period. | Call `POST /recurring-bills/:id/pay` under each condition. | Rejects with `422 INSUFFICIENT_BALANCE`, `403 FOLDER_LOCKED_PIN_REQUIRED`, and `422 PERIOD_CLOSED` respectively. |
| **TEST-28** | `F-11` | `AC-28` | **Planned** (Target: 12 Dec) | API / DB Integration | `@Suprawi5227` | `user1` has Oct Expense `2000`, Nov Income `10000`, Nov Expense `2500`, Nov Transfer `1000`, Nov Jar Allocation `500`. | Call `GET /api/analytics/summary?month=2026-11`; `ADMIN` calls same endpoint. | `totalExpense = 2500` (excludes transfer & jar per `BR-07`), `expenseDeltaPercent = +25.0%`; `ADMIN` gets `403`. |
| **TEST-29** | `F-11` | `AC-29` | **Planned** (Target: 12 Dec) | API / Security Integration | `@Suprawi5227` | `user1` has tx with malicious note `=CMD\|' /C calc'!A0`; `user2` has private tx. | `user1` calls `GET /api/transactions/export`; `ADMIN` calls `/export`. | Starts with UTF-8 BOM, contains only `user1` rows, prefixes `'=CMD...`, rejects `ADMIN` with `403`. |
| **TEST-30** | `F-11` | `AC-30` | **Planned** (Target: 12 Dec) | Performance Benchmark | `@natthakamol1130` | Seed `1,000` transactions for `user1` in PostgreSQL 16. | Run 30 sequential/warmed requests to `/api/transactions` and `/api/analytics/summary`. | Measured `p95 < 300ms` (`NFR-04`). |
| **TEST-31** | `F-12` | `AC-31` | **Executed in D2 (`tests/f12-fiscal-lock.test.ts`)** | Cross-Feature Integration | `@natthakamol1130` | `user1` has Nov (`2026-11`) & Dec (`2026-12`) transactions, active Wallets A/B, and Savings Jar. | 1) Close `2026-11` (`confirmed: true`); 2) Attempt Add, Move, Cancel, Restore, Transfer, and Jar Allocate dated in `2026-11`; 3) Add `EXPENSE` in open `2026-12`. | 1) `200` (`CLOSED`); 2) All 6 operations in `2026-11` rejected with `422 PERIOD_CLOSED` and balances untouched (`BR-08`); 3) `2026-12` succeeds (`201`). |
| **TEST-32** | `F-12` | `AC-32` | **Executed in D2 (`tests/f12-fiscal-lock.test.ts`)** | API / RBAC Integration | `@natthakamol1130` | Period `2026-11` of `user1` is `CLOSED`. | 1) `user1` calls `POST /request-unlock` with empty reason (`400`), then valid reason (`200`); 2) `user1` & `user2` attempt `POST /api/admin/fiscal-periods/:id/unlock`; 3) `user1` attempts `EXPENSE` while `UNLOCK_REQUESTED`. | 1) Transitions to `UNLOCK_REQUESTED`; 2) Both `user1` & `user2` rejected with `403 FORBIDDEN`; 3) Still rejected with `422 PERIOD_CLOSED`. |
| **TEST-33** | `F-12` | `AC-33` | **Executed in D2 (`tests/f12-fiscal-lock.test.ts`)** | Bidirectional Privacy & Recovery | `@natthakamol1130` | `user1` period `2026-11` is `UNLOCK_REQUESTED`. | 1) `ADMIN` calls `GET /api/admin/fiscal-periods/requests`; 2) `ADMIN` calls `POST /api/admin/fiscal-periods/:id/unlock` (`confirmed: true`); 3) `user1` records `EXPENSE` in `2026-11`. | 1) `200` with reason & email ONLY — response JSON contains zero `wallets`/`balance`/`transactions` keys (`BR-03`); 2) `200` (`status: 'OPEN'`); 3) `user1` `EXPENSE` succeeds (`201`). |

---

## 6. Controlled Remaining-Work Plan Through Final Submission (13 December 2026)

> **Final Examination Schedule Constraint (1–11 December 2026):** In accordance with Deliverable 2 Section 3.3, all Sprint 1 (`F-01..F-06`), Sprint 2 (`F-07..F-09`), and core cross-cutting Sprint 3 lock architecture (`F-12`) are completed by **29 November 2026** (10 of 12 baseline features complete = **83.3% feature completion**). During the **1–11 December** examination window, zero heavy architectural changes are scheduled; bounded remaining tasks execute immediately after exams on **11–13 December 2026**.

| Feature or defect | Current status | Remaining action | Owner and target |
| :--- | :--- | :--- | :--- |
| **`F-10` Recurring Bills & Due Reminder** (`FR-10`) | **Planned:** Contract `v4.0` (`AC-25..AC-27`, `TEST-25..TEST-27`) specified in `docs/sprints/sprint-3/contracts.md`; 0 AC implemented at Deliverable 2 checkpoint. | Add `RecurringBill` Prisma migration, implement `recurring-bill-service.ts`, API routes (`/api/recurring-bills/*`), `RecurringBillsPanel.tsx`, and execute TDD `tests/f10-recurring-bills.test.ts` (`TEST-25..27`). | **นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์** (`@Suprawi5227`); Target: **11 Dec 2026 (evening)** |
| **`F-11` Financial Analytics & CSV Export** (`FR-11`) | **Planned:** Contract `v4.0` (`AC-28..AC-29`, `TEST-28..TEST-29`) specified; basic category breakdown exists from `F-06`, MoM analytics & CSV export not yet implemented. | Implement `/api/analytics/summary`, `/api/transactions/export` (UTF-8 BOM + CSV injection guard), `AnalyticsAndExportPanel.tsx`, and execute TDD `tests/f11-analytics-export.test.ts` (`TEST-28..29`). | **นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์** (`@Suprawi5227`); Target: **12 Dec 2026 (14:00)** |
| **`NFR-04` Query Latency Benchmark (`p95 < 300ms`)** | **Planned (`AC-30` / `TEST-30`):** Not yet benchmarked on 1,000-row dataset at Deliverable 2 checkpoint. | Add composite index `@@index([createdById, isCancelled, transactionDate])` on `Transaction`, write `scripts/benchmark-nfr04.ts` (1,000 rows), verify `p95 < 300ms`, and record metrics. | **นางสาว ณัฏฐกมล มอญปาน** (`@natthakamol1130`); Target: **12 Dec 2026 (16:00)** |
| **Technical Debt `TD-02` & `TD-03`** (Validator Consolidation & OpenAPI Docs) | **Partially Addressed:** Lifecycle (`lifecycle-policy.ts`) and Fiscal (`fiscal-policy.ts`) validators extracted; route input schemas & `/api/docs` summary still pending. | Extract shared input validator helpers across Sprint 1–3 routes and publish concise OpenAPI 3.1 JSON summary endpoint. | **นางสาว ณัฏฐกมล มอญปาน** (`@natthakamol1130`); Target: **12 Dec 2026 (20:00)** |
| **Technical Debt `TD-01`, `TD-04`, `TD-05` & Monetary Type Note** | **Tracked / Bounded:** CI already runs real PostgreSQL 16 (`TD-01` mitigated in CI); `Float` 2-decimal rounding verified across all services. | Document local Docker Compose test runner command in `README.md` (`TD-01`), verify index-backed dashboard aggregation (`TD-04`), and document stateless JWT expiry policy (`TD-05`). | **นางสาว ณัฏฐกมล มอญปาน** (`@natthakamol1130`); Target: **12 Dec 2026 (22:00)** |
| **Full 12-Feature UAT Re-Test, Cloud Run Deploy & Final Video (`v3.0.0`)** | **Pending Final Increment:** Depends on `F-10`, `F-11`, and `NFR-04` merging into `staging`. | Execute end-to-end regression (`TEST-01..TEST-33`), merge Release PR `staging -> main` (`v3.0.0`), verify Cloud Run live deployment, record final demonstration video, and submit Final Deliverable. | **ทั้งสองคน (`@natthakamol1130` & `@Suprawi5227`)**; Target: **13 Dec 2026 (18:00)** |
