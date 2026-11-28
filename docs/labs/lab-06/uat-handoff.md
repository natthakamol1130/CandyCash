# CandyCash — Sprint 1 UAT Plan & Handoff Pack (Lab 6 — Part A)

> **Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)  
> **Product Team:** `maimuu` (Prefix: `sb1c2a258`)  
> - ณัฏฐกมล มอญปาน (`67070505215`, `@natthakamol1130`)  
> - สุประวีณ์ สุทธิเสรีนิวัฒน์ (`67070505227`, `@Suprawi5227`)  
> **Partner UAT Team:** กลุ่มครีมสุ — ฑิตญา ผ่องสกุล (`67070505201`, `@titayaaa`), พัฒนาวดี แสงเงินยอด (`67070505222`, `@jejaebubu`)

---

## 1. Deployed Release Baseline & Target URLs

| Item | Value | Notes |
| :--- | :--- | :--- |
| **Public Repository** | `https://github.com/natthakamol1130/CandyCash` | Public (`main` & `staging` synced) |
| **Sprint 1 Release Tag** | `v1.2.1-lab5-seed-fix` | Lab 5 verified production baseline |
| **Tested Commit SHA** | `486b210e592e61e680c5ba9a89b8311a4c90b0f6` | Merged via PR `#36` |
| **Cloud Run Revision** | `sb1c2a258-00006-fpl` | 100% traffic (`asia-southeast1`) |
| **Container Digest** | `@sha256:b3a478b7976787a6fb401038ddff87fd8aa732d8d7fbe17cafce2b777f85943e` | Immutable Artifact Registry image |
| **Live Root URL** | `https://sb1c2a258-4d7hbszvwq-as.a.run.app` | Release 2 landing page |
| **Login Page** | `https://sb1c2a258-4d7hbszvwq-as.a.run.app/login` | Production login (`NODE_ENV=production`) |
| **Dashboard URL** | `https://sb1c2a258-4d7hbszvwq-as.a.run.app/dashboard` | Main authenticated workspace |
| **Health / Readiness** | `/api/health`, `/api/ready` | Returns `200 OK` (`db=connected`) |

---

## 2. Accepted Sprint 1 Scope

This UAT evaluates **only** the delivered Sprint 1 requirements and acceptance criteria:

- **F-01 — Authentication & Role-Based Session Guard:** Email/password login, HTTP-only JWT cookie (`candycash_session`), unauthenticated access protection, and bidirectional RBAC (`USER` vs. `ADMIN`, including `BR-03` Admin Privacy Guard).
- **F-02 — Custom Money Folders & Double-Check Archive:** Create wallet folders (`CASH`, `BANK`, `EWALLET`, `POCKET`) with initial balance, and archive folders with Double-Check confirmation (`BR-06`).
- **F-03 — Atomic Income & Expense Transaction Logging:** Record `INCOME` and `EXPENSE` entries with exact atomic folder balance updates, category type validation (`BR-01`), and **Overdraft Guard (`BR-02`)** preventing negative folder balances.
- **F-04 — Self-Service Double-Check Move & Cancel:** Move transactions between folders (`POST /api/transactions/[id]/move`) and cancel entries into Trash (`POST /api/transactions/[id]/cancel`) with confirmation, negative-balance prevention (`BR-04`, `BR-05`), and atomic balance reversal.
- **F-05 — Trash History & Double-Check Restore:** View cancelled entries in Trash tab and restore them (`POST /api/transactions/[id]/restore`) while enforcing overdraft guard (`BR-02 / BR-05`).
- **F-06 — Daily Safe-to-Spend, Search/Filter & Admin Catalog:** Monthly budget target & daily safe-to-spend calculation, search/filter by note/type/folder, theme toggle (Light/Dark), and `ADMIN` management of system categories and starter budget templates.

> **Out of Scope:** Sprint 2 and Sprint 3 features are **not** part of this Sprint 1 UAT acceptance.

---

## 3. Safe Test Accounts (Credentials Sent Privately)

> **Security Rule:** Real test passwords are **never** stored in GitHub or PDF documents. Credentials are delivered privately via direct message (DM).

