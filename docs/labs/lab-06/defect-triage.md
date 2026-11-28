# CandyCash — Sprint 1 Defect Triage & Resolution Log (Lab 6 — Part C & Part D)

> **Course:** CPE 334 Introduction to Software Engineering in the Age of AI Agents (Semester 1/2026)  
> **Product Team:** `maimuu` — ณัฏฐกมล มอญปาน (`67070505215`, `@natthakamol1130`), สุประวีณ์ สุทธิเสรีนิวัฒน์ (`67070505227`, `@Suprawi5227`)  
> **Independent UAT Team:** กลุ่มครีมสุ — ฑิตญา ผ่องสกุล (`67070505201`, `@titayaaa`), พัฒนาวดี แสงเงินยอด (`67070505222`, `@jejaebubu`)  
> **Tested Sprint 1 Baseline:** Tag `v1.2.1-lab5-seed-fix` | Commit `486b210e592e61e680c5ba9a89b8311a4c90b0f6` | Cloud Run Revision `sb1c2a258-00006-fpl`

---

## 1. Received UAT Findings Triage Table (Part C)

All 7 findings reported by Team กลุ่มครีมสุ (`@titayaaa`) on `natthakamol1130/CandyCash` were reproduced, triaged against the Sprint 1 contract (`F-01` – `F-06`), labeled on GitHub, and assigned a documented disposition:

| GitHub Issue | Defect ID | Linked UAT / Requirement | Classification | Severity | Owner | Disposition | Fix Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`#40`** | `DEFECT-01` | `F-06` Daily Safe-to-Spend | Accepted Defect | Minor (Low) | `@natthakamol1130` | Fix in Sprint 1 Patch | Fixed on `fix/l6-02-uat-defects` |
| **`#41`** | `DEFECT-02` | `F-01`, `F-02`, `F-03`, `F-06` | Accepted Defect | Minor (Low) | `@natthakamol1130` | Fix in Sprint 1 Patch | Fixed on `fix/l6-02-uat-defects` |
| **`#42`** | `DEFECT-03` | `UAT-11` (`F-03`, `BR-01`) | Accepted Defect | Major / High (Release-Blocking) | `@natthakamol1130` | Fix in Sprint 1 Patch | Fixed on `fix/l6-02-uat-defects` |
| **`#43`** | `DEFECT-04` | `UAT-12` (`F-04`, `BR-04`, `BR-05`) | Accepted Defect | Major / Medium (Release-Blocking) | `@natthakamol1130` | Fix in Sprint 1 Patch | Fixed on `fix/l6-02-uat-defects` |
| **`#44`** | `DEFECT-05` | `UAT-10` (`F-06` System Categories) | Accepted Defect | Major / Medium (Release-Blocking) | `@natthakamol1130` | Fix in Sprint 1 Patch | Fixed on `fix/l6-02-uat-defects` |
| **`#45`** | `DEFECT-06` | `UAT-14` (`F-06` Admin Dark Mode & Templates) | Accepted Defect | Major / Medium (Release-Blocking) | `@natthakamol1130` | Fix in Sprint 1 Patch | Fixed on `fix/l6-02-uat-defects` |
| **`#46`** | `DEFECT-07` | `UAT-13` (`F-02`, `F-03`) | Accepted Defect | Major / High (Release-Blocking) | `@natthakamol1130` | Fix in Sprint 1 Patch | Fixed on `fix/l6-02-uat-defects` |

---

## 2. Automated Regression Verification Summary (RED -> GREEN)

- **RED Commit (`f4dcd79`):** Added `tests/l6-uat-regressions.test.ts` reproducing all 7 defects (`#40` – `#46`) on unfixed baseline `b1a413a`.
  - Command: `npx vitest run tests/l6-uat-regressions.test.ts --reporter=verbose`
  - Result: **1 failed file, 8 failed tests (8/8 RED)** — zero syntax errors; real assertion failures on all 7 issues (including HTTP `201` vs `409` on `POST /api/categories` and `POST /api/budget-templates`, untranslated `USER`/`ADMIN`, missing `setTxCategoryId('')`, missing negative-balance modal disable, `0` Admin `dark:bg-slate-900` classes, and missing `txWalletId` reconciliation).
- **GREEN Verification (after fixes):**
  - Implemented fixes in `src/lib/dashboard-helpers.ts`, `src/lib/i18n.ts`, `src/app/api/categories/route.ts`, `src/app/api/budget-templates/route.ts`, and `src/app/dashboard/page.tsx`.
  - Added pure helper unit tests (`tests/l6-dashboard-helpers.test.ts`) and PostgreSQL CI integration assertions (`tests/f06-safe-to-spend-admin.test.ts`).
  - Command: `npx vitest run tests/l6-uat-regressions.test.ts tests/l6-dashboard-helpers.test.ts --reporter=verbose`
  - Result: **2 passed files, 20 passed tests (20/20 GREEN)** + `npx tsc --noEmit` passed.

---

## 3. Notes Marked for Final Combined Lab 6 PDF Report

Items explicitly marked to polish when assembling the final combined Lab 6 PDF submission:
1. Ensure clean PDF figure page-break styling (`figure { break-inside: avoid; }`) with zero blank pages or orphaned captions when embedding partner UAT & retest evidence.
2. Normalize full Cloud Run revision IDs (`sb1c2a258-00006-fpl` for Baseline, and the new deployed revision after merging fixes to `main`) across all tables.
3. Align requirement references consistently (`BR-02` for Overdraft Guard in `UAT-02`; `F-06` for Admin System Categories and Admin Workspace in `DEFECT-05`/`DEFECT-06`).
4. Include `maimuu`'s own Part B execution results on Team กลุ่มครีมสุ's application, plus Team กลุ่มครีมสุ's independent Retest & Final Sprint 1 Acceptance Decision on our newly deployed CandyCash revision.
