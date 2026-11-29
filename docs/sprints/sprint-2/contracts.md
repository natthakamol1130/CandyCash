# Sprint 2 Engineering Contracts, Feature SDS, AC, STS & Definition of Done — CandyCash (`docs/sprints/sprint-2/contracts.md`)

**Product:** CandyCash — Smart Personal Money & Expense Logging System  
**Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)  
**Deliverable:** Project Deliverable 2 — Part B (Sprint 2 Contracts & Working Increment, 25 Points)  
**Team:** `maimuu` (Section 1, GCP Prefix: `sb1c2a258`)  
**Authors & Reviewers:** นางสาว ณัฏฐกมล มอญปาน (`67070505215`, `@natthakamol1130`) & นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์ (`67070505227`, `@Suprawi5227`)  
**Contract Version:** `v3.0` (Pre-Implementation Baseline — Must be reviewed and merged to `staging` BEFORE any Sprint 2 code commit)  
**Accepted Baseline Prior to Sprint 2:** `v1.3.0-lab7-lifecycle-maintenance` (Commit `7a982b1a9facc55cf1580144ceedd1bc9ad61955`, PR `#52`, Cloud Run `sb1c2a258-00008-dl2`, 84/84 tests passing)  
**Target Sprint 2 Release on `main`:** `v2.0.0-sprint2`

---

## 1. Engineering Contract Version History

| Version | Date | Author / Reviewer | Summary of Specification Changes & Justification |
| :--- | :--- | :--- | :--- |
| `v1.0 - v2.0` | 2026-11-01 to 2026-11-03 | Both Team Members | **Sprint 1 Baseline (`F-01..F-06`):** Defined Auth/RBAC (`BR-03`), Custom Folders (`BR-01`, `BR-06`), Atomic Ledger (`BR-02`), Double-Check Move/Cancel/Restore (`BR-04`, `BR-05`), and Daily Safe-to-Spend (`AC-01..AC-12`, `TEST-01..TEST-12`). Released as `v1.0.0-sprint1`. |
| `v2.1` | 2026-11-29 | `@natthakamol1130` / `@Suprawi5227` | **Lab 7 Maintenance (`CR-L7-01`):** Added 7-day cancel/restore cutoff rules (`BR-05a`, `BR-05b`) and archived-wallet cancel lock (`BR-06`), adding `AC-13..AC-15` and `TEST-13..TEST-15`. Released as `v1.3.0-lab7-lifecycle-maintenance`. |
| **`v3.0`** | **2026-11-29** | **`@natthakamol1130` & `@Suprawi5227`** | **Sprint 2 Core Expansion Contract (Pre-Implementation):** Formalizes full UI/API/Data/Error/Permission contracts, Acceptance Criteria (`AC-16..AC-24`), Software Test Specification (`TEST-16..TEST-24`), and Definition of Done for **`F-07`** (Category Budget Envelopes & Over-Budget Double-Check), **`F-08`** (Atomic Inter-Wallet Transfer, `BR-07`), **`F-09a`** (Savings Goal Jars & Target Predictor, `BR-07`), and **`F-09b`** (PIN-Locked Folders `BR-09` & Multi-Select Batch Archive + Reversible Unarchive `BR-10`). Also records agreed Sprint 2 quality polish items from Lab 6 peer review and Lab 7 debt register. **Approved Scope Note:** Public self-registration (Sign-up) remains intentionally excluded from Sprint 2 scope; `F-01` retains seeded `USER`/`ADMIN` accounts to keep focus on core financial workflows. |

---

## 2. Ownership Split, Modularity Guard & Shared Schema Contract

### 2.1 Parallel Ownership & Alternating Review Matrix

To enable parallel development without blocking and enforce peer review on every Pull Request, Sprint 2 work is divided as follows:

| Work Item | GitHub Issue | Feature / Scope | Primary Author | Code Reviewer | Branch Name | Dedicated UI Component (Anti-Conflict) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **S2-00** | **#53** | Sprint 2 Contracts (`v3.0`) | Both Members | `@Suprawi5227` | `docs/s2-contracts` | None (Docs only) |
| **S2-01** | **#53** | Shared Prisma Schema Migration, Middleware Guard, `sanitizeWallet()` & Seed Fix (`POL-01`) | `@natthakamol1130` | `@Suprawi5227` | `chore/s2-schema-migration` | None (DB, Middleware, Serializer & Seed) |
| **S2-02** | **#54** | **`F-07`**: Category Budget Envelopes & Over-Budget Alert + UI Polish | `@Suprawi5227` | `@natthakamol1130` | `feat/f07-budget-envelopes` | `src/components/BudgetEnvelopesPanel.tsx` |
| **S2-03** | **#55** | **`F-08`**: Atomic Inter-Wallet Transfer (`BR-07`) | `@natthakamol1130` | `@Suprawi5227` | `feat/f08-inter-wallet-transfer` | `src/components/TransferModal.tsx` |
| **S2-04** | **#56** | **`F-09a`**: Savings Goal Jars & Target Predictor (`BR-07`) | `@natthakamol1130` | `@Suprawi5227` | `feat/f09a-savings-jars` | `src/components/SavingsJarsPanel.tsx` |
| **S2-05** | **#57** | **`F-09b`**: PIN-Locked Folders (`BR-09`) & Batch Archive/Unarchive (`BR-10`) + Date Picker | `@Suprawi5227` | `@natthakamol1130` | `feat/f09b-pin-lock-batch-archive` | `src/components/WalletPinAndBatchBar.tsx` |
| **S2-REL** | **#53..#57** | Sprint 2 Release (`staging` -> `main`, Tag `v2.0.0-sprint2`) | `@natthakamol1130` | `@Suprawi5227` | `staging -> main` | Full Integration & Cloud Run Deploy |

> **Anti-Conflict Rule for `src/app/dashboard/page.tsx`:** Because `src/app/dashboard/page.tsx` currently exceeds 1,800 lines, every new Sprint 2 feature UI MUST live in its own dedicated component under `src/components/`. Changes to `src/app/dashboard/page.tsx` are restricted to minimal import/tab wiring and shared state callbacks.

### 2.2 Shared Database Schema, Middleware & Serializer Contract (`chore/s2-schema-migration`)

Executed and merged to `staging` **before** feature branches diverge so all Sprint 2 branches share one consistent PostgreSQL schema, RBAC perimeter, and wallet serializer:

