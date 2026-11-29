# Part E & F: Sprint 1 Engineering Contracts, AC, STS & Alternating Issue/PR Workflow — CandyCash (`docs/sprints/sprint-1/contracts.md`)

## 1. Engineering Contract Version History
| Version | Date | Author / Reviewer | Summary of Specification Changes & Justification |
| :--- | :--- | :--- | :--- |
| `v1.0` | 2026-11-01 | Both Team Members | **Initial Baseline Contract:** กำหนดสัญญาเริ่มต้นของระบบยืนยันตัวตน กระเป๋าเงิน และการบันทึกธุรกรรม |
| `v1.2` | 2026-11-02 | Both Team Members | **USER & ADMIN Role Separation:** แยกบทบาทเป็น `USER` (เจ้าของกระเป๋าส่วนตัว 100%) และ `ADMIN` (ดูแลหมวดหมู่กลางของระบบ) |
| `v2.0` | 2026-11-03 | Both Team Members | **CandyCash Self-Service Double-Check & Sequential 12 Features (`F-01..F-12`):** ปรับการยกเลิกรายการ (`Cancel`), การย้ายโฟลเดอร์ (`Move`), และการกู้คืนจากถังขยะ (`Restore`) ให้เป็นรูปแบบ **Double-Check (`confirmed: true`) โดย `USER` เอง** พร้อมเช็กยอดคงเหลือทั้งสองทาง ตัดปุ่มลัดออกเพื่อให้ฟอร์มมาตรฐานชัดเจน และเรียงลำดับฟีเจอร์ Sprint 1 (`F-01..F-06`), Sprint 2 (`F-07..F-09`), Sprint 3 (`F-10..F-12`) |
| `v2.1` | 2026-11-29 | @natthakamol1130 / @Suprawi5227 | **Lab 7 Sprint 1 Maintenance (`CR-L7-01`):** กำหนดเงื่อนไข Lifecycle Cutoff 7 วัน สำหรับการยกเลิกธุรกรรม (`BR-05a`: `now - transactionDate <= 7 days`, เกินกำหนดปฏิเสธ `422 CANCELLATION_WINDOW_EXPIRED`) และการกู้คืนจากถังขยะ (`BR-05b`: `now - cancelledAt <= 7 days`, เกินกำหนดปฏิเสธ `422 RESTORE_WINDOW_EXPIRED`) พร้อมล็อกการยกเลิกรายการในกระเป๋าที่ถูกจัดเก็บเข้ากรุ (`BR-06`: ปฏิเสธ `400 WALLET_ARCHIVED`) คงสถานะความปลอดภัยและความถูกต้องคงเดิม (User Isolation `403`, Overdraft Guard `422`) เพิ่มการทดสอบสัญญา `TEST-13, TEST-14, TEST-15` |

## 2. Sprint 1 Transaction & Double-Check State Machine (Contract v2.1)
```mermaid
stateDiagram-v2
    [*] --> POSTED : POST /api/transactions (Valid Amount, Category Match & Balance >= Expense)
    [*] --> REJECTED_422 : Expense > Balance (INSUFFICIENT_WALLET_BALANCE) or Category Mismatch
    POSTED --> POSTED : POST /api/transactions/:id/move (Double-Check Move Folder A <-> B Atomic)
    POSTED --> CANCELED : POST /api/transactions/:id/cancel (Double-Check, now - txDate <= 7d & Wallet Active)
    POSTED --> REJECTED_WINDOW_EXPIRED : POST /cancel (now - txDate > 7 days -> 422 CANCELLATION_WINDOW_EXPIRED)
    POSTED --> REJECTED_WALLET_ARCHIVED : POST /cancel (wallet.isArchived == true -> 400 WALLET_ARCHIVED)
    CANCELED --> POSTED : POST /api/transactions/:id/restore (Double-Check, now - cancelledAt <= 7d & Balance Sufficient)
    CANCELED --> REJECTED_RESTORE_EXPIRED : POST /restore (now - cancelledAt > 7 days -> 422 RESTORE_WINDOW_EXPIRED)
```

