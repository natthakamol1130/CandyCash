# System-Level Software Design Specification — CandyCash (`docs/system-sds.md`)

**Product:** CandyCash — Smart Personal Money & Expense Logging System  
**Document Version:** `v5.0` (Updated for Sprint 3 Final Schema `PR #77`, `NFR-04` Composite Index, `TD-01..TD-05`, and Target Final Release `v3.0.0`)  
**Team:** `maimuu` (Section 1) — นางสาว ณัฏฐกมล มอญปาน (`67070505215`, `@natthakamol1130`) & นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์ (`67070505227`, `@Suprawi5227`)

---

## 1. Architecture and Selected Stack

- **UI Layer:** Next.js 14 (App Router + React 18 + TypeScript) + Tailwind CSS + Bilingual i18n (`TH`/`EN`) + Light/Dark Theme + Modular Feature Panels (`BudgetEnvelopesPanel`, `TransferModal`, `SavingsJarsPanel`, `WalletPinAndBatchBar`, `FiscalPeriodPanel`, `RecurringBillsPanel`, `AnalyticsAndExportPanel`).
- **API / Application Layer:** Node.js 24 + TypeScript REST API (`Edge Middleware` -> `Route Handlers` -> `Request Auth Guards` -> `Domain Services` -> `Shared Policy & Validation Guards` -> `Prisma ORM 5.22`), plus protected OpenAPI 3.1.0 documentation endpoint (`GET /api/docs`, `TD-03`).
- **Shared Policy, Validation & Security Modules:**
  - `src/middleware.ts` & `src/lib/request-auth.ts`: Bidirectional RBAC (`USER` vs `ADMIN`, `BR-03`) using boundary-safe route prefix matching (`matchesRoutePrefix`) across **10 personal financial prefixes** (`/api/wallets`, `/api/transactions`, `/api/trash`, `/api/budget`, `/api/envelopes`, `/api/transfers`, `/api/savings-jars`, `/api/fiscal-periods`, `/api/recurring-bills`, `/api/analytics`) and `/api/admin/*` (`ADMIN` only), paired with HS256 HTTP-only JWT cookies (`jose`).
  - `src/lib/input-validators.ts` (`TD-02`): Shared pure validation utilities for `BR-01` 2-decimal precision, `YYYY-MM` month parsing, safe ISO date parsing, confirmation flags, and canonical 5-type transaction enums.
  - `src/lib/wallet-serializer.ts`: Central `sanitizeWallet()` stripping `pinHash` and exposing only boolean `hasPin` across all wallet and transaction responses (`BR-09`).
  - `src/lib/lifecycle-policy.ts`: 7-day cancel/restore cutoff (`BR-05a`/`BR-05b`) and archived-wallet guard (`BR-06`).
  - `src/lib/fiscal-policy.ts`: Shared `assertFiscalPeriodOpen()` (`BR-08`) using deterministic `Asia/Bangkok` timezone extraction (`Intl.DateTimeFormat`) wired across all ledger mutation paths (`Add`, `Move`, `Cancel`, `Restore`, `Transfer`, `Jar Allocate`, and `Recurring Bill Pay`).
- **Database Layer:** PostgreSQL 16 (Cloud SQL in production) with ACID interactive transactions (`prisma.$transaction`), conditional atomic balance debits (`updateMany` where `balance >= amount`, `BR-02`), **9 versioned Prisma models**, and composite ledger index `Transaction_createdById_isCancelled_transactionDate_idx` (`NFR-04` `p95 < 300ms` at 1,000 rows).

> **Monetary Precision & Bounded Technical Debt Note (Final Delivery Alignment):**
> - **Monetary Storage (`Float` vs `DECIMAL(12,2)`):** Conceptual requirements target 2-decimal precision (`DECIMAL(12,2)`). The active PostgreSQL schema retains `DOUBLE PRECISION` (`Float` in Prisma) to prevent destructive column rewrites on live Cloud SQL while enforcing strict 2-decimal validation (`hasValidTwoDecimalPrecision` / `roundCurrency`) at every service boundary.
> - **Stateless JWT Session Expiry (`TD-05`):** Sessions use signed HS256 HTTP-only `SameSite=Lax` cookies (`candycash_session`) with bounded expiration; logout clears the cookie immediately, and server-side token revocation blocklists are tracked as post-course hardening.