| Prisma Model / Shared Module | Change Type | Exact Specification | Layer Change & Production Compatibility Note |
| :--- | :--- | :--- | :--- |
| **`Wallet`** | **Modified** | Add `isLocked Boolean @default(false)` and `pinHash String?` (bcrypt hash, cost >= 10). | Required for `BR-09` (`F-09b`). `pinHash` MUST NEVER be returned in any API JSON payload (expose `isLocked` and `hasPin` booleans only via shared `sanitizeWallet()`). |
| **`Transaction`** | **Modified** | Add nullable columns `targetWalletId String?`, `savingsJarId String?`, `transferGroupId String?`. Document `type` values: `"INCOME" \| "EXPENSE" \| "TRANSFER_OUT" \| "TRANSFER_IN" \| "SAVINGS_ALLOCATION"`. Add index on `transferGroupId`. | Required for `F-08` and `F-09a` while preserving `BR-07` (expense analytics and budget calculations filter strictly on `type === 'EXPENSE'` and `isCancelled === false`). |
| **`BudgetEnvelope`** | **Constraint Only** | **No new table** (model already exists in `prisma/schema.prisma` and is currently empty on Production DB). Add `@@unique([userId, categoryId])`. | Prevents duplicate monthly envelopes for the same user and category in `F-07`. |
| **`SavingsJar`** | **No Change** | **No structural change required** (model already exists with `id`, `userId`, `name`, `targetAmount`, `currentAmount`, `targetDate`, `isCompleted`, timestamps). | Existing columns satisfy `F-09a`. |
| **`Category`** | **No DB Change** | **Do NOT add DB-level `@@unique`** (Production Cloud SQL retains duplicate test rows from Lab 6 UAT; adding a DB unique index would break `prisma migrate deploy`). Enforce case-insensitive uniqueness in API/Service (`409 CATEGORY_ALREADY_EXISTS` already implemented in `src/app/api/categories/route.ts`) plus `409 CATEGORY_IN_USE` before deletion (`POL-04`). | Preserves zero-downtime Cloud Run migration compatibility while preventing new duplicates and cascade data loss. |
| **`BudgetTemplate`** | **No DB Change** | **Do NOT add DB-level `@unique`** (same Production Cloud SQL migration-safety reason). Enforce case-insensitive uniqueness in API/Service (`409 TEMPLATE_ALREADY_EXISTS` already implemented in `src/app/api/budget-templates/route.ts`). | Preserves zero-downtime Cloud Run migration compatibility. |
| **`User`** | **No Change** | **No change required in Sprint 2.** | Existing auth/session & `monthlyBudgetTarget` remain intact. |
| **`src/middleware.ts`** | **Defense-in-Depth** | Extend `BR-03` personal route guard (`ADMIN` -> `403`) to cover `/api/wallets`, `/api/transactions`, `/api/trash`, `/api/budget`, `/api/envelopes`, `/api/transfers`, `/api/savings-jars`, and `/api/fiscal-periods`, while keeping `/api/admin/*` restricted to `ADMIN` (`USER` -> `403`). | Enforces bidirectional RBAC both at the Edge Middleware perimeter and inside route handlers. |
| **`sanitizeWallet()` Helper** | **Shared Utility** | Shared serializer (`src/lib/wallet-serializer.ts` / `wallet-service.ts`) stripping `pinHash` and returning `{ ...rest, isLocked, hasPin: Boolean(pinHash) }` across all wallet endpoints AND nested `include: { wallet: true }` responses in `/api/transactions` and `/api/trash`. | Guarantees `0` leakage of `pinHash` on every API path (`BR-09`, `NFR-03`). |

> **Precision Consistency Note (SRS vs Prisma):** Existing Sprint 1 monetary columns use PostgreSQL `DOUBLE PRECISION` (`Float` in Prisma) with `Number(value.toFixed(2))` rounding at every service boundary. Sprint 2 preserves column compatibility to avoid destructive data casting on live Cloud Run Cloud SQL; monetary inputs are strictly validated to positive numbers with at most 2 decimal places (`BR-01`), and full migration to `Decimal(12,2)` is tracked transparently in the Change Log / Technical Debt register.

---

## 3. Feature Contract: `F-07` — Category Budget Envelopes & Double-Check Over-Budget Alert

- **Primary Author:** `@Suprawi5227` (นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์)
- **Reviewer:** `@natthakamol1130` (นางสาว ณัฏฐกมล มอญปาน)
- **Linked Requirements:** `FR-07`, `BR-01`, `BR-02`, `BR-03`, `BR-07`, `NFR-01`, `NFR-02`
- **Dependencies:** `F-03` (Atomic Expense Logging), `F-06` (Monthly Budget & Categories)

### 3.1 Feature SDS & Over-Budget Double-Check Workflow

```mermaid
sequenceDiagram
    autonumber
    actor User as Authenticated USER
    participant UI as Record Expense Form / BudgetEnvelopesPanel
    participant API as POST /api/transactions
    participant Svc as TransactionService + EnvelopeService
    participant DB as PostgreSQL (Prisma)

    User->>UI: Submit EXPENSE (category: Food, amount: 800)
    UI->>API: POST /api/transactions { walletId, categoryId, type: "EXPENSE", amount: 800 }
    API->>Svc: Validate amount, wallet ownership, balance, PIN, envelope
    Svc->>DB: Query BudgetEnvelope(userId, categoryId) & current month EXPENSE sum
    alt Envelope exists AND (spent + amount > monthlyLimit) AND overBudgetConfirmed !== true
        Svc-->>API: Reject 409 OVER_BUDGET_CONFIRMATION_REQUIRED + metrics
        API-->>UI: 409 { code, currentSpent, monthlyLimit, projectedSpent, overByAmount }
        UI-->>User: Show Over-Budget Double-Check Modal (Red Warning Banner)
        User->>UI: Click "Confirm Record Anyway"
        UI->>API: POST /api/transactions { ..., overBudgetConfirmed: true }
        API->>Svc: Re-validate BR-02 overdraft & execute atomic debit + create tx
        Svc->>DB: prisma.$transaction (update wallet + insert tx)
        DB-->>Svc: Committed
        API-->>UI: 201 Created + refreshed envelope progress (Red >= 100%)
    else Within limit OR no envelope set
        Svc->>DB: prisma.$transaction (update wallet + insert tx)
        API-->>UI: 201 Created + updated envelope status (Green < 80% / Amber 80-99%)
    end
```

### 3.2 Layer Definitions (`F-07`)

| Layer | Specification & Explicit No-Change Declaration |
| :--- | :--- |
| **UI Layer** | Create `src/components/BudgetEnvelopesPanel.tsx` showing: (1) Envelope list per `EXPENSE` category with spent/limit figures, percentage badge, and 3-tier progress bar: **Green (`SAFE`)** when `< alertThresholdPercent` (default `< 80%`), **Amber (`WARNING`)** when `80% <= pct < 100%`, **Red (`EXCEEDED`)** when `>= 100%`; (2) Create / Edit / Delete Envelope modal; (3) Over-Budget Double-Check warning modal triggered on `409 OVER_BUDGET_CONFIRMATION_REQUIRED` showing current spent, limit, projected total, and over-budget amount before allowing user to confirm (`overBudgetConfirmed: true`). Full TH/EN and Light/Dark support. |
| **API Layer** | New routes: `GET /api/envelopes`, `POST /api/envelopes`, `PATCH /api/envelopes/:id`, `DELETE /api/envelopes/:id`. Extend `TransactionServiceError` (`details?: Record<string, unknown>`), `src/app/api/transactions/route.ts` error serializer, and `POST /api/transactions` request body with optional `overBudgetConfirmed?: boolean`. |
| **Data Layer** | **No new table required** (`BudgetEnvelope` already exists). Add `@@unique([userId, categoryId])` in `chore/s2-schema-migration`. Spent calculation aggregates `Transaction` where `createdById = userId`, `categoryId`, `type = 'EXPENSE'`, `isCancelled = false`, and `transactionDate` within the current calendar month (excludes `INCOME`, `TRANSFER_*`, `SAVINGS_ALLOCATION` per `BR-07`). |

