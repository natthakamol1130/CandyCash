import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { signSessionToken } from '../src/lib/auth';
import {
  GET as listBillsRoute,
  POST as createBillRoute,
} from '../src/app/api/recurring-bills/route';
import {
  PATCH as updateBillRoute,
  DELETE as deleteBillRoute,
} from '../src/app/api/recurring-bills/[id]/route';
import { POST as payBillRoute } from '../src/app/api/recurring-bills/[id]/pay/route';

describe('F-10: Recurring Bills & Monthly Due Reminder (AC-25..AC-27 / TEST-25..TEST-27)', () => {
  const USER1_ID = 'u10-1111-1111-1111-111111111111';
  const USER2_ID = 'u10-2222-2222-2222-222222222222';
  const ADMIN_ID = 'u10-9999-9999-9999-999999999999';

  const EXPENSE_CAT_ID = 'c10-exp-1111-1111-111111111111';
  const INCOME_CAT_ID = 'c10-inc-2222-2222-222222222222';

  let user1Token = '';
  let user2Token = '';
  let adminToken = '';

  let walletMainId = '';
  let walletLowId = '';
  let walletArchivedId = '';
  let walletLockedId = '';
  let user2WalletId = '';

  function makeReq(
    url: string,
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    token?: string,
    body?: Record<string, unknown>
  ): NextRequest {
    const headers: Record<string, string> = {};
    if (token) {
      headers.cookie = `candycash_session=${token}`;
    }
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    return new NextRequest(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  }

  beforeAll(async () => {
    const hash = await bcrypt.hash('password123', 10);

    await prisma.user.upsert({
      where: { email: 'f10_user1@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: USER1_ID,
        email: 'f10_user1@candycash.local',
        passwordHash: hash,
        fullName: 'F10 Bill Owner',
        role: 'USER',
        monthlyBudgetTarget: 20000,
      },
    });

    await prisma.user.upsert({
      where: { email: 'f10_user2@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: USER2_ID,
        email: 'f10_user2@candycash.local',
        passwordHash: hash,
        fullName: 'F10 Other User',
        role: 'USER',
      },
    });

    await prisma.user.upsert({
      where: { email: 'f10_admin@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: ADMIN_ID,
        email: 'f10_admin@candycash.local',
        passwordHash: hash,
        fullName: 'F10 System Admin',
        role: 'ADMIN',
      },
    });

    await prisma.category.upsert({
      where: { id: EXPENSE_CAT_ID },
      update: {},
      create: {
        id: EXPENSE_CAT_ID,
        name: 'F10 Utilities (Expense)',
        type: 'EXPENSE',
        icon: 'home',
        isSystem: true,
      },
    });

    await prisma.category.upsert({
      where: { id: INCOME_CAT_ID },
      update: {},
      create: {
        id: INCOME_CAT_ID,
        name: 'F10 Salary (Income)',
        type: 'INCOME',
        icon: 'briefcase',
        isSystem: true,
      },
    });

    user1Token = await signSessionToken({
      userId: USER1_ID,
      email: 'f10_user1@candycash.local',
      fullName: 'F10 Bill Owner',
      role: 'USER',
    });

    user2Token = await signSessionToken({
      userId: USER2_ID,
      email: 'f10_user2@candycash.local',
      fullName: 'F10 Other User',
      role: 'USER',
    });

    adminToken = await signSessionToken({
      userId: ADMIN_ID,
      email: 'f10_admin@candycash.local',
      fullName: 'F10 System Admin',
      role: 'ADMIN',
    });
  });

  beforeEach(async () => {
    await prisma.recurringBill.deleteMany({ where: { userId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.fiscalPeriod.deleteMany({ where: { userId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.budgetEnvelope.deleteMany({ where: { userId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.transaction.deleteMany({ where: { createdById: { in: [USER1_ID, USER2_ID] } } });
    await prisma.wallet.deleteMany({ where: { ownerId: { in: [USER1_ID, USER2_ID] } } });

    const pinHash = await bcrypt.hash('2580', 10);

    const wMain = await prisma.wallet.create({
      data: { ownerId: USER1_ID, name: 'F10 Main Bank', walletType: 'BANK', balance: 10000 },
    });
    const wLow = await prisma.wallet.create({
      data: { ownerId: USER1_ID, name: 'F10 Pocket Cash', walletType: 'CASH', balance: 200 },
    });
    const wArch = await prisma.wallet.create({
      data: {
        ownerId: USER1_ID,
        name: 'F10 Archived Folder',
        walletType: 'POCKET',
        balance: 5000,
        isArchived: true,
      },
    });
    const wLocked = await prisma.wallet.create({
      data: {
        ownerId: USER1_ID,
        name: 'F10 PIN Vault',
        walletType: 'POCKET',
        balance: 5000,
        isLocked: true,
        pinHash,
      },
    });
    const wU2 = await prisma.wallet.create({
      data: { ownerId: USER2_ID, name: 'User2 Wallet', walletType: 'BANK', balance: 5000 },
    });

    walletMainId = wMain.id;
    walletLowId = wLow.id;
    walletArchivedId = wArch.id;
    walletLockedId = wLocked.id;
    user2WalletId = wU2.id;
  });

  afterAll(async () => {
    await prisma.recurringBill.deleteMany({ where: { userId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.fiscalPeriod.deleteMany({ where: { userId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.budgetEnvelope.deleteMany({ where: { userId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.transaction.deleteMany({ where: { createdById: { in: [USER1_ID, USER2_ID] } } });
    await prisma.wallet.deleteMany({ where: { ownerId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.category.deleteMany({ where: { id: { in: [EXPENSE_CAT_ID, INCOME_CAT_ID] } } });
    await prisma.user.deleteMany({ where: { id: { in: [USER1_ID, USER2_ID, ADMIN_ID] } } });
  });

  // =========================================================================
  // TEST-25 (AC-25): Recurring Bill CRUD, Due-Day Clamping & Ownership/RBAC
  // =========================================================================
  describe('TEST-25 (AC-25): Recurring Bill CRUD, Due-Day Clamping & RBAC Isolation', () => {
    it('blocks unauthenticated guests (401) and ADMIN role (403) across recurring-bill endpoints', async () => {
      const guestRes = await listBillsRoute(makeReq('http://localhost/api/recurring-bills', 'GET'));
      expect(guestRes.status).toBe(401);

      const adminListRes = await listBillsRoute(
        makeReq('http://localhost/api/recurring-bills', 'GET', adminToken)
      );
      expect(adminListRes.status).toBe(403);

      const adminCreateRes = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', adminToken, {
          title: 'Admin Probe',
          amount: 100,
          walletId: walletMainId,
          categoryId: EXPENSE_CAT_ID,
          dueDayOfMonth: 15,
        })
      );
      expect(adminCreateRes.status).toBe(403);
    });

    it('validates amount (>0, <=2 decimals), dueDay (1..31), EXPENSE category, and wallet ownership', async () => {
      const badAmount = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', user1Token, {
          title: 'Bad Amount',
          amount: -50,
          walletId: walletMainId,
          categoryId: EXPENSE_CAT_ID,
          dueDayOfMonth: 15,
        })
      );
      expect(badAmount.status).toBe(400);
      expect((await badAmount.json()).code).toBe('INVALID_AMOUNT');

      const badPrecision = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', user1Token, {
          title: 'Bad Precision',
          amount: 12.345,
          walletId: walletMainId,
          categoryId: EXPENSE_CAT_ID,
          dueDayOfMonth: 15,
        })
      );
      expect(badPrecision.status).toBe(400);
      expect((await badPrecision.json()).code).toBe('INVALID_AMOUNT');

      const badDueDay = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', user1Token, {
          title: 'Bad Due Day',
          amount: 500,
          walletId: walletMainId,
          categoryId: EXPENSE_CAT_ID,
          dueDayOfMonth: 32,
        })
      );
      expect(badDueDay.status).toBe(400);
      expect((await badDueDay.json()).code).toBe('INVALID_DUE_DAY');

      const incomeCat = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', user1Token, {
          title: 'Invalid Income Category',
          amount: 500,
          walletId: walletMainId,
          categoryId: INCOME_CAT_ID,
          dueDayOfMonth: 15,
        })
      );
      expect(incomeCat.status).toBe(422);
      expect((await incomeCat.json()).code).toBe('INVALID_BILL_CATEGORY');

      const crossUserWallet = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', user1Token, {
          title: 'Stolen Wallet',
          amount: 500,
          walletId: user2WalletId,
          categoryId: EXPENSE_CAT_ID,
          dueDayOfMonth: 15,
        })
      );
      expect(crossUserWallet.status).toBe(403);

      const archivedWallet = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', user1Token, {
          title: 'Archived Wallet Bill',
          amount: 500,
          walletId: walletArchivedId,
          categoryId: EXPENSE_CAT_ID,
          dueDayOfMonth: 15,
        })
      );
      expect(archivedWallet.status).toBe(400);
      expect((await archivedWallet.json()).code).toBe('WALLET_ARCHIVED');
    });

    it('supports full CRUD, clamps dueDay=31 on Nov (30) & Feb (28), blocks cross-user mutations, and never leaks pinHash', async () => {
      // Create bill on PIN-locked wallet with dueDayOfMonth = 31
      const createRes = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', user1Token, {
          title: 'Dorm Rent',
          amount: 4500,
          walletId: walletLockedId,
          categoryId: EXPENSE_CAT_ID,
          dueDayOfMonth: 31,
          remindDaysBefore: 3,
        })
      );
      expect(createRes.status).toBe(201);
      const createdJson = await createRes.json();
      expect(createdJson.success).toBe(true);
      const billId = createdJson.data.id as string;
      expect(createdJson.data.wallet.isLocked).toBe(true);
      expect(createdJson.data.wallet.pinHash).toBeUndefined();

      // List in November (30 days): dueDay 31 clamps to 30, Nov 28 => DUE_SOON (2 days left)
      const novRes = await listBillsRoute(
        makeReq('http://localhost/api/recurring-bills?referenceDate=2026-11-28', 'GET', user1Token)
      );
      expect(novRes.status).toBe(200);
      const novJson = await novRes.json();
      expect(novJson.data.bills).toHaveLength(1);
      expect(novJson.data.bills[0].effectiveDueDay).toBe(30);
      expect(novJson.data.bills[0].effectiveDueDate).toBe('2026-11-30');
      expect(novJson.data.bills[0].dueStatus).toBe('DUE_SOON');
      expect(novJson.data.bills[0].wallet.pinHash).toBeUndefined();

      // List in February 2026 (28 days): dueDay 31 clamps to 28, Feb 28 => DUE_SOON (0 days left)
      const febRes = await listBillsRoute(
        makeReq('http://localhost/api/recurring-bills?referenceDate=2026-02-28', 'GET', user1Token)
      );
      const febJson = await febRes.json();
      expect(febJson.data.bills[0].effectiveDueDay).toBe(28);
      expect(febJson.data.bills[0].effectiveDueDate).toBe('2026-02-28');
      expect(febJson.data.bills[0].dueStatus).toBe('DUE_SOON');

      // Cross-user PATCH & DELETE must fail with 403
      const hijackPatch = await updateBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}`, 'PATCH', user2Token, {
          title: 'Hijacked',
        }),
        { params: { id: billId } }
      );
      expect(hijackPatch.status).toBe(403);

      const hijackDelete = await deleteBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}`, 'DELETE', user2Token),
        { params: { id: billId } }
      );
      expect(hijackDelete.status).toBe(403);

      // Owner PATCH updates amount, dueDay, and pauses bill
      const patchRes = await updateBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}`, 'PATCH', user1Token, {
          title: 'Dorm Rent Updated',
          amount: 4600,
          dueDayOfMonth: 10,
          isActive: false,
        }),
        { params: { id: billId } }
      );
      expect(patchRes.status).toBe(200);
      const patchJson = await patchRes.json();
      expect(patchJson.data.title).toBe('Dorm Rent Updated');
      expect(patchJson.data.amount).toBe(4600);
      expect(patchJson.data.isActive).toBe(false);
      expect(patchJson.data.dueStatus).toBe('PAUSED');

      // Owner DELETE removes template cleanly
      const delRes = await deleteBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}`, 'DELETE', user1Token),
        { params: { id: billId } }
      );
      expect(delRes.status).toBe(200);

      const afterList = await listBillsRoute(
        makeReq('http://localhost/api/recurring-bills', 'GET', user1Token)
      );
      expect((await afterList.json()).data.bills).toHaveLength(0);
    });
  });

  // =========================================================================
  // TEST-26 (AC-26): Atomic Bill Payment & Duplicate-Month 409 Guard
  // =========================================================================
  describe('TEST-26 (AC-26): Atomic Bill Payment & Duplicate-Month Guard', () => {
    it('requires confirmed: true, atomically debits wallet + records EXPENSE + marks lastPaidPeriod, and blocks duplicate payment in same YYYY-MM', async () => {
      const createRes = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', user1Token, {
          title: 'Internet Fiber',
          amount: 599,
          walletId: walletMainId,
          categoryId: EXPENSE_CAT_ID,
          dueDayOfMonth: 15,
        })
      );
      const billId = (await createRes.json()).data.id as string;

      // Missing confirmed: true -> 400 CONFIRMATION_REQUIRED
      const unconfirmedRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: false,
        }),
        { params: { id: billId } }
      );
      expect(unconfirmedRes.status).toBe(400);
      expect((await unconfirmedRes.json()).code).toBe('CONFIRMATION_REQUIRED');

      // Cross-user pay attempt -> 403 FORBIDDEN
      const crossPay = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user2Token, {
          confirmed: true,
        }),
        { params: { id: billId } }
      );
      expect(crossPay.status).toBe(403);

      // Valid confirmed pay for 2026-12
      const payRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          transactionDate: '2026-12-12T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(payRes.status).toBe(200);
      const payJson = await payRes.json();
      expect(payJson.success).toBe(true);
      expect(payJson.data.bill.lastPaidPeriod).toBe('2026-12');
      expect(payJson.data.bill.dueStatus).toBe('PAID');
      expect(payJson.data.transaction.type).toBe('EXPENSE');
      expect(payJson.data.transaction.amount).toBe(599);
      expect(payJson.data.walletBalanceAfter).toBe(9401);

      // Verify wallet balance & ledger row persisted in DB
      const walletAfter = await prisma.wallet.findUnique({ where: { id: walletMainId } });
      expect(walletAfter?.balance).toBe(9401);
      const txCount = await prisma.transaction.count({
        where: { createdById: USER1_ID, type: 'EXPENSE', amount: 599 },
      });
      expect(txCount).toBe(1);

      // Duplicate payment in same period (2026-12) -> 409 BILL_ALREADY_PAID_THIS_PERIOD
      const dupPayRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          transactionDate: '2026-12-14T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(dupPayRes.status).toBe(409);
      expect((await dupPayRes.json()).code).toBe('BILL_ALREADY_PAID_THIS_PERIOD');

      // Balance & tx count must remain completely untouched after duplicate rejection
      const walletStill = await prisma.wallet.findUnique({ where: { id: walletMainId } });
      expect(walletStill?.balance).toBe(9401);
      const txCountStill = await prisma.transaction.count({
        where: { createdById: USER1_ID, type: 'EXPENSE' },
      });
      expect(txCountStill).toBe(1);

      // Paying in next month (2027-01) succeeds cleanly
      const nextMonthRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          transactionDate: '2027-01-14T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(nextMonthRes.status).toBe(200);
      const nextMonthJson = await nextMonthRes.json();
      expect(nextMonthJson.data.bill.lastPaidPeriod).toBe('2027-01');
      expect(nextMonthJson.data.walletBalanceAfter).toBe(8802);

      // Deleting bill template preserves historical paid transactions
      const delRes = await deleteBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}`, 'DELETE', user1Token),
        { params: { id: billId } }
      );
      expect(delRes.status).toBe(200);
      const historicalTxs = await prisma.transaction.count({
        where: { createdById: USER1_ID, type: 'EXPENSE' },
      });
      expect(historicalTxs).toBe(2);
    });
  });

  // =========================================================================
  // TEST-27 (AC-27): Cross-Feature Guard Preservation (BR-02/06/08/09 & F-07)
  // =========================================================================
  describe('TEST-27 (AC-27): Cross-Feature Guard Preservation on Bill Payment', () => {
    it('enforces BR-02 overdraft (422), BR-06 archived wallet (400), and BR-09 PIN lock (403 -> 200 with valid PIN)', async () => {
      const createRes = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', user1Token, {
          title: 'Electricity Bill',
          amount: 1200,
          walletId: walletLowId, // balance 200 < 1200
          categoryId: EXPENSE_CAT_ID,
          dueDayOfMonth: 20,
        })
      );
      const billId = (await createRes.json()).data.id as string;

      // 1) BR-02 Overdraft on low-balance wallet -> 422 INSUFFICIENT_BALANCE
      const overdraftRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          transactionDate: '2026-12-20T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(overdraftRes.status).toBe(422);
      expect((await overdraftRes.json()).code).toBe('INSUFFICIENT_BALANCE');

      // 2) BR-06 Archived wallet override -> 400 WALLET_ARCHIVED
      const archivedRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          walletId: walletArchivedId,
          transactionDate: '2026-12-20T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(archivedRes.status).toBe(400);
      expect((await archivedRes.json()).code).toBe('WALLET_ARCHIVED');

      // 3) BR-09 PIN-locked wallet without PIN -> 403 FOLDER_LOCKED_PIN_REQUIRED
      const missingPinRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          walletId: walletLockedId,
          transactionDate: '2026-12-20T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(missingPinRes.status).toBe(403);
      expect((await missingPinRes.json()).code).toBe('FOLDER_LOCKED_PIN_REQUIRED');

      // 4) BR-09 Wrong PIN -> 403 INVALID_WALLET_PIN
      const wrongPinRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          walletId: walletLockedId,
          pin: '0000',
          transactionDate: '2026-12-20T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(wrongPinRes.status).toBe(403);
      expect((await wrongPinRes.json()).code).toBe('INVALID_WALLET_PIN');

      // 5) Correct PIN -> 200 OK and zero pinHash leak
      const okPinRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          walletId: walletLockedId,
          pin: '2580',
          transactionDate: '2026-12-20T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(okPinRes.status).toBe(200);
      const okPinJson = await okPinRes.json();
      expect(okPinJson.data.walletBalanceAfter).toBe(3800);
      expect(okPinJson.data.transaction.wallet.pinHash).toBeUndefined();
    });

    it('enforces F-07 over-budget confirmation (409 -> 200 with overBudgetConfirmed) and F-12 closed fiscal period (422 PERIOD_CLOSED)', async () => {
      // Create a 1,000 THB budget envelope on EXPENSE_CAT_ID
      await prisma.budgetEnvelope.create({
        data: {
          userId: USER1_ID,
          categoryId: EXPENSE_CAT_ID,
          monthlyLimit: 1000,
          alertThresholdPercent: 80,
        },
      });

      // Close fiscal period 2026-11 (CLOSED)
      await prisma.fiscalPeriod.create({
        data: {
          userId: USER1_ID,
          year: 2026,
          month: 11,
          status: 'CLOSED',
          closedAt: new Date(),
        },
      });

      const createRes = await createBillRoute(
        makeReq('http://localhost/api/recurring-bills', 'POST', user1Token, {
          title: 'Condo Maintenance',
          amount: 1500, // exceeds 1000 monthly envelope
          walletId: walletMainId,
          categoryId: EXPENSE_CAT_ID,
          dueDayOfMonth: 25,
        })
      );
      const billId = (await createRes.json()).data.id as string;

      // 1) F-12 / BR-08 Closed fiscal period (2026-11) -> 422 PERIOD_CLOSED
      const closedPeriodRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          overBudgetConfirmed: true,
          transactionDate: '2026-11-25T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(closedPeriodRes.status).toBe(422);
      expect((await closedPeriodRes.json()).code).toBe('PERIOD_CLOSED');

      // Ensure wallet and lastPaidPeriod remain untouched
      const billStillUnpaid = await prisma.recurringBill.findUnique({ where: { id: billId } });
      expect(billStillUnpaid?.lastPaidPeriod).toBeNull();

      // 2) F-07 Over-budget in OPEN period (2026-12) without overBudgetConfirmed -> 409 OVER_BUDGET_CONFIRMATION_REQUIRED
      const overBudgetRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          transactionDate: '2026-12-25T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(overBudgetRes.status).toBe(409);
      const overBudgetJson = await overBudgetRes.json();
      expect(overBudgetJson.code).toBe('OVER_BUDGET_CONFIRMATION_REQUIRED');
      expect(overBudgetJson.details.monthlyLimit).toBe(1000);
      expect(overBudgetJson.details.overByAmount).toBe(500);

      // Wallet balance untouched after 409
      const walletBeforeConfirm = await prisma.wallet.findUnique({ where: { id: walletMainId } });
      expect(walletBeforeConfirm?.balance).toBe(10000);

      // 3) Retry with overBudgetConfirmed: true -> 200 OK
      const confirmedOverBudgetRes = await payBillRoute(
        makeReq(`http://localhost/api/recurring-bills/${billId}/pay`, 'POST', user1Token, {
          confirmed: true,
          overBudgetConfirmed: true,
          transactionDate: '2026-12-25T12:00:00+07:00',
        }),
        { params: { id: billId } }
      );
      expect(confirmedOverBudgetRes.status).toBe(200);
      const confirmedJson = await confirmedOverBudgetRes.json();
      expect(confirmedJson.data.bill.lastPaidPeriod).toBe('2026-12');
      expect(confirmedJson.data.walletBalanceAfter).toBe(8500);
    });
  });
});
