### 1. Problem Statement
Under the current Sprint 1 baseline (`v1.2.2-lab6-uat-fixes`, commit `8d3a43f2`), transactions can be cancelled (`POST /api/transactions/:id/cancel`) or restored from Trash (`POST /api/transactions/:id/restore`) indefinitely regardless of their age. This causes two major maintenance issues:
1. **Retroactive Accounting Inconsistencies:** Cancelling or restoring very old transactions distorts historical Safe-to-Spend calculations and past monthly expense summaries.
2. **Archived Wallet Orphan State:** Cancelling a transaction located in an already-archived wallet leaves records in Trash whose source wallet is archived, complicating subsequent Move or Restore operations.

### 2. Proposed Change (Contract v2.1)
We propose updating the Sprint 1 business contract from Contract v2.0 to **Contract v2.1**:
- **BR-05a (7-Day Cancellation Cutoff):** A transaction may only be cancelled if `now - transactionDate <= 7 days` (168 hours). If older, the API rejects with HTTP `422 Unprocessable Entity` and error code `CANCELLATION_WINDOW_EXPIRED`.
- **BR-05b (7-Day Trash Restore Cutoff):** A cancelled transaction in Trash may only be restored if `now - cancelledAt <= 7 days` (168 hours). If older, the API rejects with HTTP `422 Unprocessable Entity` and error code `RESTORE_WINDOW_EXPIRED`.
- **BR-06 (Archived-Wallet Cancel Lock):** Cancelling a transaction inside an archived wallet (`wallet.isArchived === true`) is strictly rejected with HTTP `400 Bad Request` and error code `WALLET_ARCHIVED` (matching the Move and Restore invariant).
- **UI Enhancements:**
  - Visual badge indicating cutoff status (e.g. "Eligible for cancel" vs "Expired").
  - Clear alert banner in Cancel/Restore confirmation modals.
  - Expired actions are disabled on the UI.

### 3. Preserved Invariants & Boundary Rules
- **User Isolation (F-01 / BR-01):** Cross-user access to Cancel or Restore remains strictly protected with HTTP `403 Forbidden`.
- **Admin Privacy Guard (F-06 / BR-03):** Admins cannot inspect individual user transaction descriptions, amounts, or cancel history.
- **Overdraft Guard (F-03 / BR-02):** Restoring a transaction that would cause an overdraft continues to be rejected with HTTP `422 OVERDRAFT_DETECTED`.

### 4. Impact Analysis & Migration Risk
- **Database Schema:** Zero migration required (the fields `transactionDate`, `cancelledAt`, and `isArchived` already exist on `Transaction` and `Wallet` in `prisma/schema.prisma`).
- **Affected Services:** `src/services/transaction-service.ts`, `src/lib/lifecycle-policy.ts` (new).
- **Affected Routes:** `POST /api/transactions/[id]/cancel`, `POST /api/transactions/[id]/restore`, `GET /api/trash`, `GET /api/transactions`.
- **Affected Tests:** Add new contract test suite `tests/l7-lifecycle-policy.test.ts` (TEST-13, TEST-14, TEST-15).

### 5. Approval & Authorization
Approved internally by Team maimuu (`@natthakamol1130` and `@Suprawi5227`) in accordance with the course announcement waiving external instructor/TA approval for Sprint 1 change requests.