### 3.3 API Contracts (`F-07`)

#### `GET /api/envelopes`
- **Auth:** `USER` only (`401` if unauthenticated, `403 FORBIDDEN` if `ADMIN`).
- **Query Params (optional):** `month` (`YYYY-MM`, defaults to current month in `Asia/Bangkok` or server month).
- **Success (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "month": "2026-11",
    "envelopes": [
      {
        "id": "uuid",
        "categoryId": "uuid",
        "categoryName": "อาหาร & เครื่องดื่ม (Food)",
        "monthlyLimit": 3000.00,
        "alertThresholdPercent": 80,
        "spentThisMonth": 2550.00,
        "remainingAmount": 450.00,
        "usagePercent": 85.0,
        "status": "WARNING"
      }
    ]
  }
}
```

#### `POST /api/envelopes`
- **Auth:** `USER` only (`401` / `403`).
- **Request Body:** `{ "categoryId": "uuid", "monthlyLimit": 3000, "alertThresholdPercent": 80 }`
- **Success (`201 Created`):** Created envelope object with computed current-month usage.
- **Validation & Errors:**
  - `400 INVALID_BUDGET_LIMIT`: `monthlyLimit` is missing, NaN, or `<= 0`, or has > 2 decimal places.
  - `400 INVALID_THRESHOLD`: `alertThresholdPercent` not within `[1, 100]`.
  - `404 CATEGORY_NOT_FOUND`: `categoryId` does not exist.
  - `422 INVALID_ENVELOPE_CATEGORY`: target category has `type !== 'EXPENSE'` (cannot set spending envelope on `INCOME` category).
  - `409 ENVELOPE_ALREADY_EXISTS`: envelope for `(userId, categoryId)` already exists.
  - `403 FORBIDDEN`: `ADMIN` role, or non-system category owned by another user.

#### `PATCH /api/envelopes/:id` & `DELETE /api/envelopes/:id`
- **Auth:** `USER` owner only (`401` unauthenticated, `403 FORBIDDEN` if `ADMIN` or `envelope.userId !== session.userId`, `404 ENVELOPE_NOT_FOUND`).
- **`PATCH` Body:** `{ "monthlyLimit"?: number, "alertThresholdPercent"?: number }` -> `200 OK`.
- **`DELETE`:** Deletes envelope rule only (never deletes transactions) -> `200 OK { "success": true }`.

#### Extended Behavior on `POST /api/transactions`
- **Additional Optional Field:** `"overBudgetConfirmed": true | false` (default `false`).
- **Guard Ordering:**
  1. Auth/RBAC (`401`/`403`), input validation (`400`), wallet ownership & archive check (`403`/`400`), category match (`422`), PIN lock check (`403` per `BR-09`), wallet overdraft pre-check (`422 INSUFFICIENT_BALANCE` — overdraft is ALWAYS a hard stop, never bypassable by `overBudgetConfirmed`).
  2. If `type === 'EXPENSE'` and `categoryId` has an active `BudgetEnvelope` for `userId` and `(currentMonthSpent + amount) > envelope.monthlyLimit` and `overBudgetConfirmed !== true`:
     - Return **`409 Conflict`**:
     ```json
     {
       "success": false,
       "code": "OVER_BUDGET_CONFIRMATION_REQUIRED",
       "error": "This expense exceeds your monthly budget envelope for this category. Confirm to proceed.",
       "details": {
         "envelopeId": "uuid",
         "categoryName": "อาหาร & เครื่องดื่ม (Food)",
         "monthlyLimit": 3000.00,
         "currentSpent": 2600.00,
         "projectedSpent": 3200.00,
         "overByAmount": 200.00
       }
     }
     ```
  3. If `overBudgetConfirmed === true`, proceed to the existing atomic `prisma.$transaction` conditional debit (`BR-02`).

### 3.4 Numbered Acceptance Criteria (`F-07`)

- **`AC-16` (Category Envelope CRUD & 3-Tier Status Calculation):** Authenticated `USER` can create, view, update, and delete monthly `BudgetEnvelope` rules for `EXPENSE` categories (`monthlyLimit > 0`, unique per user+category). The API and UI accurately compute current-month `EXPENSE` usage (excluding cancelled transactions, transfers, and savings allocations per `BR-07`) and classify status as `SAFE` (`< 80%`, green), `WARNING` (`80%–99.99%`, amber), and `EXCEEDED` (`>= 100%`, red). Duplicate category envelopes return `409`, `INCOME` categories return `422`, and `ADMIN` or other `USER` access returns `403`.
- **`AC-17` (Double-Check Over-Budget Guardrail):** When a `USER` submits an `EXPENSE` that causes current-month category spending to exceed `monthlyLimit` without `overBudgetConfirmed: true`, `POST /api/transactions` rejects the request with `409 OVER_BUDGET_CONFIRMATION_REQUIRED` and leaves wallet balance and ledger unchanged. When re-submitted with `overBudgetConfirmed: true` (and sufficient wallet balance), the transaction succeeds (`201`) and updates the envelope bar to `EXCEEDED` (`>= 100%`). Insufficient wallet balance still fails with `422` even if `overBudgetConfirmed: true`.

### 3.5 Definition of Done (`DoD-F07`)
- [ ] `tests/f07-envelopes.test.ts` committed RED first, then passing GREEN on PostgreSQL 16 (`TEST-16`, `TEST-17`).
- [ ] `BudgetEnvelopesPanel.tsx` rendered cleanly in Light/Dark and TH/EN modes; Over-Budget modal works end-to-end.
- [ ] All Sprint 1 & Lab 7 tests (`84/84`) remain green; `npx tsc --noEmit` and `npm run build` pass with 0 errors.
- [ ] Reviewed and approved by `@natthakamol1130` via Pull Request into `staging`.

---

## 4. Feature Contract: `F-08` — Atomic Inter-Wallet Transfer

- **Primary Author:** `@natthakamol1130` (นางสาว ณัฏฐกมล มอญปาน)
- **Reviewer:** `@Suprawi5227` (นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์)
- **Linked Requirements:** `FR-08`, `BR-01`, `BR-02`, `BR-03`, `BR-06`, `BR-07`, `BR-09`, `NFR-01`, `NFR-02`
- **Dependencies:** `F-02` (Wallets), `F-03` (Atomic Ledger)

### 4.1 Feature SDS & Atomic Transfer Workflow

```mermaid
sequenceDiagram
    autonumber
    actor User as Authenticated USER
    participant UI as TransferModal.tsx
    participant API as POST /api/transfers
    participant Svc as TransferService
    participant DB as PostgreSQL (Prisma ACID)

    User->>UI: Select Source Wallet A -> Target Wallet B, amount 1500
    UI->>API: POST /api/transfers { fromWalletId, toWalletId, amount: 1500, pin? }
    API->>Svc: Validate amount > 0, from != to, ownership of BOTH wallets, neither archived
    alt Source wallet is PIN-locked (BR-09) and PIN missing/invalid
        Svc-->>API: 403 FOLDER_LOCKED_PIN_REQUIRED / INVALID_WALLET_PIN
    else Valid preconditions
        Svc->>DB: BEGIN prisma.$transaction
        Svc->>DB: Conditional updateMany Wallet A (where id=A AND balance >= 1500, decrement 1500)
        alt count === 0 (Insufficient or concurrent race)
            DB-->>Svc: count = 0 -> ROLLBACK
            Svc-->>API: 422 INSUFFICIENT_BALANCE
        else Debit succeeded
            Svc->>DB: Update Wallet B (increment 1500)
            Svc->>DB: Insert TRANSFER_OUT (Wallet A) & TRANSFER_IN (Wallet B) sharing transferGroupId
            DB-->>Svc: COMMIT
            Svc-->>API: 201 Created { transferGroupId, fromWallet, toWallet, transactions }
        end
    end