## 3. Software Test Specification (STS — `TEST-01 .. TEST-15` เรียงตาม `F-01 .. F-06` & Contract v2.1)
| Test ID | Feature | AC | Test Level | Preconditions & Input | Action | Expected Observable Result |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TEST-01** | `F-01` | `AC-01` | API Integration | Seeded user `user1@candycash.local` มีอยู่ใน DB | `POST /api/auth/login` -> `GET /api/auth/me` -> `POST /api/auth/logout` | Login ได้ `200` + Cookie, `/me` คืน Role `USER`, หลัง Logout เรียก `/me` ได้ `401` |
| **TEST-02** | `F-01` | `AC-02` | API Integration | ไม่มี Session Cookie หรือส่งรหัสผ่านผิด | เรียก `GET /api/wallets` โดยไม่มี Cookie | คืนค่า `401 UNAUTHORIZED` และไม่มีข้อมูลโฟลเดอร์หลุดออกมา |
| **TEST-03** | `F-02` | `AC-03` | API / Unit | ล็อกอินเป็น `USER` (`user1`) | 1) สร้างโฟลเดอร์ด้วย `initialBalance: 1000` 2) ส่ง `initialBalance: -50` | 1) สร้างสำเร็จ `201` ยอดเท่ากับ `1000.00` 2) ปฏิเสธด้วย `400 INVALID_INITIAL_BALANCE` |
| **TEST-04** | `F-02` | `AC-04` | API Integration | `user1` มีโฟลเดอร์ส่วนตัว; ล็อกอินเป็น `user2` และ `admin` | `user2` และ `admin` ยิงไปที่ `GET /api/wallets/:user1WalletId/transactions` | ทั้ง `user2` และ `admin` ถูกบล็อกด้วย `403 FORBIDDEN` (โฟลเดอร์ส่วนตัวปลอดภัย 100%) |
| **TEST-05** | `F-03` | `AC-05` | API / E2E Journey | โฟลเดอร์ A ของ `user1` มียอดคงเหลือ `1000.00` บาท | บันทึก `INCOME 500.00` ตามด้วย `EXPENSE 200.00` ผ่านฟอร์มบันทึกธุรกรรม | ทั้งสองรายการมีสถานะ `POSTED` และยอดคงเหลืออัปเดตเป็น `1300.00` บาทตรงกัน |
| **TEST-06** | `F-03` | `AC-06` | Unit & Concurrency Integration | โฟลเดอร์มียอดคงเหลือ `500.00` บาท | 1) ยิง `EXPENSE 600.00` 2) ยิง `EXPENSE 400.00` พร้อมกัน 2 คำขอ (`Promise.all`) | 1) ปฏิเสธ `422 INSUFFICIENT_WALLET_BALANCE` 2) สำเร็จ 1 คำขอ (เหลือ `100.00`) และอีกคำขอถูกบล็อกด้วย `422` |
| **TEST-07** | `F-03` | `AC-07` | Unit / API | หมวดหมู่ `Salary` มี `type = 'INCOME'` | บันทึกธุรกรรม `type: 'EXPENSE'` แต่ส่ง `categoryId` ของ `Salary` (หรือส่ง `amount: 0`) | ถูกปฏิเสธด้วย `422 CATEGORY_TYPE_MISMATCH` (และ `400 INVALID_AMOUNT` สำหรับยอด 0) |
| **TEST-08** | `F-04` | `AC-08` | Unit & API Integration | โฟลเดอร์ A มี `700.00` (หลังจ่าย `EXPENSE 300.00`); โฟลเดอร์ B มี `1000.00`; โฟลเดอร์ C มี `100.00` | 1) ย้ายรายจ่าย `300.00` จาก A -> C (เงินไม่พอ) 2) ย้ายรายจ่าย `300.00` จาก A -> B พร้อม `confirmed: true` | 1) ปฏิเสธด้วย `422 INSUFFICIENT_TARGET_BALANCE` 2) ย้ายสำเร็จ: โฟลเดอร์ A ได้เงินคืนเป็น `1000.00` และโฟลเดอร์ B เหลือ `700.00` แบบ Atomic |
| **TEST-09** | `F-04` | `AC-09` | Unit & API Integration | โฟลเดอร์มียอด `800.00` หลังหักรายจ่าย `200.00` (`POSTED`) | 1) เรียก `POST /cancel` โดยไม่ส่ง `confirmed: true` 2) เรียก `POST /cancel` พร้อม `confirmed: true` ภายใน 7 วัน | 1) ปฏิเสธ `400 CONFIRMATION_REQUIRED` 2) สถานะเปลี่ยนเป็น `CANCELED` (เข้าถังขยะ) และยอดเงินกลับมาเป็น `1000.00` |
| **TEST-10** | `F-05` | `AC-10` | Unit & API Integration | มีรายการจ่าย `200.00` อยู่ในถังขยะ (`CANCELED`) ภายใน 7 วัน | 1) กด `POST /restore` ตอนโฟลเดอร์มีเงิน `1000.00` (`confirmed: true`) 2) กด `POST /restore` ตอนโฟลเดอร์เหลือเงินแค่ `50.00` | 1) กู้คืนสำเร็จ (`POSTED`) ยอดหักเหลือ `800.00` 2) ปฏิเสธด้วย `422 INSUFFICIENT_BALANCE_TO_RESTORE` |
| **TEST-11** | `F-06` | `AC-11` | API Integration | ล็อกอินเป็น `ADMIN` | เรียก `POST /api/wallets`, `POST /api/transactions`, หรือ `POST /cancel` | ถูกปฏิเสธด้วย `403 FORBIDDEN` ทั้งหมด (`ADMIN` ห้ามยุ่งกับโฟลเดอร์หรือธุรกรรมของ `USER`) |
| **TEST-12** | `F-06` | `AC-12` | API / E2E Bidirectional RBAC | ทดสอบสิทธิ์ฝั่ง `ADMIN` vs `USER` และการคำนวณงบรายวัน | 1) `ADMIN` สร้างหมวดหมู่กลาง & สูตรจัดงบ (`POST /api/categories`, `POST /api/budget-templates`) 2) `USER` เรียก Endpoint เดียวกัน | 1) `ADMIN` สร้างสำเร็จ (`201`) 2) `USER` ถูกบล็อกด้วย `403 FORBIDDEN` (และ `USER` นำสูตรไปคำนวณ `Daily Safe-to-Spend` ได้ถูกต้อง) |
| **TEST-13** | `F-04` | `AC-13` | API / Unit | ธุรกรรมบันทึกไว้เกิน 7 วัน (เช่น 8 วันที่แล้ว, 192 ชม.) | เรียก `POST /api/transactions/:id/cancel` พร้อม `confirmed: true` | ถูกปฏิเสธด้วย `422 Unprocessable Entity` และ error code `CANCELLATION_WINDOW_EXPIRED` ยอดเงินและสถานะไม่เปลี่ยนแปลง |
| **TEST-14** | `F-05` | `AC-14` | API / Unit | รายการในถังขยะถูกยกเลิกไว้เกิน 7 วัน (เช่น 10 วันที่แล้ว) | เรียก `POST /api/transactions/:id/restore` พร้อม `confirmed: true` | ถูกปฏิเสธด้วย `422 Unprocessable Entity` และ error code `RESTORE_WINDOW_EXPIRED` ยอดเงินและสถานะคงเดิมในถังขยะ |
| **TEST-15** | `F-04` | `AC-15` | API / Unit | รายการอยู่ในโฟลเดอร์/กระเป๋าที่ถูกจัดเก็บเข้ากรุ (`wallet.isArchived = true`) | เรียก `POST /api/transactions/:id/cancel` พร้อม `confirmed: true` | ถูกปฏิเสธด้วย `400 Bad Request` และ error code `WALLET_ARCHIVED` ป้องกันการสร้าง orphaned records ในถังขยะ |