| Account Label | Role | Purpose in UAT | Credentials Delivery |
| :--- | :--- | :--- | :--- |
| **`User A (Primary)`** | `USER` | Normal journey, Overdraft Guard, Move/Cancel/Restore, Archive, Budget, Form/Modal edge cases (`UAT-01, 02, 04, 05, 07, 08, 09, 11, 12`) | Sent privately via DM |
| **`User B (Secondary)`** | `USER` | Cross-user ownership & data isolation (`UAT-06`) and isolated post-archive test (`UAT-13`) | Sent privately via DM |
| **`Admin Account`** | `ADMIN` | Privacy Guard (`BR-03`), System Categories, Budget Templates & Admin UI (`UAT-03, 10, 14`) | Sent privately via DM |

---

## 4. Data Setup, Execution Order & Cleanup Instructions

1. **Pre-Test Sanity Check (Optional):** Verify `GET /api/health` and `GET /api/ready` return `200 OK` (`"db":"connected"`).
2. **Test Isolation Setup:** Inside `User A (Primary)`, create dedicated uniquely named synthetic folders **`UAT-Test`** (`฿1,000.00`) and **`UAT-Target`** (`฿500.00`) during the sequence so UAT entries stay isolated from baseline folders. *(If re-running, archive previous temporary `UAT-*` folders first so folder names stay unique.)*
3. **Recommended Execution Sequence:**
   - **Core User Flow (Sequential on `User A`):** `UAT-01` → `UAT-02` → `UAT-04` → `UAT-05` → `UAT-07` → `UAT-08`
   - **Additional User Edge Cases (on `User A`):** `UAT-09`, `UAT-11`, `UAT-12`
   - **Access Control, Isolated Archive & Admin Flows (Independent):** `UAT-03` (`ADMIN` & `USER`), `UAT-06` (`User B`), `UAT-13` (`User B`), `UAT-10` (`ADMIN` & Guest), `UAT-14` (`ADMIN`)
4. **Reset / Cleanup After Testing:**
   - Archive any remaining temporary `UAT-*` folders when finished and click **Sign Out**.
   - If any test state becomes blocked, notify Team `maimuu` (`@natthakamol1130` / `@Suprawi5227`) to verify or reset the synthetic test state.

---

## 5. Executable Sprint 1 UAT Cases (`UAT-01` – `UAT-14`)

### `UAT-01`: Normal Domain Journey — Folder Creation, Income/Expense Logging & Atomic Balance Math
- **Category:** Normal Domain Journey
- **Requirement / AC Ref:** `F-02`, `F-03`
- **Purpose:** Verify an authenticated `USER` can create a money folder and log expense/income transactions with accurate atomic balance calculation.
- **Role:** `USER` (`User A (Primary)`)
- **Preconditions:** Logged in on `/dashboard`; record starting **Total Net Balance** ($B_0$).
- **Synthetic Inputs:**
  - New Folder: Name = `UAT-Test`, Type = `POCKET`, Initial Balance = `1000` (`฿1,000.00`)
  - Expense: Folder = `UAT-Test`, Category = `Food (อาหาร & เครื่องดื่ม)`, Amount = `250`, Note = `UAT Matcha Latte`
  - Income: Folder = `UAT-Test`, Category = `Salary (เงินเดือน)`, Amount = `100`, Note = `UAT Cashback`
- **User Actions:**
  1. Click **New Folder (`สร้างโฟลเดอร์ใหม่`)**, enter `UAT-Test`, select `POCKET`, enter `1000`, and submit.
  2. Click **Record Entry (`จดรายรับ-รายจ่าย`)**, select **Expense (`รายจ่าย`)**, folder `UAT-Test`, category `Food (อาหาร & เครื่องดื่ม)`, amount `250`, note `UAT Matcha Latte`, and click **Save Entry**.
  3. Click **Record Entry (`จดรายรับ-รายจ่าย`)**, select **Income (`รายรับ`)**, folder `UAT-Test`, category `Salary (เงินเดือน)`, amount `100`, note `UAT Cashback`, and click **Save Entry**.
- **Expected Results:**
  1. `UAT-Test` shows `฿1,000.00` (Total Net Balance = $B_0 + ฿1,000.00$).
  2. After expense `250`: `UAT-Test` updates to `฿750.00` (`1,000 - 250`).
  3. After income `100`: `UAT-Test` updates to **`฿850.00`** (`750 + 100`), Total Net Balance = $B_0 + ฿850.00$, and both entries appear in **Recent Entries**.

---