```

### 4.2 Layer Definitions (`F-08`)

| Layer | Specification & Explicit No-Change Declaration |
| :--- | :--- |
| **UI Layer** | Create `src/components/TransferModal.tsx` accessible via a "Transfer / โอนข้ามกระเป๋า" button in the Wallet section. Displays source wallet dropdown (active wallets with current balance), target wallet dropdown (excluding selected source), amount input, note, optional date, optional PIN input when source wallet has `isLocked === true`, and live before/after balance preview for both wallets. Transfer entries render with distinct Mint/Blue Transfer badges (not red Expense badges). |
| **API Layer** | New routes: `POST /api/transfers` and `GET /api/transfers` (lists user's transfer history). Extend `GET /api/transactions` `typeParam` filter to accept all 5 types (`INCOME \| EXPENSE \| TRANSFER_OUT \| TRANSFER_IN \| SAVINGS_ALLOCATION`) and verify `dashboard-helpers` / Recent Entries rendering. Existing `GET /api/budget` and `GET /api/transactions` expense summaries require **no formula breakage** because they strictly filter `type === 'EXPENSE'` (explicitly verified by `TEST-19` per `BR-07`). Existing `moveTransaction`, `cancelTransaction`, and `restoreTransaction` add an explicit guard rejecting `TRANSFER_OUT`, `TRANSFER_IN`, and `SAVINGS_ALLOCATION` single-leg mutations (`400 TRANSFER_OPERATION_NOT_ALLOWED`). |
| **Data Layer** | Uses existing `Wallet` and `Transaction` tables with new nullable columns `targetWalletId`, `transferGroupId` added in `chore/s2-schema-migration`. Each transfer inserts 2 linked rows (`TRANSFER_OUT` on source wallet with `targetWalletId = toWalletId`, `TRANSFER_IN` on target wallet with `targetWalletId = fromWalletId`, both sharing one UUID `transferGroupId`) inside a single `prisma.$transaction`. |

### 4.3 API Contracts (`F-08`)

#### `POST /api/transfers`
- **Auth:** `USER` only (`401` unauthenticated, `403 FORBIDDEN` for `ADMIN`).
- **Request Body:**
```json
{
  "fromWalletId": "uuid-a",
  "toWalletId": "uuid-b",
  "amount": 1500.00,
  "note": "ย้ายเงินไปกระเป๋าออมเที่ยว",
  "transactionDate": "2026-11-29T10:00:00.000Z",
  "pin": "1234"
}
```
- **Success (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "transferGroupId": "uuid-group",
    "amount": 1500.00,
    "fromWallet": { "id": "uuid-a", "name": "Main Bank", "balanceAfter": 33500.00 },
    "toWallet": { "id": "uuid-b", "name": "Daily Cash", "balanceAfter": 4000.00 },
    "outboundTransactionId": "uuid-tx-out",
    "inboundTransactionId": "uuid-tx-in"
  }
}
```
- **Validation, Errors, Boundaries & Permissions:**
  - `400 INVALID_AMOUNT`: `amount` missing, NaN, `<= 0`, or > 2 decimal places (`BR-01`).
  - `400 SAME_WALLET_TRANSFER`: `fromWalletId === toWalletId`.
  - `400 WALLET_ARCHIVED`: either `fromWallet.isArchived` or `toWallet.isArchived` is `true` (`BR-06`).
  - `401 UNAUTHORIZED`: missing/invalid session cookie.
  - `403 FORBIDDEN`: `ADMIN` role, or either `fromWallet.ownerId !== userId` or `toWallet.ownerId !== userId` (`BR-03`).
  - `403 FOLDER_LOCKED_PIN_REQUIRED`: `fromWallet.isLocked === true` and `pin` is omitted (`BR-09`).
  - `403 INVALID_WALLET_PIN`: `fromWallet.isLocked === true` and `pin` fails `bcrypt.compare` (`BR-09`).
  - `404 WALLET_NOT_FOUND`: either source or target wallet does not exist.
  - `422 INSUFFICIENT_BALANCE`: `fromWallet.balance < amount` (including under concurrent `Promise.all` requests via atomic `updateMany` conditional guard, `BR-02`).

#### `GET /api/transfers`
- **Auth:** `USER` only (`401` / `403`).
- **Success (`200 OK`):** Lists the authenticated user's `TRANSFER_OUT` records (with linked source & target wallet summaries), ordered by `transactionDate desc`.

### 4.4 Numbered Acceptance Criteria (`F-08`)

- **`AC-18` (Atomic Inter-Wallet Transfer & Concurrency Guard):** Authenticated `USER` can transfer `amount > 0` between two distinct active wallets owned by the same user. Both wallet balances update atomically within a single ACID transaction, net total balance across all active wallets remains unchanged, and two linked ledger records (`TRANSFER_OUT`, `TRANSFER_IN`) are persisted. Concurrent transfers exceeding source balance allow at most one to succeed and reject the other with `422 INSUFFICIENT_BALANCE` (zero balance drift). Same-wallet (`400`), archived wallet (`400`), cross-user (`403`), and `ADMIN` (`403`) attempts are rejected cleanly.
- **`AC-19` (Non-Expense Separation per `BR-07` & Single-Leg Tamper Guard):** Completing an inter-wallet transfer MUST NOT increase `spentThisMonth`, alter `dailySafeToSpend`, appear in `categoryBreakdown`, or inflate any `BudgetEnvelope` spent figure (`BR-07`). Calling Sprint 1 `move` or `cancel` on a transfer ledger leg is rejected with `400 TRANSFER_OPERATION_NOT_ALLOWED` to preserve dual-wallet consistency.

### 4.5 Definition of Done (`DoD-F08`)
- [ ] `tests/f08-transfer.test.ts` committed RED first, then passing GREEN on PostgreSQL 16 (`TEST-18`, `TEST-19`, including concurrency `Promise.all` check).
- [ ] `TransferModal.tsx` functional in Light/Dark and TH/EN modes with balance preview and persistence across reload.
- [ ] All Sprint 1 & Lab 7 tests remain green; `npx tsc --noEmit` and `npm run build` pass.
- [ ] Reviewed and approved by `@Suprawi5227` via Pull Request into `staging`.

---

## 5. Feature Contract: `F-09a` — Savings Goal Jars & Target Predictor

- **Primary Author:** `@natthakamol1130` (นางสาว ณัฏฐกมล มอญปาน)
- **Reviewer:** `@Suprawi5227` (นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์)
- **Linked Requirements:** `FR-09`, `BR-01`, `BR-02`, `BR-03`, `BR-06`, `BR-07`, `BR-09`, `NFR-01`, `NFR-02`
- **Dependencies:** `F-02` (Wallets), `F-08` (Transfer / Non-Expense Pattern)