## 4. Contract v2.1 API Endpoint Payloads & Error Codes
### 4.1 Cancel Transaction (`POST /api/transactions/:id/cancel`)
- **Headers:** `Cookie: session_token=<jwt>`
- **Request Body:**
  ```json
  {
    "confirmed": true
  }
  ```
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "transaction": {
      "id": "uuid",
      "status": "CANCELED",
      "canceledAt": "2026-11-29T10:00:00.000Z"
    },
    "wallet": {
      "id": "uuid",
      "currentBalance": "1000.00"
    }
  }
  ```
- **Error Responses:**
  - `400 CONFIRMATION_REQUIRED`: เมื่อไม่ส่ง `confirmed: true`
  - `400 WALLET_ARCHIVED`: เมื่อกระเป๋าของรายการถูกจัดเก็บเข้ากรุ (`wallet.isArchived === true`)
  - `422 CANCELLATION_WINDOW_EXPIRED`: เมื่ออายุของรายการเกิน 7 วัน (`now - transactionDate > 7 days`)
  - `422 INSUFFICIENT_BALANCE_TO_CANCEL`: เมื่อยกเลิกรายการรับแล้วยอดเงินในกระเป๋าไม่พอหักคืน
  - `403 FORBIDDEN`: เมื่อไม่ใช่เจ้าของรายการ หรือเป็นบทบาท Admin
  - `404 TRANSACTION_NOT_FOUND`: เมื่อไม่พบรายการ

### 4.2 Restore Transaction (`POST /api/transactions/:id/restore`)
- **Headers:** `Cookie: session_token=<jwt>`
- **Request Body:**
  ```json
  {
    "confirmed": true
  }
  ```
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "transaction": {
      "id": "uuid",
      "status": "POSTED",
      "canceledAt": null
    },
    "wallet": {
      "id": "uuid",
      "currentBalance": "800.00"
    }
  }
  ```