### `UAT-02`: Business Rule / Boundary Case — Overdraft Guard (`BR-02`)
- **Category:** Business Rule / Boundary Rejection
- **Requirement / AC Ref:** `F-03`, `BR-02`
- **Purpose:** Verify the UI and backend reject an expense exceeding the selected folder's available balance without mutating financial state.
- **Role:** `USER` (`User A (Primary)`)
- **Preconditions:** `UAT-01` completed; folder `UAT-Test` currently holds **`฿850.00`**.
- **Synthetic Inputs:** Expense: Folder = `UAT-Test`, Category = `Food (อาหาร & เครื่องดื่ม)`, Amount = `850.01` (or `5000`), Note = `UAT Overdraft Attempt`
- **User Actions:**
  1. Click **Record Entry (`จดรายรับ-รายจ่าย`)** and select **Expense (`รายจ่าย`)**.
  2. Select folder `UAT-Test (฿850.00)`.
  3. Enter amount `850.01` (or `5000`) and note `UAT Overdraft Attempt`.
  4. Observe warning/disabled submit button, close modal, and refresh the page.
- **Expected Results:**
  1. Overdraft Warning Banner appears (`"Warning: Expense amount exceeds selected folder balance!"` / `"คำเตือน: จำนวนเงินรายจ่ายเกินกว่ายอดคงเหลือในโฟลเดอร์!"`) and **Save Entry** is disabled (direct API call returns `422`).
  2. No transaction `UAT Overdraft Attempt` is saved.
  3. `UAT-Test` balance remains **`฿850.00`** after refresh.

---

### `UAT-03`: Forbidden Role & Privacy Guard (`BR-03` — Bidirectional RBAC)
- **Category:** Forbidden Role / Ownership & Access Control
- **Requirement / AC Ref:** `F-01`, `BR-03`
- **Purpose:** Verify `ADMIN` cannot access personal `USER` financial records, and `USER` cannot perform `ADMIN`-only catalog mutations.
- **Role:** `ADMIN` (`Admin Account`) and `USER` (`User A (Primary)`)
- **Preconditions:** Signed out before starting.
- **Synthetic Inputs:**
  - `ADMIN` session probes: `GET /api/wallets`, `GET /api/trash`
  - `USER` session probe: `POST /api/categories`
- **User Actions:**
  1. Sign in as **`Admin Account`** on `/login` and inspect `/dashboard`.
  2. In the same `ADMIN` session, open `https://sb1c2a258-4d7hbszvwq-as.a.run.app/api/wallets` (or run `fetch('/api/wallets')` and `fetch('/api/trash')` in DevTools Console).
  3. Sign out, sign in as **`User A (Primary)`**, and run `fetch('/api/categories', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({name:'HackCat',type:'EXPENSE'}) })` in DevTools Console.
- **Expected Results:**
  1. `ADMIN` dashboard displays **`Admin Privacy Guard Active (BR-03)`** with System Categories & Budget Templates only — zero personal wallets or transactions visible.
  2. `GET /api/wallets` and `GET /api/trash` as `ADMIN` return **`403 Forbidden`**, disclosing no personal financial data.
  3. `POST /api/categories` as `USER` returns **`403 Forbidden`**, leaving system categories unchanged.

---

### `UAT-04`: State, History & Persistence — Cancel to Trash, Hard Refresh & Restore
- **Category:** State / History / Persistence
- **Requirement / AC Ref:** `F-04`, `F-05`
- **Purpose:** Verify transaction cancellation, Trash persistence across browser reload, and double-check restoration with accurate balance math.
- **Role:** `USER` (`User A (Primary)`)
- **Preconditions:** `UAT-01` & `UAT-02` completed; `UAT-Test` balance is **`฿850.00`** containing `UAT Matcha Latte (-฿250.00)`.
- **Synthetic Inputs:** Target Transaction = `UAT Matcha Latte` (`-฿250.00` in `UAT-Test`)
- **User Actions:**
  1. Click the **Trash / Cancel** icon on `UAT Matcha Latte (-฿250.00)` and click **Confirm Cancel**.
  2. Hard-refresh (`Ctrl+F5` / `F5`) and inspect `UAT-Test` balance and the **Trash / Cancelled** tab.
  3. In **Trash / Cancelled**, click **Restore** on `UAT Matcha Latte` and click **Confirm Restore**.
