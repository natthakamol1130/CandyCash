# Part A: Formal Change Impact Analysis & Contract Specification (CR-L7-01)
**Project:** CandyCash — Smart Personal Money & Expense Logging System  
**Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)  
**Deliverable:** Lab 7 Software Maintenance Metrics and Release Readiness (Part A)  
**Team:** maimuu (Sec 1, GCP Prefix: `sb1c2a258`)  
**Authors:** นางสาว ณัฏฐกมล มอญปาน (67070505215) & นางสาว สุประวีณ์ สุทธิเสรีนิวัฒน์ (67070505227)  
**Date:** 2026-11-29  
**GitHub Issue:** [#49](https://github.com/natthakamol1130/CandyCash/issues/49)  

---

## 1. Executive Summary & Change Authorization
In accordance with the official CPE 334 course announcement waiving external instructor/TA approval for Sprint 1 change requests, Team maimuu conducted an internal architectural review of the Sprint 1 baseline (`v1.2.2-lab6-uat-fixes`, commit `8d3a43f24a88c4ad1ba2432a267c3a53c0ba07e2`).

The team identified a significant maintenance and data integrity flaw in the lifecycle of transactions:
1. **Unbounded Historical Cancellation & Restoration:** Transactions of any age can be cancelled or restored from Trash indefinitely. Cancelling a 6-month-old expense alters historical Safe-to-Spend calculations and past monthly expense summaries.
2. **Archived Wallet Orphan State:** Users are permitted to cancel a transaction belonging to an already-archived wallet (`wallet.isArchived = true`). This moves the transaction into Trash while its source wallet is inaccessible/archived, breaking the invariant that archived wallets should remain completely immutable.

To resolve these defects in a maintainable, robust manner, Team maimuu has approved **Change Request `CR-L7-01`**, introducing **Contract v2.1** with a strict 7-day lifecycle window and archived-wallet cancel lock.

---

## 2. Baseline Configuration & Target Release
| Attribute | Baseline State (Pre-Maintenance) | Target State (Post-Maintenance) |
| :--- | :--- | :--- |
| **Release Tag** | `v1.2.2-lab6-uat-fixes` | `v1.3.0-lab7-lifecycle-maintenance` |
| **Git Commit SHA** | `8d3a43f24a88c4ad1ba2432a267c3a53c0ba07e2` | New Release Commit on `main` |
| **Contract Version** | `v2.0` (Double-Check Baseline) | `v2.1` (7-Day Lifecycle & Archive Lock) |
| **Cloud Run Revision** | `sb1c2a258-00007-zz8` | `sb1c2a258-00008-xxx` |
| **Passing CI Tests** | 73 tests across 8 test suites | 80+ tests across 9 test suites |

---

## 3. Specification Changes: Contract v2.0 vs. Contract v2.1

### 3.1 BR-05a: 7-Day Transaction Cancellation Cutoff
- **Old Rule (`v2.0`):** `POST /api/transactions/:id/cancel` allowed cancellation at any time as long as `confirmed: true` was supplied.
- **New Rule (`v2.1`):** A transaction can only be cancelled if `now - transactionDate <= 7 days` (168 hours). If `now - transactionDate > 7 days`, the request is rejected with HTTP `422 Unprocessable Entity` and structured JSON:
  ```json
  {
    "error": "CANCELLATION_WINDOW_EXPIRED",
    "message": "Transactions older than 7 days cannot be cancelled"
  }
  ```

### 3.2 BR-05b: 7-Day Trash Restore Cutoff
- **Old Rule (`v2.0`):** `POST /api/transactions/:id/restore` allowed restoration at any time as long as wallet balance was sufficient.
- **New Rule (`v2.1`):** A cancelled transaction in Trash can only be restored if `now - cancelledAt <= 7 days` (168 hours). If `now - cancelledAt > 7 days`, the request is rejected with HTTP `422 Unprocessable Entity` and structured JSON:
  ```json
  {
    "error": "RESTORE_WINDOW_EXPIRED",
    "message": "Transactions cancelled more than 7 days ago cannot be restored"
  }
  ```

### 3.3 BR-06: Archived-Wallet Cancel Lock
- **Old Rule (`v2.0`):** Cancelling a transaction in an archived wallet was permitted, while Move and Restore were blocked.
- **New Rule (`v2.1`):** Cancelling a transaction in an archived wallet (`wallet.isArchived === true`) is strictly rejected with HTTP `400 Bad Request` and structured JSON:
  ```json
  {
    "error": "WALLET_ARCHIVED",
    "message": "Cannot cancel transactions in an archived wallet"
  }
  ```

---

## 4. Component Impact Matrix

| Component / Layer | File Path | Change Nature | Impact Description | Risk Level |
| :--- | :--- | :--- | :--- | :---: |
| **Domain Policy (New)** | `src/lib/lifecycle-policy.ts` | New Module | Pure functions: `checkCancelAllowed(tx, wallet, now)`, `checkRestoreAllowed(tx, now)`, `isWithin7Days(date, now)` | Low |
| **Application Service** | `src/services/transaction-service.ts` | Modification | Call `LifecyclePolicy` in `cancelTransaction` and `restoreTransaction` before database transaction execution | Low |
| **API Endpoint (Cancel)** | `src/app/api/transactions/[id]/cancel/route.ts` | Modification | Handle `CANCELLATION_WINDOW_EXPIRED` (422) and `WALLET_ARCHIVED` (400) | Low |
| **API Endpoint (Restore)** | `src/app/api/transactions/[id]/restore/route.ts` | Modification | Handle `RESTORE_WINDOW_EXPIRED` (422) | Low |
| **UI Presentation** | `src/app/dashboard/page.tsx` | Modification | Display 7-day eligibility badge on recent entries; disable Cancel/Restore buttons for expired items; display modal warning banner | Low |
| **Localization** | `src/lib/i18n.ts` | Modification | Add TH/EN translations for expired window warnings and button tooltips | Low |
| **Test Suite (New)** | `tests/l7-lifecycle-policy.test.ts` | New Suite | Automated tests for `TEST-13`, `TEST-14`, `TEST-15`, boundary limits, and preserved invariants | Low |
| **Documentation** | `docs/srs.md`, `docs/system-sds.md`, `docs/sprints/sprint-1/contracts.md`, `docs/traceability.md` | Modification | Contract v2.1 specifications, sequence diagrams, and traceability matrix | Low |

---

## 5. Database Schema & Migration Analysis
A strict audit of `prisma/schema.prisma` confirmed the following existing schema fields:
- `Transaction.transactionDate` (DateTime, required)
- `Transaction.canceledAt` (DateTime, nullable)
- `Transaction.createdAt` (DateTime, default now)
- `Wallet.isArchived` (Boolean, default false)

**Migration Conclusion:** **Zero database schema changes are required.** The existing PostgreSQL schema natively supports all temporal calculations and status flags. No `prisma migrate` or Cloud SQL table alters are necessary, eliminating any migration downtime risk.

---

## 6. Preserved Invariants & Non-Regression Guarantees
The implementation of `CR-L7-01` preserves all existing system invariants without regression:
1. **User Isolation (BR-03 / NFR-01):** Cross-user access to Cancel or Restore continues to be rejected with HTTP `403 Forbidden`. No user may view or modify another user's transactions or wallets.
2. **Admin Privacy Guard (BR-03):** Administrator tokens (`role = ADMIN`) remain strictly blocked from personal wallet and transaction endpoints with HTTP `403 Forbidden`.
3. **Overdraft Guard (BR-02):** Restoring an expense from Trash when the target wallet does not have sufficient balance (`balance < amount`) is rejected with HTTP `422 INSUFFICIENT_BALANCE_TO_RESTORE`.
4. **Double-Check Confirmation (BR-05):** Calling Cancel or Restore without `confirmed: true` continues to return HTTP `400 CONFIRMATION_REQUIRED`.
5. **ACID Monetary Balance Consistency (NFR-02):** All balance refunds and deductions are executed within atomic database transactions with zero balance drift.

---

## 7. Verification & Testing Strategy (RED / GREEN)

1. **Phase 1: RED Contract Tests (`tests/l7-lifecycle-policy.test.ts`):**
   - Execute test suite against baseline code (`8d3a43f2`).
   - Expected Result: **FAIL (RED)** because baseline code allows cancelling/restoring entries older than 7 days and permits cancelling entries in archived wallets.
2. **Phase 2: GREEN Implementation:**
   - Implement `lifecycle-policy.ts`, update `transaction-service.ts`, API routes, and dashboard UI.
   - Execute test suite against modified code.
   - Expected Result: **PASS (GREEN)** for all new tests (`TEST-13`, `TEST-14`, `TEST-15`) and all existing regression tests (73 baseline tests + 7 new tests = 80 passing tests).
3. **Phase 3: Production Smoke Verification:**
   - Verify on live Cloud Run (`https://sb1c2a258-4d7hbszvwq-as.a.run.app`) after deployment.

---

## 8. Rollback & Contingency Plan
In the event of an unexpected regression in production:
1. Revert the merge commit on `main` or redeploy Cloud Run revision `sb1c2a258-00007-zz8` via GCP Console / Cloud Shell.
2. Since no database schema alterations were applied, rolling back the application code entails zero data loss or database downtime.