- **Error Responses:**
  - `400 CONFIRMATION_REQUIRED`: เมื่อไม่ส่ง `confirmed: true`
  - `400 WALLET_ARCHIVED`: เมื่อกระเป๋าปลายทางถูกจัดเก็บเข้ากรุ
  - `422 RESTORE_WINDOW_EXPIRED`: เมื่อรายการถูกยกเลิกมาแล้วเกิน 7 วัน (`now - cancelledAt > 7 days`)
  - `422 INSUFFICIENT_BALANCE_TO_RESTORE`: เมื่อกู้คืนรายจ่ายแล้วยอดเงินในกระเป๋าไม่พอหัก
  - `403 FORBIDDEN`: เมื่อไม่ใช่เจ้าของรายการ หรือเป็นบทบาท Admin
  - `404 TRANSACTION_NOT_FOUND`: เมื่อไม่พบรายการในถังขยะ

## 5. การแบ่งงานสมาชิก 2 คน (Lab 7 Maintenance & Release)
- **คนที่ 1 (@natthakamol1130 - ผู้รับผิดชอบหลัก):** จัดทำเอกสารสัญญาส่วนของ Part A (`docs/l7-01-contract-impact`), จัดทำชุดทดสอบ RED/GREEN Contract Tests และแก้ไขโค้ดฟังก์ชันระบบ Lifecycle Policy ใน Part B (`feat/l7-01-lifecycle-cutoff`), พร้อมเปิด Pull Request เข้าสู่ `staging`
- **คนที่ 2 (@Suprawi5227 - ผู้ตรวจทานและ Release):** ตรวจทานโค้ด (Code Review) และกด Approve / Merge Pull Requests ทั้งหมดเข้าสู่ `staging`, เปิด Release PR (`staging -> main`) เพื่อให้คุณณัฏฐกมลตรวจสอบอนุมัติการขึ้น Production และร่วมสรุปผลตัวชี้วัด (Part C & D)