- **Expected Results:**
  1. After cancelling `-฿250.00`: `UAT-Test` updates from `฿850.00` to **`฿1,100.00`** (`850 + 250`).
  2. After hard refresh: `฿1,100.00` persists in Cloud SQL and `UAT Matcha Latte` remains in **Trash / Cancelled**.
  3. After restoring: `UAT Matcha Latte` returns to **Recent Entries** (`Success`) and `UAT-Test` returns to **`฿850.00`** (`1,100 - 250`).

---

### `UAT-05`: Cross-Folder Double-Check Move & Search Filter
- **Category:** Additional Sprint 1 Domain Rule & Query Behavior
- **Requirement / AC Ref:** `F-04`, `F-06`
- **Purpose:** Verify moving an entry between folders updates both folder balances atomically and search filtering narrows entries accurately.
- **Role:** `USER` (`User A (Primary)`)
- **Preconditions:** `UAT-04` completed (`UAT-Test` = `฿850.00`); create folder **`UAT-Target`** (`BANK`, initial balance `฿500.00`).
- **Synthetic Inputs:** Move `UAT Matcha Latte` (`-฿250.00`) from `UAT-Test` → `UAT-Target`; Search keyword = `Matcha`
- **User Actions:**
  1. Click **Move (`⇄`)** on `UAT Matcha Latte`, select `UAT-Target`, and click **Confirm Move**.
  2. Type `Matcha` in the search box above **Recent Entries**.
- **Expected Results:**
  1. `UAT-Test` updates to **`฿1,100.00`**, and `UAT-Target` updates to **`฿250.00`** (`500 - 250`). Total Net Balance remains unchanged.
  2. Searching `Matcha` filters **Recent Entries** to show `UAT Matcha Latte` under `UAT-Target`.

---