### 5.1 Feature SDS & Target Predictor Specification

- **Target Predictor Calculation & Zero-Division Boundary Guards (Deterministic Backend Formula):**
  - `remainingAmount = Math.max(0, Number((targetAmount - currentAmount).toFixed(2)))`
  - `progressPercent = targetAmount > 0 ? Math.min(100, Number(((currentAmount / targetAmount) * 100).toFixed(1))) : 0`
  - **Pace-based Estimate & `predictorStatus` (prevents `NaN` / `Infinity`):** Let `daysActive = Math.max(1, Math.ceil((now - createdAt) / 86_400_000))` and `averageDailySavings = Number((currentAmount / daysActive).toFixed(2))`.
    - If `currentAmount >= targetAmount` (`remainingAmount === 0`): `predictorStatus = "COMPLETED"`, `estimatedDaysToTarget = 0`, `projectedCompletionDate = now.toISOString()`.
    - Else if `averageDailySavings > 0`: `predictorStatus = "ON_TRACK"`, `estimatedDaysToTarget = Math.ceil(remainingAmount / averageDailySavings)`, `projectedCompletionDate = addDays(now, estimatedDaysToTarget)`.
    - Else (`currentAmount === 0` or `averageDailySavings === 0`): `predictorStatus = "NO_PACE_DATA"`, `estimatedDaysToTarget = null`, `projectedCompletionDate = null` (UI prompts user to make first allocation or enter a simulated daily saving rate).
  - **Deadline-based Target Rate (when `targetDate` is set and in the future):**
    - `daysUntilTargetDate = Math.max(1, Math.ceil((targetDate - now) / 86_400_000))`
    - `requiredDailySavings = Number((remainingAmount / daysUntilTargetDate).toFixed(2))`

### 5.2 Layer Definitions (`F-09a`)

| Layer | Specification & Explicit No-Change Declaration |
| :--- | :--- |
| **UI Layer** | Create `src/components/SavingsJarsPanel.tsx` with: (1) Savings Jar cards showing progress bar, saved vs target amount, `Completed` badge when `isCompleted === true`, Target Predictor box (`estimatedDaysToTarget`, `projectedCompletionDate`, `requiredDailySavings` if deadline set, plus interactive daily-rate simulator); (2) Create / Edit / Delete Jar modal; (3) "Allocate Funds / หยอดกระปุก" modal selecting source active wallet + amount (+ PIN field if source wallet is locked per `BR-09`). |
| **API Layer** | New routes: `GET /api/savings-jars`, `POST /api/savings-jars`, `PATCH /api/savings-jars/:id`, `DELETE /api/savings-jars/:id`, `POST /api/savings-jars/:id/allocate`. |
| **Data Layer** | **`SavingsJar` model: No structural change required** (already present in `prisma/schema.prisma`). Allocations write a `Transaction` record with `type = 'SAVINGS_ALLOCATION'` and `savingsJarId = jar.id` (nullable column added in `chore/s2-schema-migration`) inside the same ACID transaction that debits `Wallet.balance` and increments `SavingsJar.currentAmount`. |

### 5.3 API Contracts (`F-09a`)

#### `GET /api/savings-jars`
- **Auth:** `USER` only (`401` / `403`).
- **Success (`200 OK`):** Returns user's jars with computed `remainingAmount`, `progressPercent`, `averageDailySavings`, `estimatedDaysToTarget`, `projectedCompletionDate`, and `requiredDailySavings`.

#### `POST /api/savings-jars`
- **Auth:** `USER` only (`401` / `403`).
- **Request Body:** `{ "name": "ทริปญี่ปุ่น (Japan Trip)", "targetAmount": 25000, "targetDate": "2027-06-01" }`
- **Success (`201 Created`):** Created jar with predictor metadata (`currentAmount: 0`, `isCompleted: false`).
- **Errors:** `400 INVALID_JAR_NAME`, `400 INVALID_TARGET_AMOUNT` (`<= 0` or > 2 decimals), `400 INVALID_TARGET_DATE`.

#### `POST /api/savings-jars/:id/allocate`
- **Auth:** `USER` owner of BOTH the jar and source wallet (`401` / `403 FORBIDDEN`).
- **Request Body:** `{ "walletId": "uuid", "amount": 1000.00, "note": "ออมรายสัปดาห์", "pin": "1234" }`
- **Success (`200 OK`):**
  - Atomically executes `wallet.updateMany({ where: { id: walletId, balance: { gte: amount } }, data: { balance: { decrement: amount } } })`.
  - Atomically increments `jar.currentAmount` by `amount` and sets `isCompleted = (newCurrentAmount >= jar.targetAmount)`.
  - Inserts `Transaction` with `type: 'SAVINGS_ALLOCATION'`, `walletId`, `savingsJarId: jar.id`, `amount`, `categoryId: null`.
  - Returns updated `jar` (with recalculated Target Predictor), `walletBalanceAfter`, and `transactionId`.
- **Errors:**
  - `400 INVALID_AMOUNT` (`<= 0`), `400 WALLET_ARCHIVED` (`BR-06`).
  - `403 FORBIDDEN` (`ADMIN` or wallet/jar owned by another user, `BR-03`).
  - `403 FOLDER_LOCKED_PIN_REQUIRED` / `403 INVALID_WALLET_PIN` (if source wallet is PIN-locked, `BR-09`).
  - `404 JAR_NOT_FOUND` / `404 WALLET_NOT_FOUND`.
  - `422 INSUFFICIENT_BALANCE` (wallet overdraft guard, `BR-02`).

#### `PATCH /api/savings-jars/:id` & `DELETE /api/savings-jars/:id`
- **Auth:** `USER` owner only (`401` / `403` / `404`).
- `PATCH` updates `name`, `targetAmount` (`> 0`), or `targetDate` and recalculates `isCompleted`.
- `DELETE` allowed when `currentAmount === 0` or with explicit `{ "confirmed": true }` (if `currentAmount > 0`, returns `400 CONFIRMATION_REQUIRED` unless confirmed, or refunds option documented clearly — default: disallow delete without `confirmed: true` and require `currentAmount === 0` or document that historical savings records remain auditable).

### 5.4 Numbered Acceptance Criteria (`F-09a`)

- **`AC-20` (Savings Jar Lifecycle & Atomic Allocation):** Authenticated `USER` can create, view, update, and allocate funds from an active owned wallet into a `SavingsJar`. Allocation atomically debits the wallet, increments `jar.currentAmount`, records a `SAVINGS_ALLOCATION` ledger entry, and flips `isCompleted = true` when `currentAmount >= targetAmount`. Overdraft (`422`), archived wallet (`400`), cross-user (`403`), and `ADMIN` (`403`) calls are rejected without modifying balances.
- **`AC-21` (Target Predictor Accuracy & `BR-07` Non-Expense Separation):** `GET /api/savings-jars` and allocation responses return accurate `progressPercent`, `remainingAmount`, `estimatedDaysToTarget`, `projectedCompletionDate`, and `requiredDailySavings` (when `targetDate` is present). Allocating money into a `SavingsJar` MUST NOT count toward `spentThisMonth`, `dailySafeToSpend` deductions, or `BudgetEnvelope` expense totals (`BR-07`).

