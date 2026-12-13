import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { signSessionToken } from '../src/lib/auth';
import { computeLatencySummary } from '../src/lib/benchmark-stats';
import { GET as analyticsSummaryRoute } from '../src/app/api/analytics/summary/route';
import { GET as exportCsvRoute } from '../src/app/api/transactions/export/route';

describe('F-11: Financial Analytics Dashboard, UTF-8 BOM CSV Export & NFR-04 Latency (AC-28..AC-30 / TEST-28..TEST-30)', () => {
  const USER1_ID = 'u11-1111-1111-1111-111111111111';
  const USER2_ID = 'u11-2222-2222-2222-222222222222';
  const ADMIN_ID = 'u11-9999-9999-9999-999999999999';
  const BENCH_USER_ID = 'u11-7777-7777-7777-777777777777';

  const CAT_FOOD_ID = 'c11-food-1111-1111-111111111111';
  const CAT_TRANS_ID = 'c11-tran-2222-2222-222222222222';
  const CAT_SALARY_ID = 'c11-sal-3333-3333-333333333333';
  const CAT_FORMULA_ID = 'c11-frm-4444-4444-444444444444';

  let user1Token = '';
  let user2Token = '';
  let adminToken = '';

  let w1MainId = '';
  let w1FormulaId = '';
  let w2SecretId = '';

  function makeGet(url: string, token?: string): NextRequest {
    const headers: Record<string, string> = {};
    if (token) {
      headers.cookie = `candycash_session=${token}`;
    }
    return new NextRequest(url, { method: 'GET', headers });
  }

  beforeAll(async () => {
    const hash = await bcrypt.hash('password123', 10);

    await prisma.user.upsert({
      where: { email: 'f11_user1@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: USER1_ID,
        email: 'f11_user1@candycash.local',
        passwordHash: hash,
        fullName: 'F11 Analytics Owner',
        role: 'USER',
      },
    });

    await prisma.user.upsert({
      where: { email: 'f11_user2@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: USER2_ID,
        email: 'f11_user2@candycash.local',
        passwordHash: hash,
        fullName: 'F11 Private Peer',
        role: 'USER',
      },
    });

    await prisma.user.upsert({
      where: { email: 'f11_admin@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: ADMIN_ID,
        email: 'f11_admin@candycash.local',
        passwordHash: hash,
        fullName: 'F11 System Admin',
        role: 'ADMIN',
      },
    });

    await prisma.category.upsert({
      where: { id: CAT_FOOD_ID },
      update: {},
      create: {
        id: CAT_FOOD_ID,
        name: 'อาหารและเครื่องดื่ม (Food)',
        type: 'EXPENSE',
        icon: 'utensils',
        isSystem: true,
      },
    });

    await prisma.category.upsert({
      where: { id: CAT_TRANS_ID },
      update: {},
      create: {
        id: CAT_TRANS_ID,
        name: 'การเดินทาง (Transport)',
        type: 'EXPENSE',
        icon: 'car',
        isSystem: true,
      },
    });

    await prisma.category.upsert({
      where: { id: CAT_SALARY_ID },
      update: {},
      create: {
        id: CAT_SALARY_ID,
        name: 'เงินเดือน (Salary)',
        type: 'INCOME',
        icon: 'briefcase',
        isSystem: true,
      },
    });

    await prisma.category.upsert({
      where: { id: CAT_FORMULA_ID },
      update: {},
      create: {
        id: CAT_FORMULA_ID,
        name: '@SUM(A1:A5)',
        type: 'EXPENSE',
        icon: 'tag',
        isSystem: false,
        createdById: USER1_ID,
      },
    });

    user1Token = await signSessionToken({
      userId: USER1_ID,
      email: 'f11_user1@candycash.local',
      fullName: 'F11 Analytics Owner',
      role: 'USER',
    });

    user2Token = await signSessionToken({
      userId: USER2_ID,
      email: 'f11_user2@candycash.local',
      fullName: 'F11 Private Peer',
      role: 'USER',
    });

    adminToken = await signSessionToken({
      userId: ADMIN_ID,
      email: 'f11_admin@candycash.local',
      fullName: 'F11 System Admin',
      role: 'ADMIN',
    });
  });

  beforeEach(async () => {
    await prisma.transaction.deleteMany({
      where: { createdById: { in: [USER1_ID, USER2_ID, BENCH_USER_ID] } },
    });
    await prisma.wallet.deleteMany({
      where: { ownerId: { in: [USER1_ID, USER2_ID, BENCH_USER_ID] } },
    });

    const w1 = await prisma.wallet.create({
      data: { ownerId: USER1_ID, name: 'กระเป๋าหลัก (Main Bank)', walletType: 'BANK', balance: 25000 },
    });
    const w1Formula = await prisma.wallet.create({
      data: { ownerId: USER1_ID, name: '+FormulaWallet', walletType: 'CASH', balance: 3000 },
    });
    const w2 = await prisma.wallet.create({
      data: { ownerId: USER2_ID, name: 'User2 Confidential Vault', walletType: 'BANK', balance: 99999 },
    });

    w1MainId = w1.id;
    w1FormulaId = w1Formula.id;
    w2SecretId = w2.id;
  });

  afterAll(async () => {
    await prisma.transaction.deleteMany({
      where: { createdById: { in: [USER1_ID, USER2_ID, BENCH_USER_ID] } },
    });
    await prisma.wallet.deleteMany({
      where: { ownerId: { in: [USER1_ID, USER2_ID, BENCH_USER_ID] } },
    });
    await prisma.category.deleteMany({
      where: { id: { in: [CAT_FOOD_ID, CAT_TRANS_ID, CAT_SALARY_ID, CAT_FORMULA_ID] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [USER1_ID, USER2_ID, ADMIN_ID, BENCH_USER_ID] } },
    });
  });

  // =========================================================================
  // TEST-28 (AC-28): Monthly Analytics Summary, Daily Series, MoM & BR-07
  // =========================================================================
  describe('TEST-28 (AC-28): Monthly Cashflow Analytics, MoM Deltas & BR-07 Separation', () => {
    it('blocks guests (401), ADMIN role (403), and invalid month formats (400)', async () => {
      const guestRes = await analyticsSummaryRoute(
        makeGet('http://localhost/api/analytics/summary?month=2026-12')
      );
      expect(guestRes.status).toBe(401);

      const adminRes = await analyticsSummaryRoute(
        makeGet('http://localhost/api/analytics/summary?month=2026-12', adminToken)
      );
      expect(adminRes.status).toBe(403);

      const badMonthRes = await analyticsSummaryRoute(
        makeGet('http://localhost/api/analytics/summary?month=2026-13', user1Token)
      );
      expect(badMonthRes.status).toBe(400);
      expect((await badMonthRes.json()).code).toBe('INVALID_MONTH_FORMAT');
    });

    it('aggregates daily series, category shares, and MoM deltas while enforcing BR-07 and USER isolation', async () => {
      await prisma.transaction.createMany({
        data: [
          // USER1 Prior month (2026-11)
          {
            walletId: w1MainId,
            categoryId: CAT_SALARY_ID,
            createdById: USER1_ID,
            type: 'INCOME',
            amount: 10000,
            note: 'Nov salary',
            transactionDate: new Date('2026-11-05T10:00:00+07:00'),
          },
          {
            walletId: w1MainId,
            categoryId: CAT_FOOD_ID,
            createdById: USER1_ID,
            type: 'EXPENSE',
            amount: 2000,
            note: 'Nov groceries',
            transactionDate: new Date('2026-11-12T12:00:00+07:00'),
          },
          // USER1 Target month (2026-12)
          {
            walletId: w1MainId,
            categoryId: CAT_SALARY_ID,
            createdById: USER1_ID,
            type: 'INCOME',
            amount: 12000,
            note: 'Dec salary',
            transactionDate: new Date('2026-12-01T09:00:00+07:00'),
          },
          {
            walletId: w1MainId,
            categoryId: CAT_FOOD_ID,
            createdById: USER1_ID,
            type: 'EXPENSE',
            amount: 1500,
            note: 'Dec dining',
            transactionDate: new Date('2026-12-10T12:00:00+07:00'),
          },
          {
            walletId: w1MainId,
            categoryId: CAT_TRANS_ID,
            createdById: USER1_ID,
            type: 'EXPENSE',
            amount: 1000,
            note: 'Dec BTS pass',
            transactionDate: new Date('2026-12-10T18:00:00+07:00'),
          },
          // Non-expense rows that MUST be excluded from totalExpense (BR-07)
          {
            walletId: w1MainId,
            targetWalletId: w1FormulaId,
            createdById: USER1_ID,
            type: 'TRANSFER_OUT',
            amount: 3000,
            note: 'Internal transfer out',
            transactionDate: new Date('2026-12-11T12:00:00+07:00'),
          },
          {
            walletId: w1FormulaId,
            targetWalletId: w1MainId,
            createdById: USER1_ID,
            type: 'TRANSFER_IN',
            amount: 3000,
            note: 'Internal transfer in',
            transactionDate: new Date('2026-12-11T12:00:00+07:00'),
          },
          {
            walletId: w1MainId,
            createdById: USER1_ID,
            type: 'SAVINGS_ALLOCATION',
            amount: 2000,
            note: 'Japan jar allocation',
            transactionDate: new Date('2026-12-12T12:00:00+07:00'),
          },
          // Cancelled expense row MUST be excluded
          {
            walletId: w1MainId,
            categoryId: CAT_FOOD_ID,
            createdById: USER1_ID,
            type: 'EXPENSE',
            amount: 9999,
            note: 'Cancelled mistake',
            transactionDate: new Date('2026-12-12T14:00:00+07:00'),
            isCancelled: true,
          },
          // USER2 confidential expense MUST NEVER leak to USER1
          {
            walletId: w2SecretId,
            categoryId: CAT_FOOD_ID,
            createdById: USER2_ID,
            type: 'EXPENSE',
            amount: 50000,
            note: 'USER2 PRIVATE',
            transactionDate: new Date('2026-12-10T12:00:00+07:00'),
          },
        ],
      });

      const res = await analyticsSummaryRoute(
        makeGet('http://localhost/api/analytics/summary?month=2026-12', user1Token)
      );
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      const d = json.data;
      expect(d.month).toBe('2026-12');
      expect(d.previousMonth).toBe('2026-11');
      expect(d.totalIncome).toBe(12000);
      expect(d.totalExpense).toBe(2500);
      expect(d.netCashflow).toBe(9500);
      expect(d.totalSavingsAllocated).toBe(2000);
      expect(d.totalTransferred).toBe(3000);
      expect(d.expenseChangePercent).toBe(25);
      expect(d.incomeChangePercent).toBe(20);
      expect(d.previousMonthComparison.expense).toEqual({
        current: 2500,
        previous: 2000,
        deltaAmount: 500,
        deltaPercent: 25,
      });
      expect(d.dailySeries).toHaveLength(31);
      expect(d.dailySeries[9]).toEqual({
        date: '2026-12-10',
        day: 10,
        income: 0,
        expense: 2500,
        net: -2500,
      });
      expect(d.categoryBreakdown).toHaveLength(2);
      expect(d.categoryBreakdown[0].sharePercent).toBe(60);
      expect(d.categoryBreakdown[1].sharePercent).toBe(40);

      // Zero prior-month check (2026-10 has 0 prior transactions -> deltaPercent === null)
      const zeroPrevRes = await analyticsSummaryRoute(
        makeGet('http://localhost/api/analytics/summary?month=2026-11', user1Token)
      );
      const zeroPrevJson = await zeroPrevRes.json();
      expect(zeroPrevJson.data.previousMonthComparison.expense.deltaPercent).toBeNull();
    });
  });

  // =========================================================================
  // TEST-29 (AC-29): UTF-8 BOM CSV Export, Formula Neutralization & Isolation
  // =========================================================================
  describe('TEST-29 (AC-29): UTF-8 BOM CSV Export, Ownership Isolation & Formula Sanitization', () => {
    it('blocks guests (401), ADMIN (403), cross-user walletId filters (403), and invalid date ranges (400)', async () => {
      const guestRes = await exportCsvRoute(makeGet('http://localhost/api/transactions/export'));
      expect(guestRes.status).toBe(401);

      const adminRes = await exportCsvRoute(
        makeGet('http://localhost/api/transactions/export', adminToken)
      );
      expect(adminRes.status).toBe(403);

      const crossWalletRes = await exportCsvRoute(
        makeGet(`http://localhost/api/transactions/export?walletId=${w2SecretId}`, user1Token)
      );
      expect(crossWalletRes.status).toBe(403);

      const badRangeRes = await exportCsvRoute(
        makeGet(
          'http://localhost/api/transactions/export?startDate=2026-12-20&endDate=2026-12-01',
          user1Token
        )
      );
      expect(badRangeRes.status).toBe(400);
      expect((await badRangeRes.json()).code).toBe('INVALID_DATE_RANGE');
    });

    it('exports UTF-8 BOM RFC-4180 CSV with Thai text, formula neutralization (=,+,-,@), filtering, and zero cross-user leakage', async () => {
      await prisma.transaction.createMany({
        data: [
          {
            walletId: w1FormulaId,
            categoryId: CAT_FORMULA_ID,
            createdById: USER1_ID,
            type: 'EXPENSE',
            amount: 150.75,
            note: '=CMD|\' /C calc\'!A0 ชานมไข่มุก',
            transactionDate: new Date('2026-12-10T10:00:00+07:00'),
          },
          {
            walletId: w1MainId,
            categoryId: CAT_FOOD_ID,
            createdById: USER1_ID,
            type: 'EXPENSE',
            amount: 320,
            note: '-2+3 มื้อเที่ยง, "พิเศษ"',
            transactionDate: new Date('2026-12-11T12:00:00+07:00'),
          },
          {
            walletId: w1MainId,
            categoryId: CAT_SALARY_ID,
            createdById: USER1_ID,
            type: 'INCOME',
            amount: 25000,
            note: 'เงินเดือนธันวาคม',
            transactionDate: new Date('2026-12-01T09:00:00+07:00'),
          },
          // USER2 secret row MUST NOT appear
          {
            walletId: w2SecretId,
            categoryId: CAT_FOOD_ID,
            createdById: USER2_ID,
            type: 'EXPENSE',
            amount: 8888,
            note: 'TOP_SECRET_USER2_LEDGER',
            transactionDate: new Date('2026-12-10T10:00:00+07:00'),
          },
        ],
      });

      const res = await exportCsvRoute(
        makeGet(
          'http://localhost/api/transactions/export?startDate=2026-12-01&endDate=2026-12-31',
          user1Token
        )
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/csv');
      expect(res.headers.get('content-type')).toContain('charset=utf-8');
      expect(res.headers.get('content-disposition')).toContain('attachment;');
      expect(res.headers.get('content-disposition')).toContain('.csv');

      // Verify exact UTF-8 BOM bytes (0xEF 0xBB 0xBF) on the wire (Fetch res.text() strips BOM per WHATWG spec)
      const rawBytes = new Uint8Array(await res.arrayBuffer());
      expect(Array.from(rawBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      const csvText = new TextDecoder('utf-8', { ignoreBOM: true }).decode(rawBytes);
      expect(csvText.startsWith('\uFEFF')).toBe(true);
      expect(csvText).toContain('ชานมไข่มุก');
      expect(csvText).toContain('เงินเดือนธันวาคม');
      // Formula injection cells neutralized with leading single quote
      expect(csvText).toContain('"\'+FormulaWallet"');
      expect(csvText).toContain('"\'@SUM(A1:A5)"');
      expect(csvText).toContain('"\'=CMD|\' /C calc\'!A0 ชานมไข่มุก"');
      expect(csvText).toContain('"\'-2+3 มื้อเที่ยง, ""พิเศษ"""');
      // Zero cross-user leakage
      expect(csvText).not.toContain('TOP_SECRET_USER2_LEDGER');
      expect(csvText).not.toContain('User2 Confidential Vault');

      // Filtered export: type=EXPENSE & walletId=w1MainId returns only 1 data row + header
      const filteredRes = await exportCsvRoute(
        makeGet(
          `http://localhost/api/transactions/export?walletId=${w1MainId}&type=EXPENSE`,
          user1Token
        )
      );
      expect(filteredRes.status).toBe(200);
      const filteredText = await filteredRes.text();
      const filteredLines = filteredText.trim().split('\r\n');
      expect(filteredLines).toHaveLength(2);
      expect(filteredLines[0]).toBe('Date,Type,Amount,Wallet,Category,TargetWallet,Note,Status');
      expect(filteredLines[1]).toContain('320.00');
    });
  });

  // =========================================================================
  // TEST-30 (AC-30 / NFR-04): GET /api/analytics/summary 1,000-Row p95 < 300ms
  // =========================================================================
  describe('TEST-30 (AC-30 / NFR-04): Analytics Summary Latency Benchmark on 1,000 Rows', () => {
    it('executes GET /api/analytics/summary with p95 < 300ms across 30 warmed runs on 1,000 transactions', async () => {
      const hash = await bcrypt.hash('BenchF11Pass123!', 10);
      await prisma.user.upsert({
        where: { email: 'f11_bench@candycash.local' },
        update: { passwordHash: hash },
        create: {
          id: BENCH_USER_ID,
          email: 'f11_bench@candycash.local',
          passwordHash: hash,
          fullName: 'F11 Latency Bench',
          role: 'USER',
        },
      });

      const benchWallet = await prisma.wallet.create({
        data: {
          ownerId: BENCH_USER_ID,
          name: 'Bench Wallet',
          walletType: 'BANK',
          balance: 500000,
        },
      });

      const now = new Date();
      const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const rows = Array.from({ length: 1000 }, (_, i) => ({
        walletId: benchWallet.id,
        categoryId: i % 2 === 0 ? CAT_FOOD_ID : CAT_TRANS_ID,
        createdById: BENCH_USER_ID,
        type: i % 10 === 0 ? 'INCOME' : i % 15 === 0 ? 'SAVINGS_ALLOCATION' : 'EXPENSE',
        amount: Number((50 + (i % 200) * 1.25).toFixed(2)),
        note: `Analytics bench row #${i + 1}`,
        transactionDate: new Date(now.getTime() - (i % 60) * 86_400_000),
        isCancelled: i % 25 === 0,
      }));
      await prisma.transaction.createMany({ data: rows });

      const benchToken = await signSessionToken({
        userId: BENCH_USER_ID,
        email: 'f11_bench@candycash.local',
        fullName: 'F11 Latency Bench',
        role: 'USER',
      });

      const targetUrl = `http://localhost/api/analytics/summary?month=${monthKey}`;
      for (let w = 0; w < 3; w++) {
        const warm = await analyticsSummaryRoute(makeGet(targetUrl, benchToken));
        expect(warm.status).toBe(200);
      }

      const durationsMs: number[] = [];
      for (let i = 0; i < 30; i++) {
        const t0 = performance.now();
        const res = await analyticsSummaryRoute(makeGet(targetUrl, benchToken));
        const dt = performance.now() - t0;
        expect(res.status).toBe(200);
        durationsMs.push(dt);
      }

      const stats = computeLatencySummary(durationsMs);
      expect(stats.p95Ms).toBeLessThan(300);
    }, 30000);
  });
});