```mermaid
flowchart LR
    subgraph Client["UI Layer (Next.js 14 React + Tailwind CSS)"]
        UI_Auth["Login & Role Session (F-01)"]
        UI_User["User Dashboard: Wallets, Ledger, Envelopes (F-07), Transfer (F-08), Savings Jars (F-09a), PIN/Batch (F-09b), Recurring Bills (F-10), Analytics & CSV (F-11), Fiscal Lock (F-12)"]
        UI_Admin["Admin Console: System Categories, Budget Templates & Privacy-Safe Unlock Queue (F-12)"]
    end

    subgraph Backend["API & Domain Layer (Node.js 24 + TypeScript)"]
        AuthMW["Edge Middleware & Request Auth (10-Prefix BR-03 RBAC + /api/docs)"]
        WalletSvc["Wallet, PIN Lock (BR-09) & Batch Archive/Unarchive (BR-10)"]
        LedgerSvc["Atomic Ledger (F-03..F-05), Transfer (F-08) & Savings Jar (F-09a)"]
        BudgetSvc["Safe-to-Spend (F-06), Envelopes (F-07) & Analytics/CSV (F-11)"]
        BillSvc["Recurring Bills & Atomic Bill Payment (F-10)"]
        FiscalSvc["Fiscal Month-End Lock & Privacy-Safe Admin Unlock (F-12)"]
        Guards["Shared Guards: InputValidators (TD-02) + LifecyclePolicy (BR-05/06) + FiscalPolicy (BR-08) + WalletSerializer"]
        AdminSvc["Admin Catalog, Safe Delete (409) & OpenAPI Summary (TD-03)"]
    end

    subgraph Data["Database & Cloud Layer (PostgreSQL 16 + Cloud Run)"]
        DB[("Cloud SQL PostgreSQL 16 (9 Models + NFR-04 Composite Index)")]
    end

    UI_Auth --> AuthMW
    UI_User --> AuthMW
    UI_Admin --> AuthMW
    AuthMW --> WalletSvc
    AuthMW --> LedgerSvc
    AuthMW --> BudgetSvc
    AuthMW --> BillSvc
    AuthMW --> FiscalSvc
    AuthMW --> AdminSvc
    WalletSvc --> Guards
    LedgerSvc --> Guards
    BillSvc --> Guards
    FiscalSvc --> Guards
    WalletSvc --> DB
    LedgerSvc --> DB
    BudgetSvc --> DB
    BillSvc --> DB
    FiscalSvc --> DB
    AdminSvc --> DB
```

---

## 2. Data Model & Entity-Relationship Diagram (All 9 Implemented PostgreSQL 16 Models)

All **9 implemented Prisma models** (`User`, `Wallet`, `Category`, `Transaction`, `BudgetTemplate`, `BudgetEnvelope`, `SavingsJar`, `FiscalPeriod`, and `RecurringBill`) are deployed via 4 versioned, non-destructive SQL migrations in `prisma/migrations/`:
1. `20261115000000_init` — Sprint 1 core schema
2. `20261129164200_s2_schema_expansion` — Sprint 2 PIN lock, transfer/jar links & envelope unique index
3. `20261129200000_sprint3_fiscal_period` — Sprint 3 `F-12` `FiscalPeriod` model
4. `20261212160000_sprint3_recurring_and_index` — Sprint 3 `F-10` `RecurringBill` model + `NFR-04` composite index `Transaction_createdById_isCancelled_transactionDate_idx` (`PR #77`)