### 5.5 Definition of Done (`DoD-F09a`)
- [ ] `tests/f09-savings-jars.test.ts` committed RED first, then passing GREEN on PostgreSQL 16 (`TEST-20`, `TEST-21`).
- [ ] `SavingsJarsPanel.tsx` displays progress bars, completion badge, and Target Predictor cleanly in TH/EN and Light/Dark modes.
- [ ] All prior tests remain green; `npx tsc --noEmit` and `npm run build` pass.
- [ ] Reviewed and approved by `@Suprawi5227` via Pull Request into `staging`.

---

## 6. Feature Contract: `F-09b` — PIN-Locked Spending Folders (`BR-09`) & Multi-Select Batch Archive + Reversible Unarchive (`BR-10`)

- **Primary Author:** `@Suprawi5227` (นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์)
- **Reviewer:** `@natthakamol1130` (นางสาว ณัฏฐกมล มอญปาน)
- **Linked Requirements:** `FR-09`, `BR-03`, `BR-06`, `BR-09`, `BR-10`, `NFR-01`, `NFR-02`, `NFR-03`
- **Dependencies:** `F-02` (Wallets & Single Archive), `F-03` (Expense), `F-08` (Transfer)

### 6.1 Feature SDS & Security/Batch Workflow

```mermaid
stateDiagram-v2
    [*] --> ACTIVE_UNLOCKED : Create Wallet (isArchived=false, isLocked=false)
    ACTIVE_UNLOCKED --> ACTIVE_LOCKED : POST /wallets/:id/pin (bcrypt hash, isLocked=true)
    ACTIVE_LOCKED --> ACTIVE_UNLOCKED : POST /wallets/:id/unlock (valid PIN)
    ACTIVE_LOCKED --> BLOCKED_403 : EXPENSE / TRANSFER_OUT / ALLOCATE without valid PIN (403 FOLDER_LOCKED_PIN_REQUIRED)
    ACTIVE_UNLOCKED --> ARCHIVED : Single Archive or POST /wallets/batch-archive (confirmed=true)
    ACTIVE_LOCKED --> ARCHIVED : Batch Archive (confirmed=true)
    ARCHIVED --> ACTIVE_UNLOCKED : POST /wallets/:id/unarchive (confirmed=true, BR-10 Reversible)
```

### 6.2 Layer Definitions (`F-09b`)

| Layer | Specification & Explicit No-Change Declaration |
| :--- | :--- |
| **UI Layer** | Create `src/components/WalletPinAndBatchBar.tsx` providing: (1) Lock/Unlock badge & PIN management modal (4–6 numeric digits) on each wallet card; (2) PIN entry field/prompt when attempting `EXPENSE` / `TRANSFER_OUT` / `SAVINGS_ALLOCATION` from a locked wallet; (3) "Select Multiple / เลือกหลายโฟลเดอร์" toggle bar with checkboxes on active wallet cards, sticky action bar showing selected count, and **Double-Check Batch Archive Modal** displaying an **Itemized Summary** (each folder name + balance + grand total balance being archived) requiring explicit confirmation; (4) Collapsible "Archived Folders / โฟลเดอร์ในกรุ" drawer showing archived wallets with a **"Restore Folder / กู้คืนโฟลเดอร์"** button (`BR-10`). Also adds `transactionDate` date picker to the Record Transaction form (Lab 7 carryover). |
| **API Layer** | New routes: `POST /api/wallets/:id/pin`, `POST /api/wallets/:id/unlock`, `POST /api/wallets/batch-archive`, `POST /api/wallets/:id/unarchive`. Update `GET /api/wallets` to sanitize output (strip `pinHash`, expose `isLocked` and `hasPin`, support `?includeArchived=true`). Enforce PIN lock guard (`BR-09`) inside `createTransaction` (`EXPENSE`), `createTransfer` (`fromWallet`), `allocateToJar` (`walletId`), `moveTransaction` (when moving `EXPENSE` to a locked target wallet), and `restoreTransaction` (when restoring `EXPENSE` to a locked wallet). `INCOME` and `TRANSFER_IN` remain allowed on locked folders. |
| **Data Layer** | Uses `Wallet.isLocked` and `Wallet.pinHash` added in `chore/s2-schema-migration`. **No additional migration required** beyond `S2-01`. |

### 6.3 API Contracts (`F-09b`)

#### `POST /api/wallets/:id/pin` (Enable / Update PIN Lock)
- **Auth:** `USER` owner only (`401` / `403 FORBIDDEN` / `404 WALLET_NOT_FOUND`).
- **Request Body:** `{ "pin": "1234", "currentPin"?: "0000" }`
  - `pin` MUST match `/^\d{4,6}$/` (`400 INVALID_PIN_FORMAT`).
  - If wallet already has `pinHash` and `isLocked === true`, changing PIN requires valid `currentPin` (`403 INVALID_WALLET_PIN`).
  - Rejects archived wallet (`400 WALLET_ARCHIVED`).
- **Success (`200 OK`):** `{ "success": true, "data": { "id": "uuid", "isLocked": true, "hasPin": true } }` (NEVER includes `pinHash`).

#### `POST /api/wallets/:id/unlock` (Verify PIN & Unlock Folder)
- **Auth:** `USER` owner only (`401` / `403` / `404`).
- **Request Body:** `{ "pin": "1234" }`
- **Success (`200 OK`):** Sets `isLocked: false` -> `{ "success": true, "data": { "id": "uuid", "isLocked": false, "hasPin": true } }`.
- **Errors:** `400 WALLET_NOT_LOCKED`, `403 INVALID_WALLET_PIN` (failed `bcrypt.compare`).

#### PIN Guard Enforcement (`BR-09`) on Outflow Operations
- Checked in `createTransaction` (`EXPENSE`), `createTransfer` (`fromWallet`), `allocateToJar` (`walletId`), `moveTransaction` (`EXPENSE` into locked target), `restoreTransaction` (`EXPENSE` into locked wallet):
  - If target spending wallet has `isLocked === true`:
    - If `pin` is missing/empty -> **`403 FOLDER_LOCKED_PIN_REQUIRED`**.
    - If `pin` is provided but fails `bcrypt.compare(pin, wallet.pinHash)` -> **`403 INVALID_WALLET_PIN`**.
    - If `pin` matches -> allow that single transaction without exposing `pinHash`.
  - `INCOME` transactions and `TRANSFER_IN` credits are **NOT blocked** when `isLocked === true`.

#### `POST /api/wallets/batch-archive` (Multi-Select Batch Archive — `BR-10`)
- **Auth:** `USER` only (`401` / `403 FORBIDDEN` for `ADMIN`).
- **Request Body:**
```json
{
  "walletIds": ["uuid-1", "uuid-2"],
  "confirmed": true
}
```
- **Validation & Atomic All-or-Nothing Semantics:**
  - `400 CONFIRMATION_REQUIRED`: `confirmed !== true`.
  - `400 INVALID_WALLET_IDS`: `walletIds` is not a non-empty array of unique strings.
  - `404 WALLET_NOT_FOUND`: any requested ID does not exist (no partial archival).
  - `403 FORBIDDEN`: ANY requested wallet belongs to another user (`wallet.ownerId !== userId`) — entire batch is aborted atomically (`BR-03`).
  - `409 WALLET_ALREADY_ARCHIVED`: any requested wallet is already archived.