### `UAT-06`: Cross-User Ownership Isolation (`User B` vs. `User A`)
- **Category:** Forbidden Ownership / Multi-User Data Isolation
- **Requirement / AC Ref:** `F-01`, `F-02`, `BR-03`
- **Purpose:** Verify another `USER` account (`User B`) cannot see or access `User A`'s folders or transactions via UI or direct API calls.
- **Role:** `USER` (`User B (Secondary)`)
- **Preconditions:** `UAT-01`–`UAT-05` completed on `User A (Primary)`. Sign out before starting.
- **Synthetic Inputs:**
  - Login as `User B (Secondary)` (credentials sent privately)
  - Direct cross-user API probe: `GET /api/wallets/w1111111-1111-1111-1111-111111111111/transactions` (`User A`'s seeded Daily Cash wallet ID)
- **User Actions:**
  1. Sign in as **`User B (Secondary)`** on `/login`.
  2. Inspect all money folders and **Recent Entries** on `/dashboard`.
  3. Search for `UAT Matcha Latte` in the search box.
  4. While still signed in as **`User B (Secondary)`**, open DevTools Console and run `fetch('/api/wallets/w1111111-1111-1111-1111-111111111111/transactions')`.
- **Expected Results:**
  1. `User B` sees only `User B`'s own folders and entries (`UAT-Test`, `UAT-Target`, and `UAT Matcha Latte` are **not** visible).
  2. Searching `UAT Matcha Latte` returns no results for `User B`.
  3. Direct API call to `User A`'s wallet returns **`403 Forbidden`**, disclosing no personal financial records.

---

### `UAT-07`: Restore Overdraft Guard After Balance Drops (`BR-02 / BR-05`)
- **Category:** Business Rule / Trash Restore Edge Case
- **Requirement / AC Ref:** `F-05`, `BR-02`, `BR-05`
- **Purpose:** Verify the system prevents restoring a cancelled expense from Trash if the folder's current balance is lower than the expense amount.
- **Role:** `USER` (`User A (Primary)`)
- **Preconditions:** Folder `UAT-Target` currently holds **`฿250.00`** and contains `UAT Matcha Latte (-฿250.00)` (from `UAT-05`).
- **Synthetic Inputs:**
  - Cancel `UAT Matcha Latte (-฿250.00)` → `UAT-Target` rises to `฿500.00`
  - New Expense in `UAT-Target`: Amount = `400`, Note = `UAT Drain Balance` → `UAT-Target` drops to `฿100.00`
- **User Actions:**
  1. Cancel `UAT Matcha Latte (-฿250.00)` in `UAT-Target` into Trash (`Confirm Cancel`).
  2. Record a new expense of `฿400.00` (`UAT Drain Balance`) in `UAT-Target`.
  3. Open **Trash / Cancelled**, click **Restore** on `UAT Matcha Latte (-฿250.00)`, observe the modal warning / attempt to confirm restore, then close and refresh.
- **Expected Results:**
  1. After cancelling `250` and spending `400`, `UAT-Target` balance is **`฿100.00`**.
  2. In the **Confirm Restore** modal, the Overdraft Restore Warning appears (`BR-02 / BR-05`) and restoring `฿250.00` into a `฿100.00` folder is blocked.
  3. `UAT-Target` remains **`฿100.00`** after refresh and `UAT Matcha Latte` stays in Trash.

---

### `UAT-08`: Archive Folder Balance Impact & Archived-Folder Transaction Guard (`BR-06`)
- **Category:** State / Archived-Folder Integrity
- **Requirement / AC Ref:** `F-02`, `F-04`, `BR-06`
- **Purpose:** Verify archiving a folder updates Total Net Balance accurately and consistently protects transactions belonging to an archived folder from mutation (`Move` and `Cancel`).
- **Role:** `USER` (`User A (Primary)`)
- **Preconditions:** `UAT-Target` currently holds **`฿100.00`** and has active expense `UAT Drain Balance (-฿400.00)`. Note Total Net Balance before archiving ($B_{pre}$).
- **Synthetic Inputs:** Archive folder `UAT-Target` with Double-Check confirmation
- **User Actions:**
  1. Click the **Archive** icon on `UAT-Target` and confirm in the modal.
  2. Verify Total Net Balance updates to $B_{pre} - ฿100.00$ and `UAT-Target` disappears from active folders.
  3. Locate `UAT Drain Balance (-฿400.00)` in **Recent Entries** and attempt to **Move (`⇄`)** it to another folder (click **Confirm Move**).
  4. Attempt to **Cancel** `UAT Drain Balance (-฿400.00)` into Trash, then (if it moved to Trash) attempt to **Restore** it.
- **Expected Results:**
  1. `UAT-Target` is hidden from active folders and Total Net Balance decreases by `฿100.00`.
  2. **Move** on an archived folder's transaction is rejected (`WALLET_ARCHIVED`) with a clear error message.
  3. **Cancel** on an archived folder's transaction should behave consistently with archived-wallet protection (preventing an un-restorable state where a cancelled entry cannot be restored).

---

### `UAT-09`: Daily Safe-to-Spend Calculation & Invalid Input Boundary (`F-06 / F-03`)
- **Category:** Calculation & Input Validation Boundary
- **Requirement / AC Ref:** `F-06`, `F-03`
- **Purpose:** Verify Monthly Budget Target updates, Daily Safe-to-Spend recalculation, and rejection of zero/negative amounts.
- **Role:** `USER` (`User A (Primary)`)
- **Preconditions:** Logged in as `User A (Primary)` on `/dashboard`.
- **Synthetic Inputs:**
  - Invalid transaction amounts: `0` and `-100`
  - Monthly Budget Target: `30000`
- **User Actions:**
  1. Open **Record Entry**, try entering amount `0` or `-100`, and attempt to submit.
  2. Click **Set Budget (`ตั้งงบเดือนนี้`)**, set Monthly Budget Target to `30000`, and save.
  3. Refresh `/dashboard` and verify **Daily Safe-to-Spend** (`remainingBudget / remainingDaysInMonth`) matches the new target and persists.
- **Expected Results:**
  1. Zero or negative transaction amounts are rejected (client validation and/or `400 INVALID_AMOUNT`).
  2. Monthly Budget Target `฿30,000.00` persists after refresh and **Daily Safe-to-Spend** recalculates accurately.

---

### `UAT-10`: Admin System Category Creation, Duplicate Handling & Unauthenticated Guard (`F-06 / F-01`)
- **Category:** Admin Domain Workflow & Security Redirect
- **Requirement / AC Ref:** `F-06`, `F-01`
- **Purpose:** Verify unauthenticated `/dashboard` access redirects cleanly to `/login`, and verify `ADMIN` system category creation & duplicate-name prevention.
- **Role:** Unauthenticated Guest and `ADMIN` (`Admin Account`)
- **Preconditions:** Signed out (or incognito window).
- **Synthetic Inputs:**
  - Direct URL: `https://sb1c2a258-4d7hbszvwq-as.a.run.app/dashboard`
  - System Category: Name = `UAT-Coffee`, Type = `EXPENSE` (submitted twice)
- **User Actions:**
  1. Open an incognito window and navigate directly to `https://sb1c2a258-4d7hbszvwq-as.a.run.app/dashboard` without logging in.
  2. Sign in as **`Admin Account`**, add system category `UAT-Coffee` (`EXPENSE`), then submit `UAT-Coffee` (`EXPENSE`) a second time.
  3. Sign out, sign in as **`User A (Primary)`**, and inspect the Expense category dropdown in **Record Entry**.
- **Expected Results:**
  1. Unauthenticated `/dashboard` redirects cleanly to `/login` without flashing or exposing user data.
  2. `UAT-Coffee` appears once in **Manage System Categories** and in `User A`'s Expense category dropdown.
  3. Attempting to add an identical duplicate category `UAT-Coffee` (`EXPENSE`) is rejected or prevented so duplicate entries do not pollute the dropdown.

---

### `UAT-11`: Transaction Form Type Switching (`EXPENSE` → `INCOME`) & Decimal Precision (`F-03`)
- **Category:** User Form State & Calculation Edge Case
- **Requirement / AC Ref:** `F-03`, `BR-01` (Category type must match transaction type; decimal currency precision must remain accurate)
- **Purpose:** Verify switching transaction type from `EXPENSE` to `INCOME` after selecting a category cleanly resets the category selection, and verify fractional THB amounts calculate cleanly.
- **Role:** `USER` (`User A (Primary)`)
- **Preconditions:** Logged in as `User A (Primary)` on `/dashboard` with active folder `UAT-Test` (note current balance $B_1$).
- **Synthetic Inputs:**
  - Step 1–3: Start on **Expense**, select category `Food (อาหาร & เครื่องดื่ม)`, switch tab to **Income**, enter amount `50.10`, note `UAT Switch Tab Income`
  - Step 4: Record a second **Income** of `0.20` (`UAT Decimal Check`) in `UAT-Test`
- **User Actions:**
  1. Click **Record Entry (`จดรายรับ-รายจ่าย`)** (defaults to **Expense**).
  2. Select folder `UAT-Test` and select Expense category **`Food (อาหาร & เครื่องดื่ม)`**.
  3. Without closing the modal, click the **`Income (INCOME)`** tab at the top of the modal, enter amount `50.10`, note `UAT Switch Tab Income`, and click **Save Entry** (leaving the visible category as `Uncategorized`).
  4. Record another **Income** of `0.20` (`UAT Decimal Check`) into `UAT-Test` and verify the exact balance.
- **Expected Results:**
  1. Switching from `EXPENSE` to `INCOME` automatically resets the previously selected `EXPENSE` category so saving succeeds (`201 Created`) without a `CATEGORY_TYPE_MISMATCH` error.
  2. If any validation error occurs inside the modal, the error message is clearly visible **inside the modal** (not hidden behind the blurred overlay).
  3. After adding `50.10` and `0.20`, `UAT-Test` updates accurately to $B_1 + ฿50.30$ with clean 2-decimal precision.

---

### `UAT-12`: Move & Cancel Negative-Balance Rejection and In-Modal Error Feedback (`F-04 / BR-04 / BR-05`)
- **Category:** Business Rule & Modal UX Verification
- **Requirement / AC Ref:** `F-04`, `BR-04`, `BR-05`
- **Purpose:** Verify the Move and Cancel Double-Check modals warn/block operations that would cause a negative folder balance and display clear feedback inside the modal.
- **Role:** `USER` (`User A (Primary)`)
- **Preconditions:** Logged in as `User A (Primary)`. Create a low-balance folder **`UAT-Low`** (`CASH`, initial balance `฿50.00`). Have an active expense larger than `฿50.00` (e.g., `฿120.00` or `฿350.00`) in another folder, AND create folder `UAT-IncTest` with `฿0`, add Income `฿200`, spend Expense `฿150` leaving `฿50`.
- **Synthetic Inputs:**
  - Move Test: Move an expense larger than `฿50.00` into `UAT-Low` (`฿50.00`)
  - Cancel Income Test: Cancel Income `฿200.00` in `UAT-IncTest` when its current balance is only `฿50.00`
- **User Actions:**
  1. Click **Move (`⇄`)** on an expense larger than `฿50.00`, select target folder `UAT-Low (฿50.00)`, observe the balance preview and **Confirm Move** button, and click **Confirm Move** if enabled.
  2. Click **Cancel (Trash)** on the `฿200.00` income in `UAT-IncTest` (balance `฿50.00`), observe the balance preview and **Confirm Cancel** button, and click **Confirm Cancel** if enabled.
- **Expected Results:**
  1. Both modals detect the negative projected balance (`< ฿0.00`), show an explicit overdraft warning inside the modal, and either disable the confirm button or immediately display a readable error message **inside the modal** (never failing silently behind the blurred backdrop).
  2. Neither `UAT-Low` nor `UAT-IncTest` becomes negative; all balances remain unchanged after refresh.

---

### `UAT-13`: Recording a Transaction Immediately After Archiving the Default First Folder (`F-02 / F-03`)
- **Category:** State Synchronization After Archive
- **Requirement / AC Ref:** `F-02`, `F-03`
- **Purpose:** Verify that after archiving the currently default-selected (first) folder, opening **Record Entry** cleanly defaults to a valid active folder and saves without error.
- **Role:** `USER` (`User B (Secondary)`)
- **Preconditions:** Sign in as **`User B (Secondary)`** and ensure at least **2 temporary active folders** exist (e.g., create `UAT-Arch-1` with `฿100.00` and `UAT-Arch-2` with `฿100.00`).
- **Synthetic Inputs:**
  - Archive the **first** folder (`UAT-Arch-1`) shown in **Your Money Folders**
  - Immediately open **Record Entry** and record an **Income** of `฿10.00` (`UAT Post-Archive Entry`) without manually changing the Folder dropdown
- **User Actions:**
  1. Refresh `/dashboard` once so the first active folder (`UAT-Arch-1`) is loaded as the initial default folder.
  2. Click **Archive** on that **first** folder (`UAT-Arch-1`) and confirm.
  3. Immediately (without refreshing the page), click **Record Entry (`จดรายรับ-รายจ่าย`)**, switch to **Income**, leave the Folder dropdown on the active folder visibly shown (`UAT-Arch-2`), enter amount `10`, note `UAT Post-Archive Entry`, and click **Save Entry**.
- **Expected Results:**
  1. The transaction saves cleanly (`201 Created`) into the active folder currently displayed in the dropdown (`UAT-Arch-2`).
  2. The app must **not** submit the archived folder's stale ID or fail with `400 WALLET_ARCHIVED`.

---

### `UAT-14`: Admin Budget Template Creation, Budget Display & Dark Mode UI (`F-06`)
- **Category:** Admin UI, Theme Consistency & Validation
- **Requirement / AC Ref:** `F-06` (Admin manages starter budget templates; Light/Dark theme applies consistently across the app)
- **Purpose:** Verify `ADMIN` can create a starter budget template with visible budget details and that the Admin dashboard renders cleanly in Dark Mode.
- **Role:** `ADMIN` (`Admin Account`)
- **Preconditions:** Logged in as `Admin Account` on `/dashboard`.
- **Synthetic Inputs:**
  - Theme Toggle: Switch **Light → Dark**
  - New Budget Template: Name = `UAT Student 50/30/20`, Description = `UAT Starter Plan`, Monthly Budget = `15000`
- **User Actions:**
  1. On the `ADMIN` dashboard, click the **Dark** theme toggle in the top-right bar and inspect all Admin cards (`Admin Privacy Guard`, `Manage System Categories`, `Manage Starter Budget Templates`) and text contrast.
  2. Under **Manage Starter Budget Templates**, enter `UAT Student 50/30/20`, description `UAT Starter Plan`, budget `15000`, and click **Create**.
  3. Inspect the newly added template card in the list (check whether the `฿15,000` budget target is visible) and try creating a duplicate template with the exact same name.
- **Expected Results:**
  1. All `ADMIN` dashboard cards, borders, inputs, and text switch cleanly to dark-mode styling matching the rest of the application (no unstyled bright-white card blocks).
  2. The newly created template appears cleanly in the list with its name, description, and configured budget amount clearly visible (and prevents accidental duplicate creation).

---

## 6. Partner UAT Execution Recording Template (For Part B)

| Case ID | Tester Name & Team | Date / Time (UTC+7) | Tested Revision / Commit | Actual Result Observed | Status (`PASS` / `FAIL` / `BLOCKED`) | Evidence / Screenshot ID |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UAT-01` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-02` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-03` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-04` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-05` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-06` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-07` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-08` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-09` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-10` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-11` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-12` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-13` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
| `UAT-14` | | | `sb1c2a258-00006-fpl` (`486b210`) | | | |