```mermaid
erDiagram
    USERS ||--o{ WALLETS : "owns (ownerId)"
    USERS ||--o{ TRANSACTIONS : "creates (createdById)"
    USERS ||--o{ BUDGET_ENVELOPES : "configures (userId)"
    USERS ||--o{ SAVINGS_JARS : "saves_in (userId)"
    USERS ||--o{ CATEGORIES : "optional_custom (createdById)"
    USERS ||--o{ FISCAL_PERIODS : "locks (userId)"
    USERS ||--o{ RECURRING_BILLS : "schedules (userId)"
    WALLETS ||--o{ TRANSACTIONS : "primary_wallet (walletId)"
    WALLETS ||--o{ TRANSACTIONS : "transfer_counterparty (targetWalletId)"
    WALLETS ||--o{ RECURRING_BILLS : "default_wallet (walletId)"
    CATEGORIES ||--o{ TRANSACTIONS : "classifies (categoryId)"
    CATEGORIES ||--o{ BUDGET_ENVELOPES : "caps (categoryId)"
    CATEGORIES ||--o{ RECURRING_BILLS : "categorizes (categoryId, Restrict)"
    SAVINGS_JARS ||--o{ TRANSACTIONS : "receives_allocation (savingsJarId)"

    USERS {
        uuid id PK
        string email UK
        string passwordHash
        string fullName
        string role "USER | ADMIN"
        float monthlyBudgetTarget "DEFAULT 10000.00"
        timestamp createdAt
        timestamp updatedAt
    }
    WALLETS {
        uuid id PK
        uuid ownerId FK
        string name
        string walletType "CASH | BANK | EWALLET | POCKET"
        string color
        string icon
        float balance "DEFAULT 0.00"
        boolean isArchived "DEFAULT false"
        boolean isLocked "DEFAULT false (BR-09)"
        string pinHash "Nullable bcrypt hash, stripped by sanitizeWallet"
        timestamp createdAt
        timestamp updatedAt
    }
    CATEGORIES {
        uuid id PK
        string name "Unique enforced in API (409)"
        string type "EXPENSE | INCOME"
        string icon
        boolean isSystem
        uuid createdById FK "Nullable"
        timestamp createdAt
    }
    TRANSACTIONS {
        uuid id PK
        uuid walletId FK
        uuid targetWalletId FK "Nullable (F-08 Transfer)"
        uuid savingsJarId FK "Nullable onDelete SetNull (F-09a)"
        string transferGroupId "Indexed UUID pairing (F-08)"
        uuid categoryId FK "Nullable"
        uuid createdById FK "IDX(createdById, isCancelled, transactionDate)"
        string type "INCOME | EXPENSE | TRANSFER_OUT | TRANSFER_IN | SAVINGS_ALLOCATION"
        float amount
        string note "Nullable"
        timestamp transactionDate "IDX(createdById, isCancelled, transactionDate)"
        boolean isCancelled "DEFAULT false; IDX"
        timestamp cancelledAt "Nullable"
        timestamp createdAt
        timestamp updatedAt
    }
    BUDGET_TEMPLATES {
        uuid id PK
        string name "Unique enforced in API (409)"
        string description "Nullable"
        string rulesJson "JSON ratios & recommendedMonthlyBudget"
        boolean isSystem
        timestamp createdAt
    }
    BUDGET_ENVELOPES {
        uuid id PK
        uuid userId FK "UK(userId, categoryId)"
        uuid categoryId FK "UK(userId, categoryId)"
        float monthlyLimit
        float alertThresholdPercent "DEFAULT 80.0"
        timestamp createdAt
        timestamp updatedAt
    }
    SAVINGS_JARS {
        uuid id PK
        uuid userId FK
        string name
        float targetAmount
        float currentAmount "DEFAULT 0.00"
        timestamp targetDate "Nullable"
        boolean isCompleted "DEFAULT false"
        timestamp createdAt
        timestamp updatedAt
    }
    FISCAL_PERIODS {
        uuid id PK
        uuid userId FK "UK(userId, year, month)"
        int year "UK(userId, year, month)"
        int month "1..12 UK(userId, year, month)"
        string status "OPEN | CLOSED | UNLOCK_REQUESTED"
        timestamp closedAt "Nullable"
        string unlockReason "Nullable"
        timestamp unlockRequestedAt "Nullable"
        timestamp unlockedAt "Nullable"
        string unlockedByAdminId "Nullable"
        timestamp createdAt
        timestamp updatedAt
    }
    RECURRING_BILLS {
        uuid id PK
        uuid userId FK "IDX(userId, isActive)"
        uuid walletId FK
        uuid categoryId FK "onDelete Restrict"
        string title
        float amount
        int dueDayOfMonth "1..31 clamped on shorter months"
        int remindDaysBefore "DEFAULT 3"
        boolean isActive "DEFAULT true; IDX(userId, isActive)"
        string lastPaidPeriod "Nullable YYYY-MM"
        timestamp createdAt
        timestamp updatedAt
    }
```

---

## 3. Bidirectional Role & Permission Matrix (`USER` vs `ADMIN` — `BR-03` & `NFR-01`)