- **Success (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "archivedCount": 2,
    "totalArchivedBalance": 5400.00,
    "wallets": [
      { "id": "uuid-1", "name": "Shopping Pocket", "balance": 4500.00, "isArchived": true },
      { "id": "uuid-2", "name": "Treats & Cafe", "balance": 900.00, "isArchived": true }
    ]
  }
}
```

#### `POST /api/wallets/:id/unarchive` (Reversible Archive Recovery — `BR-10`)
- **Auth:** `USER` owner only (`401` / `403 FORBIDDEN` / `404 WALLET_NOT_FOUND`).
- **Request Body:** `{ "confirmed": true }` (`400 CONFIRMATION_REQUIRED` if omitted).
- **Errors:** `409 WALLET_NOT_ARCHIVED` if wallet is already active.
- **Success (`200 OK`):** Sets `isArchived: false`; wallet immediately reappears in active wallets and `totalBalance`, and its historical transactions remain intact.

### 6.4 Numbered Acceptance Criteria (`F-09b`)

- **`AC-22` (PIN-Locked Folder Setup & `BR-09` Outflow Protection):** Authenticated `USER` can lock an owned active wallet with a 4–6 digit numeric PIN stored solely as a `bcrypt` hash (never returned in API responses). While `isLocked === true`, attempting `EXPENSE` or `TRANSFER_OUT` without a valid PIN is rejected with `403 FOLDER_LOCKED_PIN_REQUIRED` (or `403 INVALID_WALLET_PIN` on wrong PIN), whereas `INCOME` remains permitted. Providing the correct PIN (per transaction or via `POST /api/wallets/:id/unlock`) restores spending capability.
- **`AC-23` (Multi-Select Batch Archive with Itemized Double-Check — `BR-10`):** Authenticated `USER` can archive multiple owned wallets atomically via `POST /api/wallets/batch-archive` only when `confirmed: true` is provided (`400 CONFIRMATION_REQUIRED` otherwise). The UI displays an itemized summary (names, individual balances, combined total) prior to confirmation. If any selected wallet belongs to another user, the entire batch fails with `403 FORBIDDEN` and zero wallets are modified.
- **`AC-24` (Reversible Unarchive Recovery — `BR-10`):** Authenticated `USER` can inspect archived folders (`GET /api/wallets?includeArchived=true`) and restore any archived owned wallet via `POST /api/wallets/:id/unarchive` (`confirmed: true`), returning it to active status and recalculating total active balance without losing transaction history. Cross-user and `ADMIN` requests are rejected with `403 FORBIDDEN`.

### 6.5 Definition of Done (`DoD-F09b`)
- [ ] `tests/f09-pin-batch-archive.test.ts` committed RED first, then passing GREEN on PostgreSQL 16 (`TEST-22`, `TEST-23`, `TEST-24`).
- [ ] `WalletPinAndBatchBar.tsx` + Archived Folders drawer + `transactionDate` picker verified in Light/Dark and TH/EN modes.
- [ ] Verified `pinHash` is absent from all `GET /api/wallets` and wallet mutation responses.
- [ ] Reviewed and approved by `@natthakamol1130` via Pull Request into `staging`.

---

## 7. Agreed Sprint 2 Quality Polish & Carryover Fixes (From Lab 6 Peer Review & Lab 7 Debt)

These bounded polish items are folded into Sprint 2 PRs without changing baseline product scope:

| Item ID | Source | Owner | Specific Improvement | Target PR |
| :--- | :--- | :--- | :--- | :--- |
| **POL-01** | Code Audit (`NFR-05`) | `@natthakamol1130` | Fix `prisma/seed.ts` lines 41 & 100 so `bcrypt.hash()` uses `adminPassword` and `demoPassword` env vars; enforce production fail-fast (`NODE_ENV === 'production'` throws if required password env vars are missing, while preserving non-production local dev defaults) + add Sprint 2 demo seed data (`BudgetEnvelope`, `SavingsJar` when `SEED_DEMO_DATA=true`). Verify GCP Secret Manager credentials match team test accounts prior to deploy. | `chore/s2-schema-migration` |
| **POL-02** | Lab 7 Carryover | `@natthakamol1130` | Fix Cancel Modal archived-wallet check in `dashboard/page.tsx` to inspect `Boolean(cancelTarget.wallet?.isArchived \|\| sourceW?.isArchived)`. | `feat/f08-inter-wallet-transfer` |
| **POL-03** | Lab 6 Peer Review | `@Suprawi5227` | Fix `dashboard/page.tsx` initial `useEffect` so `ADMIN` sessions do not fire user-only API calls (eliminates red `403` browser console noise while keeping backend `403` guard intact). | `feat/f07-budget-envelopes` |
| **POL-04** | Lab 6 Peer Review | `@Suprawi5227` | Upgrade Admin Console: allow custom template ratios (not hardcoded `50/30/20`), add success toast, active status & safe delete action (protect the 6 core seeded system categories and reject deletion with `409 CATEGORY_IN_USE` when referenced by any `Transaction` or `BudgetEnvelope` to prevent `onDelete: Cascade` data loss), show recommended budget amount in User template dropdown, and support TH/EN labels. | `feat/f07-budget-envelopes` |
| **POL-05** | Lab 6 Peer Review (`DEFECT-04`) | `@Suprawi5227` | Disable Record Transaction submit button when `!txAmount \|\| Number(txAmount) <= 0`; translate wallet types (`CASH`/`BANK`/`EWALLET`/`POCKET`) in Thai mode. | `feat/f09b-pin-lock-batch-archive` |
| **POL-06** | Lab 7 Carryover | `@Suprawi5227` | Add `transactionDate` date picker input to Record Transaction modal so users can log backdated receipts accurately. | `feat/f09b-pin-lock-batch-archive` |

---

## 8. Software Test Specification (STS — `TEST-16 .. TEST-24`)

Continues sequentially from Sprint 1 & Lab 7 (`TEST-01 .. TEST-15` in `docs/sprints/sprint-1/contracts.md`). All integration tests MUST execute against real PostgreSQL 16 in CI (`npm test`).

| Test ID | Feature | AC | Test Level | Owner | Preconditions & Input | Action | Expected Observable Result |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TEST-16** | `F-07` | `AC-16` | API / DB Integration | `@Suprawi5227` | Logged in as `user1`; Food (`EXPENSE`) and Salary (`INCOME`) categories exist; Food spending = `2500` of `3000` limit (`83.3%`). | 1) `POST /api/envelopes` for Food (`3000`, `80%`) and `GET /api/envelopes`; 2) Duplicate `POST` for Food; 3) `POST` for Salary (`INCOME`); 4) `user2` and `ADMIN` call `PATCH`/`DELETE` on `user1`'s envelope. | 1) `201` & `200` returning `usagePercent: 83.3`, `status: 'WARNING'` (and `<80%` = `SAFE`, `>=100%` = `EXCEEDED`); 2) `409 ENVELOPE_ALREADY_EXISTS`; 3) `422 INVALID_ENVELOPE_CATEGORY`; 4) `403 FORBIDDEN`. |
| **TEST-17** | `F-07` | `AC-17` | API / DB Integration | `@Suprawi5227` | `user1` wallet balance = `5000`; Food envelope limit = `3000`, spent = `2600`. | 1) `POST /api/transactions` `EXPENSE 600` (Food) without `overBudgetConfirmed`; 2) Re-submit with `overBudgetConfirmed: true`; 3) Submit `EXPENSE 6000` with `overBudgetConfirmed: true` (exceeds wallet balance). | 1) `409 OVER_BUDGET_CONFIRMATION_REQUIRED` with `overByAmount: 200`, wallet stays `5000`; 2) `201 Created`, wallet becomes `4400`, envelope becomes `EXCEEDED` (`106.7%`); 3) `422 INSUFFICIENT_BALANCE`. |
| **TEST-18** | `F-08` | `AC-18` | API / Concurrency Integration | `@natthakamol1130` | `user1` has Wallet A (`1000`), Wallet B (`500`), Archived Wallet C (`200`); `user2` has Wallet D (`500`). | 1) Transfer `400` from A -> B; 2) Concurrently (`Promise.all`) transfer `500` twice from A -> B (only `600` left); 3) Transfer A -> A, A -> C, A -> D, and `ADMIN` transfer. | 1) `201`, A = `600`, B = `900`, net sum unchanged (`1500`); 2) Exactly 1 succeeds (A = `100`, B = `1400`) and 1 fails with `422 INSUFFICIENT_BALANCE`; 3) `400 SAME_WALLET_TRANSFER`, `400 WALLET_ARCHIVED`, `403 FORBIDDEN`, `403 FORBIDDEN`. |
| **TEST-19** | `F-08` | `AC-19` | Cross-Feature Integration | `@natthakamol1130` | `user1` completes `1500` transfer from Main Bank -> Daily Cash. | 1) Call `GET /api/budget` and `GET /api/envelopes`; 2) Call `POST /api/transactions/:transferLegId/cancel` and `/move`. | 1) `spentThisMonth`, `dailySafeToSpend`, `categoryBreakdown`, and envelope totals do NOT include the `1500` transfer (`BR-07`); 2) Both return `400 TRANSFER_OPERATION_NOT_ALLOWED`. |
| **TEST-20** | `F-09a` | `AC-20` | API / DB Integration | `@natthakamol1130` | `user1` creates Jar (`targetAmount: 2000`); active Wallet A has `1500`. | 1) Allocate `1200` from A -> Jar; 2) Attempt allocate `500` (exceeds remaining `300` in A); 3) Top up A and allocate `800` to reach target `2000`; 4) `user2` / `ADMIN` attempts allocate to `user1`'s jar. | 1) `200`, A = `300`, Jar = `1200`, `isCompleted: false`; 2) `422 INSUFFICIENT_BALANCE`; 3) `200`, Jar = `2000`, `isCompleted: true`; 4) `403 FORBIDDEN`. |
| **TEST-21** | `F-09a` | `AC-21` | Unit & Cross-Feature Integration | `@natthakamol1130` | Jar created 10 days ago with `targetAmount: 10000`, `currentAmount: 2000`, `targetDate` = 20 days from now. | 1) Call `GET /api/savings-jars`; 2) Call `GET /api/budget` after allocating `1000` into jar. | 1) Returns `progressPercent: 20.0`, `remainingAmount: 8000`, `averageDailySavings: 200`, `estimatedDaysToTarget: 40`, `requiredDailySavings: 400`; 2) `spentThisMonth` in `/api/budget` is unchanged (`BR-07`). |
| **TEST-22** | `F-09b` | `AC-22` | API / Security Integration | `@Suprawi5227` | `user1` has Wallet A (`3000`). | 1) `POST /api/wallets/:id/pin` with `"2468"`, then `GET /api/wallets`; 2) Submit `EXPENSE 500` & `TRANSFER_OUT 500` without PIN; 3) Submit with wrong PIN `"9999"`; 4) Submit `INCOME 500` while locked; 5) Submit `EXPENSE 500` with valid PIN `"2468"`, then `POST /unlock` with `"2468"`. | 1) `200`, `isLocked: true`, `hasPin: true`, `pinHash` absent from response and DB stores bcrypt hash (`$2a$`/`$2b$`); 2) `403 FOLDER_LOCKED_PIN_REQUIRED`; 3) `403 INVALID_WALLET_PIN`; 4) `201 Created`; 5) `201 Created` & unlock returns `200` (`isLocked: false`). |
| **TEST-23** | `F-09b` | `AC-23` | API / DB Integration | `@Suprawi5227` | `user1` owns active Wallets W1 (`1000`), W2 (`2000`); `user2` owns Wallet W3 (`500`). | 1) `POST /api/wallets/batch-archive` `[W1, W2]` with `confirmed: false`; 2) Call with `[W1, W3]` and `confirmed: true`; 3) Call with `[W1, W2]` and `confirmed: true`. | 1) `400 CONFIRMATION_REQUIRED`; 2) `403 FORBIDDEN` and W1 remains active (atomic abort); 3) `200 OK`, `archivedCount: 2`, `totalArchivedBalance: 3000`, both hidden from default `GET /api/wallets`. |
| **TEST-24** | `F-09b` | `AC-24` | API / DB Integration | `@Suprawi5227` | W1 (`1000`) is archived with existing transaction history. | 1) `GET /api/wallets?includeArchived=true`; 2) `POST /api/wallets/:w1/unarchive` without `confirmed: true`; 3) `user2` / `ADMIN` calls `/unarchive`; 4) `user1` calls `/unarchive` with `confirmed: true`. | 1) Lists W1 with `isArchived: true`; 2) `400 CONFIRMATION_REQUIRED`; 3) `403 FORBIDDEN`; 4) `200 OK`, W1 returns to active wallets, `totalBalance` includes `1000`, transaction history intact. |

---

## 9. Sprint 2 Release Gate (`v2.0.0-sprint2` Definition of Done)

Before tagging `v2.0.0-sprint2` on `main` and starting Sprint 3 implementation:

1. **Contract History Verified:** This file (`docs/sprints/sprint-2/contracts.md`) is merged into `staging` via reviewed PR **prior** to any Sprint 2 feature code commit.
2. **All Sprint 2 Features Complete:** `F-07`, `F-08`, `F-09a`, and `F-09b` are 100% implemented, integrated, and passing `AC-16..AC-24` (`TEST-16..TEST-24`) with ZERO features deferred to Sprint 3.
3. **TDD Red -> Green Evidence Preserved:** Each feature PR contains distinct RED test commits followed by GREEN implementation commits and substantive teammate review comments.
4. **Full Regression & CI Gate Passing:** All `84` Sprint 1 + Lab 7 tests PLUS all new Sprint 2 tests pass on PostgreSQL 16 in GitHub Actions, with `npx tsc --noEmit`, `npm run build`, and `docker build` passing with 0 errors and 0 skipped security/domain tests.
5. **Identifiable Sprint 2 Release on `main`:** `staging -> main` Release PR reviewed, merged, deployed to Cloud Run (`sb1c2a258`), smoke-verified, and tagged with immutable tag **`v2.0.0-sprint2`** before merging Sprint 3 work.
