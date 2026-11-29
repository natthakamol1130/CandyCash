import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { signSessionToken } from '../src/lib/auth';
import { POST as transferPostRoute, GET as transferGetRoute } from '../src/app/api/transfers/route';
import { GET as budgetGetRoute } from '../src/app/api/budget/route';
import { GET as listTransactionsRoute } from '../src/app/api/transactions/route';
import { POST as cancelRoute } from '../src/app/api/transactions/[id]/cancel/route';
import { POST as moveRoute } from '../src/app/api/transactions/[id]/move/route';
import { POST as restoreRoute } from '../src/app/api/transactions/[id]/restore/route';

describe('F-08: Atomic Inter-Wallet Transfer & Distinct Non-Expense Ledger Guard (AC-18, AC-19 / TEST-18, TEST-19)', () => {
  const USER1_ID = 'u08-1111-1111-1111-111111111111';
  const USER2_ID = 'u08-2222-2222-2222-222222222222';
  const ADMIN_ID = 'u08-9999-9999-9999-999999999999';

  let user1Token: string;
  let user2Token: string;
  let adminToken: string;

  let walletAId: string;
  let walletBId: string;
  let archivedWalletCId: string;
  let lockedWalletEId: string;
  let user2WalletDId: string;
  let foodCategoryId: string;

  beforeAll(async () => {
    const hash = await bcrypt.hash('password123', 10);

    await prisma.user.upsert({
      where: { email: 'f08_user1@candycash.local' },
      update: { passwordHash: hash, monthlyBudgetTarget: 10000 },
      create: {
        id: USER1_ID,
        email: 'f08_user1@candycash.local',
        passwordHash: hash,
        fullName: 'F08 Transfer Owner',
        role: 'USER',
        monthlyBudgetTarget: 10000,
      },
    });

    await prisma.user.upsert({
      where: { email: 'f08_user2@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: USER2_ID,
        email: 'f08_user2@candycash.local',
        passwordHash: hash,
        fullName: 'F08 Other User',
        role: 'USER',
      },
    });

    await prisma.user.upsert({
      where: { email: 'f08_admin@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: ADMIN_ID,
        email: 'f08_admin@candycash.local',
        passwordHash: hash,
        fullName: 'F08 System Admin',
        role: 'ADMIN',
      },
    });

    user1Token = await signSessionToken({
      userId: USER1_ID,
      email: 'f08_user1@candycash.local',
      fullName: 'F08 Transfer Owner',
      role: 'USER',
    });

    user2Token = await signSessionToken({
      userId: USER2_ID,
      email: 'f08_user2@candycash.local',
      fullName: 'F08 Other User',
      role: 'USER',
    });

    adminToken = await signSessionToken({
      userId: ADMIN_ID,
      email: 'f08_admin@candycash.local',
      fullName: 'F08 System Admin',
      role: 'ADMIN',
    });

    let foodCat = await prisma.category.findFirst({ where: { type: 'EXPENSE' } });
    if (!foodCat) {
      foodCat = await prisma.category.create({
        data: { name: 'F08 Food Expense', type: 'EXPENSE', icon: 'utensils', isSystem: true },
      });
    }
    foodCategoryId = foodCat.id;
  });

  beforeEach(async () => {
    await prisma.transaction.deleteMany({
      where: { createdById: { in: [USER1_ID, USER2_ID] } },
    });
    await prisma.budgetEnvelope.deleteMany({
      where: { userId: USER1_ID },
    });
    await prisma.wallet.deleteMany({
      where: { ownerId: { in: [USER1_ID, USER2_ID] } },
    });

    const wA = await prisma.wallet.create({
      data: {
        ownerId: USER1_ID,
        name: 'Wallet A (Main Bank)',
        walletType: 'BANK',
        balance: 1000.0,
        isArchived: false,
      },
    });
    walletAId = wA.id;

    const wB = await prisma.wallet.create({
      data: {
        ownerId: USER1_ID,
        name: 'Wallet B (Daily Cash)',
        walletType: 'CASH',
        balance: 500.0,
        isArchived: false,
      },
    });
    walletBId = wB.id;

    const wC = await prisma.wallet.create({
      data: {
        ownerId: USER1_ID,
        name: 'Wallet C (Archived)',
        walletType: 'POCKET',
        balance: 200.0,
        isArchived: true,
      },
    });
    archivedWalletCId = wC.id;

    const pinHash = await bcrypt.hash('2468', 10);
    const wE = await prisma.wallet.create({
      data: {
        ownerId: USER1_ID,
        name: 'Wallet E (PIN Locked)',
        walletType: 'POCKET',
        balance: 800.0,
        isArchived: false,
        isLocked: true,
        pinHash,
      },
    });
    lockedWalletEId = wE.id;

    const wD = await prisma.wallet.create({
      data: {
        ownerId: USER2_ID,
        name: 'User2 Wallet D',
        walletType: 'BANK',
        balance: 500.0,
        isArchived: false,
      },
    });
    user2WalletDId = wD.id;
  });

  afterAll(async () => {
    await prisma.transaction.deleteMany({
      where: { createdById: { in: [USER1_ID, USER2_ID] } },
    });
    await prisma.budgetEnvelope.deleteMany({
      where: { userId: USER1_ID },
    });
    await prisma.wallet.deleteMany({
      where: { ownerId: { in: [USER1_ID, USER2_ID] } },
    });
  });

  function makeTransferReq(body: Record<string, unknown>, token?: string) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.cookie = `candycash_session=${token}`;
    return new NextRequest('http://localhost:3000/api/transfers', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  }

  describe('TEST-18 / AC-18: Atomic Inter-Wallet Transfer, Concurrency & Security Guards', () => {
    it('transfers funds atomically between two owned wallets with linked TRANSFER_OUT/TRANSFER_IN records and zero net drift', async () => {
      const res = await transferPostRoute(
        makeTransferReq(
          {
            fromWalletId: walletAId,
            toWalletId: walletBId,
            amount: 400.0,
            note: 'Move funds to daily cash',
          },
          user1Token
        )
      );

      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.transferGroupId).toBeTruthy();
      expect(json.data.fromWallet.balanceAfter).toBe(600);
      expect(json.data.toWallet.balanceAfter).toBe(900);
      expect('pinHash' in json.data.fromWallet).toBe(false);
      expect('pinHash' in json.data.toWallet).toBe(false);

      const [freshA, freshB] = await Promise.all([
        prisma.wallet.findUnique({ where: { id: walletAId } }),
        prisma.wallet.findUnique({ where: { id: walletBId } }),
      ]);
      expect(freshA?.balance).toBe(600);
      expect(freshB?.balance).toBe(900);
      expect((freshA?.balance ?? 0) + (freshB?.balance ?? 0)).toBe(1500);

      const legs = await prisma.transaction.findMany({
        where: { transferGroupId: json.data.transferGroupId },
      });
      expect(legs).toHaveLength(2);
      expect(legs.map((l) => l.type).sort()).toEqual(['TRANSFER_IN', 'TRANSFER_OUT']);

      // GET /api/transfers lists sanitized transfer history
      const listReq = new NextRequest('http://localhost:3000/api/transfers', {
        headers: { cookie: `candycash_session=${user1Token}` },
      });
      const listRes = await transferGetRoute(listReq);
      expect(listRes.status).toBe(200);
      const listJson = await listRes.json();
      expect(listJson.data.transfers).toHaveLength(1);
      expect(listJson.data.transfers[0].transferGroupId).toBe(json.data.transferGroupId);
      expect('pinHash' in listJson.data.transfers[0].wallet).toBe(false);
    });

    it('prevents overdraft under concurrent Promise.all transfer requests (BR-02 / NFR-02)', async () => {
      // Wallet A starts at 1000; first transfer 400 leaves 600
      const initRes = await transferPostRoute(
        makeTransferReq({ fromWalletId: walletAId, toWalletId: walletBId, amount: 400 }, user1Token)
      );
      expect(initRes.status).toBe(201);

      // Fire two concurrent 500 transfers against remaining 600 -> exactly one 201 and one 422
      const [r1, r2] = await Promise.all([
        transferPostRoute(
          makeTransferReq({ fromWalletId: walletAId, toWalletId: walletBId, amount: 500 }, user1Token)
        ),
        transferPostRoute(
          makeTransferReq({ fromWalletId: walletAId, toWalletId: walletBId, amount: 500 }, user1Token)
        ),
      ]);

      const statuses = [r1.status, r2.status].sort();
      expect(statuses).toEqual([201, 422]);

      const failedRes = r1.status === 422 ? r1 : r2;
      const failedJson = await failedRes.json();
      expect(failedJson.code).toBe('INSUFFICIENT_BALANCE');

      const [freshA, freshB] = await Promise.all([
        prisma.wallet.findUnique({ where: { id: walletAId } }),
        prisma.wallet.findUnique({ where: { id: walletBId } }),
      ]);
      expect(freshA?.balance).toBe(100);
      expect(freshB?.balance).toBe(1400);
    });

    it('rejects same-wallet (400), archived wallet (400), invalid amount (400), cross-user (403), and ADMIN (403)', async () => {
      const sameRes = await transferPostRoute(
        makeTransferReq({ fromWalletId: walletAId, toWalletId: walletAId, amount: 100 }, user1Token)
      );
      expect(sameRes.status).toBe(400);
      expect((await sameRes.json()).code).toBe('SAME_WALLET_TRANSFER');

      const archivedRes = await transferPostRoute(
        makeTransferReq(
          { fromWalletId: walletAId, toWalletId: archivedWalletCId, amount: 100 },
          user1Token
        )
      );
      expect(archivedRes.status).toBe(400);
      expect((await archivedRes.json()).code).toBe('WALLET_ARCHIVED');

      const badAmountRes = await transferPostRoute(
        makeTransferReq({ fromWalletId: walletAId, toWalletId: walletBId, amount: -50 }, user1Token)
      );
      expect(badAmountRes.status).toBe(400);
      expect((await badAmountRes.json()).code).toBe('INVALID_AMOUNT');

      const precisionRes = await transferPostRoute(
        makeTransferReq(
          { fromWalletId: walletAId, toWalletId: walletBId, amount: 10.123 },
          user1Token
        )
      );
      expect(precisionRes.status).toBe(400);
      expect((await precisionRes.json()).code).toBe('INVALID_AMOUNT');

      const crossUserRes = await transferPostRoute(
        makeTransferReq(
          { fromWalletId: walletAId, toWalletId: user2WalletDId, amount: 100 },
          user1Token
        )
      );
      expect(crossUserRes.status).toBe(403);

      const otherSourceRes = await transferPostRoute(
        makeTransferReq(
          { fromWalletId: walletAId, toWalletId: walletBId, amount: 100 },
          user2Token
        )
      );
      expect(otherSourceRes.status).toBe(403);

      const adminRes = await transferPostRoute(
        makeTransferReq(
          { fromWalletId: walletAId, toWalletId: walletBId, amount: 100 },
          adminToken
        )
      );
      expect(adminRes.status).toBe(403);
    });

    it('enforces BR-09 PIN lock on locked source wallet while allowing TRANSFER_IN into locked wallet', async () => {
      // Missing PIN on locked source -> 403 FOLDER_LOCKED_PIN_REQUIRED
      const noPinRes = await transferPostRoute(
        makeTransferReq(
          { fromWalletId: lockedWalletEId, toWalletId: walletBId, amount: 200 },
          user1Token
        )
      );
      expect(noPinRes.status).toBe(403);
      expect((await noPinRes.json()).code).toBe('FOLDER_LOCKED_PIN_REQUIRED');

      // Wrong PIN -> 403 INVALID_WALLET_PIN
      const wrongPinRes = await transferPostRoute(
        makeTransferReq(
          { fromWalletId: lockedWalletEId, toWalletId: walletBId, amount: 200, pin: '9999' },
          user1Token
        )
      );
      expect(wrongPinRes.status).toBe(403);
      expect((await wrongPinRes.json()).code).toBe('INVALID_WALLET_PIN');

      // Valid PIN -> 201 and never exposes pinHash
      const okPinRes = await transferPostRoute(
        makeTransferReq(
          { fromWalletId: lockedWalletEId, toWalletId: walletBId, amount: 200, pin: '2468' },
          user1Token
        )
      );
      expect(okPinRes.status).toBe(201);
      const okJson = await okPinRes.json();
      expect(okJson.data.fromWallet.balanceAfter).toBe(600);
      expect('pinHash' in okJson.data.fromWallet).toBe(false);

      // Transfer INTO locked wallet without PIN is allowed (BR-09 spending lock only)
      const intoLockedRes = await transferPostRoute(
        makeTransferReq(
          { fromWalletId: walletAId, toWalletId: lockedWalletEId, amount: 150 },
          user1Token
        )
      );
      expect(intoLockedRes.status).toBe(201);
      expect((await intoLockedRes.json()).data.toWallet.balanceAfter).toBe(750);
    });
  });

  describe('TEST-19 / AC-19: BR-07 Non-Expense Separation, 5-Type Filter & Single-Leg Tamper Guard', () => {
    it('excludes inter-wallet transfers from /api/budget spentThisMonth, dailySafeToSpend, and categoryBreakdown (BR-07)', async () => {
      // Record a real 200 EXPENSE so baseline is non-zero
      await prisma.transaction.create({
        data: {
          walletId: walletBId,
          categoryId: foodCategoryId,
          createdById: USER1_ID,
          type: 'EXPENSE',
          amount: 200,
          note: 'Baseline lunch',
        },
      });

      const beforeBudgetRes = await budgetGetRoute(
        new NextRequest('http://localhost:3000/api/budget', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      const beforeBudget = (await beforeBudgetRes.json()).data;
      expect(beforeBudget.spentThisMonth).toBe(200);

      // Execute a 600 inter-wallet transfer
      const txRes = await transferPostRoute(
        makeTransferReq({ fromWalletId: walletAId, toWalletId: walletBId, amount: 600 }, user1Token)
      );
      expect(txRes.status).toBe(201);

      const afterBudgetRes = await budgetGetRoute(
        new NextRequest('http://localhost:3000/api/budget', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      const afterBudget = (await afterBudgetRes.json()).data;
      expect(afterBudget.spentThisMonth).toBe(200);
      expect(afterBudget.dailySafeToSpend).toBe(beforeBudget.dailySafeToSpend);
      expect(afterBudget.categoryBreakdown).toEqual(beforeBudget.categoryBreakdown);

      // GET /api/transactions?type=TRANSFER_OUT filters cleanly and preserves totalExpense=0 on filtered set
      const filteredRes = await listTransactionsRoute(
        new NextRequest('http://localhost:3000/api/transactions?type=TRANSFER_OUT', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      expect(filteredRes.status).toBe(200);
      const filteredJson = await filteredRes.json();
      expect(filteredJson.data.transactions).toHaveLength(1);
      expect(filteredJson.data.transactions[0].type).toBe('TRANSFER_OUT');
      expect(filteredJson.data.totalExpense).toBe(0);
    });

    it('rejects single-leg cancel, move, and restore on TRANSFER_OUT, TRANSFER_IN, and SAVINGS_ALLOCATION with 400 TRANSFER_OPERATION_NOT_ALLOWED', async () => {
      const txRes = await transferPostRoute(
        makeTransferReq({ fromWalletId: walletAId, toWalletId: walletBId, amount: 300 }, user1Token)
      );
      expect(txRes.status).toBe(201);
      const { outboundTransactionId, inboundTransactionId } = (await txRes.json()).data;

      // Cancel outbound leg -> 400 TRANSFER_OPERATION_NOT_ALLOWED
      const cancelOutRes = await cancelRoute(
        new NextRequest(`http://localhost:3000/api/transactions/${outboundTransactionId}/cancel`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            cookie: `candycash_session=${user1Token}`,
          },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: outboundTransactionId } }
      );
      expect(cancelOutRes.status).toBe(400);
      expect((await cancelOutRes.json()).code).toBe('TRANSFER_OPERATION_NOT_ALLOWED');

      // Move inbound leg -> 400 TRANSFER_OPERATION_NOT_ALLOWED
      const moveInRes = await moveRoute(
        new NextRequest(`http://localhost:3000/api/transactions/${inboundTransactionId}/move`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            cookie: `candycash_session=${user1Token}`,
          },
          body: JSON.stringify({ targetWalletId: walletAId, confirmed: true }),
        }),
        { params: { id: inboundTransactionId } }
      );
      expect(moveInRes.status).toBe(400);
      expect((await moveInRes.json()).code).toBe('TRANSFER_OPERATION_NOT_ALLOWED');

      // Savings allocation single-leg cancel & restore guard
      const savingsLeg = await prisma.transaction.create({
        data: {
          walletId: walletAId,
          createdById: USER1_ID,
          type: 'SAVINGS_ALLOCATION',
          amount: 100,
          note: 'Jar deposit',
          isCancelled: true,
          cancelledAt: new Date(),
        },
      });

      const restoreSavingsRes = await restoreRoute(
        new NextRequest(`http://localhost:3000/api/transactions/${savingsLeg.id}/restore`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            cookie: `candycash_session=${user1Token}`,
          },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: savingsLeg.id } }
      );
      expect(restoreSavingsRes.status).toBe(400);
      expect((await restoreSavingsRes.json()).code).toBe('TRANSFER_OPERATION_NOT_ALLOWED');
    });
  });
});