| Endpoint / Protected Operation | Guest (No Cookie) | `USER` (Own Resource) | `USER` (Other User's Resource) | `ADMIN` (Catalog & Unlock Queue) |
| :--- | :---: | :---: | :---: | :---: |
| `GET /api/health` & `GET /api/ready` | `200` (`503` if DB down) | `200 OK` | `200 OK` | `200 OK` |
| `POST /api/auth/login` & `GET /api/auth/me` | `200` / `401` | `200 OK` | N/A | `200 OK` |
| `GET /api/docs` (`TD-03` OpenAPI 3.1.0 Summary) | `401` | `200 OK` | N/A | `200 OK` (Zero user financial data) |
| `GET /api/categories` & `GET /api/budget-templates` | `401` | `200 OK` | N/A | `200 OK` |
| `POST/DELETE /api/categories` & `/api/budget-templates` | `401` | `403 Forbidden` | `403 Forbidden` | `201` / `200` (`409` duplicate / core / in-use incl. bills) |
| `GET/POST /api/wallets` & `PATCH /api/wallets/:id/archive` | `401` | `200` / `201` | `403 Forbidden` | `403 Forbidden` |
| `POST /api/wallets/:id/pin`, `/unlock`, `/unarchive` & `/batch-archive` | `401` | `200 OK` (`BR-09`/`BR-10`) | `403 Forbidden` | `403 Forbidden` |
| `GET/POST /api/transactions` | `401` | `200` / `201` (`403` PIN, `409` over-budget, `422` overdraft/`PERIOD_CLOSED`) | `403 Forbidden` | `403 Forbidden` |
| `POST /api/transactions/:id/move` (`F-04`) | `401` | `200 OK` (`400` single-leg/archive, `422` balance/`PERIOD_CLOSED`) | `403 Forbidden` | `403 Forbidden` |
| `POST /api/transactions/:id/cancel` (`F-04`) | `401` | `200 OK` (`<= 7d`, `422` window/`PERIOD_CLOSED`, `400` archive) | `403 Forbidden` | `403 Forbidden` |
| `GET /api/trash` & `POST /api/transactions/:id/restore` (`F-05`) | `401` | `200 OK` (`<= 7d`, `403` PIN, `422` balance/window/`PERIOD_CLOSED`) | `403 Forbidden` | `403 Forbidden` |
| `GET/PATCH /api/budget` & `/api/envelopes/*` (`F-06`/`F-07`) | `401` | `200` / `201` | `403 Forbidden` | `403 Forbidden` |
| `GET/POST /api/transfers` (`F-08`) | `401` | `200` / `201` (`403` PIN, `422` overdraft/`PERIOD_CLOSED`) | `403 Forbidden` | `403 Forbidden` |
| `GET/POST/PATCH/DELETE /api/savings-jars/*` & `/allocate` (`F-09a`) | `401` | `200` / `201` (`403` PIN, `422` overdraft/`PERIOD_CLOSED`) | `403 Forbidden` | `403 Forbidden` |
| `GET/POST /api/recurring-bills` & `PATCH/DELETE /:id` (`F-10`) | `401` | `200` / `201` (`400` due day, `422` non-expense category) | `403 Forbidden` | `403 Forbidden` (Middleware + Route) |
| `POST /api/recurring-bills/:id/pay` (`F-10`) | `401` | `200 OK` (`409` duplicate month/over-budget, `403` PIN, `422` overdraft/`PERIOD_CLOSED`) | `403 Forbidden` | `403 Forbidden` |
| `GET /api/analytics/summary` (`F-11`, `BR-07`, `NFR-04`) | `401` | `200 OK` (Excludes transfers & savings from expenses) | `403 Forbidden` | `403 Forbidden` (Middleware + Route) |
| `GET /api/transactions/export` (`F-11`, UTF-8 BOM CSV) | `401` | `200 OK` (`text/csv`, formula-injection escaped, own rows only) | `403 Forbidden` | `403 Forbidden` |
| `GET /api/fiscal-periods`, `POST /close`, `POST /:id/request-unlock` (`F-12`) | `401` | `200 OK` (`400` confirmation/reason, `409` state) | `403 Forbidden` | `403 Forbidden` |
| `GET /api/admin/fiscal-periods/requests` & `POST /:id/unlock` (`F-12`) | `401` | `403 Forbidden` | `403 Forbidden` | `200 OK` (Metadata & reason ONLY — zero financial data per `BR-03`) |

---

## 4. Lifecycle Policy Sequence Flow (`BR-05a`, `BR-05b`, `BR-06`, `BR-08`)

```mermaid
sequenceDiagram
    autonumber
    actor User as Authenticated USER
    participant API as Route Handler (/cancel or /restore)
    participant Auth as requireUserSession (RBAC)
    participant Svc as TransactionService
    participant Fiscal as assertFiscalPeriodOpen (BR-08)
    participant Policy as isWithin7Days (BR-05)
    participant DB as PostgreSQL (Prisma ACID)

    User->>API: POST /api/transactions/:id/cancel { confirmed: true }
    API->>Auth: Verify JWT cookie & USER role
    Auth-->>API: Valid session (userId)
    API->>Svc: cancelTransaction(userId, txId, confirmed)
    Svc->>DB: Fetch transaction with wallet inside $transaction
    DB-->>Svc: Transaction & Wallet record

    alt Ownership mismatch
        Svc-->>API: Throw 403 FORBIDDEN
        API-->>User: 403 Forbidden
    else Wallet is archived (BR-06)
        Svc-->>API: Throw 400 WALLET_ARCHIVED
        API-->>User: 400 WALLET_ARCHIVED
    else Fiscal period is CLOSED or UNLOCK_REQUESTED (BR-08)
        Svc->>Fiscal: assertFiscalPeriodOpen(tx, userId, tx.transactionDate)
        Fiscal-->>Svc: Throw 422 PERIOD_CLOSED
        API-->>User: 422 PERIOD_CLOSED
    else Age > 7 days (168 hours) (BR-05a)
        Svc->>Policy: isWithin7Days(tx.transactionDate)
        Policy-->>Svc: false
        Svc-->>API: Throw 422 CANCELLATION_WINDOW_EXPIRED
        API-->>User: 422 CANCELLATION_WINDOW_EXPIRED
    else Valid active entry in open period within 7 days
        Svc->>DB: Atomic balance reversal + isCancelled=true + cancelledAt=now()
        DB-->>Svc: Committed
        Svc-->>API: Sanitized Transaction
        API-->>User: 200 OK { success: true }
    end
```

---

## 5. Fiscal Month-End Closing Lock & Privacy-Safe Admin Unlock Sequence (`F-12` / `BR-08` + `BR-03`)

```mermaid
sequenceDiagram
    autonumber
    actor User as Authenticated USER
    actor Admin as System ADMIN
    participant API as Fiscal & Ledger Route Handlers
    participant Policy as assertFiscalPeriodOpen (Asia/Bangkok)
    participant DB as PostgreSQL 16 (Prisma)

    User->>API: POST /api/fiscal-periods/close { year, month, confirmed: true }
    API->>DB: Upsert FiscalPeriod(userId, year, month) status="CLOSED"
    API-->>User: 200 OK (CLOSED)

    User->>API: Any Add / Move / Cancel / Restore / Transfer / Jar Allocate / Bill Pay in that month
    API->>Policy: assertFiscalPeriodOpen(db, userId, targetDate)
    Policy->>DB: Lookup FiscalPeriod(userId, year, month)
    DB-->>Policy: status="CLOSED" (or "UNLOCK_REQUESTED")
    Policy-->>API: Throw 422 PERIOD_CLOSED
    API-->>User: 422 Unprocessable Entity { code: "PERIOD_CLOSED" }

    User->>API: POST /api/fiscal-periods/:id/request-unlock { reason }
    API->>DB: Update status="UNLOCK_REQUESTED", unlockReason
    API-->>User: 200 OK (still locked until Admin approves)

    Admin->>API: GET /api/admin/fiscal-periods/requests
    API->>DB: Strict select: period fields + user(id, email, fullName) ONLY
    API-->>Admin: 200 OK (zero wallets/balances/transactions per BR-03)

    Admin->>API: POST /api/admin/fiscal-periods/:id/unlock { confirmed: true }
    API->>DB: Update status="OPEN", unlockedByAdminId=admin.id, unlockedAt=now()
    API-->>Admin: 200 OK (Period reopened)
```

---

## 6. Recurring Bill Payment Cross-Feature Guard Flow (`F-10` — `AC-26`, `AC-27`)

```mermaid
sequenceDiagram
    autonumber
    actor User as Authenticated USER
    participant API as POST /api/recurring-bills/:id/pay
    participant BillSvc as RecurringBillService
    participant Guards as Cross-Feature Guards (BR-02/06/08/09 + F-07)
    participant DB as PostgreSQL 16 ($transaction)

    User->>API: POST /api/recurring-bills/:id/pay { confirmed: true, walletId?, pin?, overBudgetConfirmed? }
    API->>BillSvc: payRecurringBill(userId, billId, payload)
    BillSvc->>DB: Load RecurringBill & verify ownership (403 / 404)
    alt Already paid for current YYYY-MM period
        BillSvc-->>API: Throw 409 BILL_ALREADY_PAID_THIS_PERIOD
        API-->>User: 409 Conflict
    else Unpaid in current period
        BillSvc->>Guards: Check archive (400), BR-08 closed period (422), BR-09 PIN (403), BR-02 overdraft (422), F-07 envelope (409)
        Guards-->>BillSvc: All guards passed
        BillSvc->>DB: Atomic $transaction: conditional wallet debit + insert EXPENSE row + set lastPaidPeriod='YYYY-MM'
        DB-->>BillSvc: Committed
        BillSvc-->>API: Updated bill + created transaction + walletBalanceAfter
        API-->>User: 200 OK
    end
```
