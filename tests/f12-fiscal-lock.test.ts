import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { signSessionToken } from '../src/lib/auth';
import { extractFiscalYearMonth } from '../src/lib/fiscal-policy';
import { GET as listPeriodsRoute } from '../src/app/api/fiscal-periods/route';
import { POST as closePeriodRoute } from '../src/app/api/fiscal-periods/close/route';
import { POST as requestUnlockRoute } from '../src/app/api/fiscal-periods/[id]/request-unlock/route';
import { GET as adminRequestsRoute } from '../src/app/api/admin/fiscal-periods/requests/route';
import { POST as adminUnlockRoute } from '../src/app/api/admin/fiscal-periods/[id]/unlock/route';
import { POST as createTxRoute } from '../src/app/api/transactions/route';
import { POST as moveTxRoute } from '../src/app/api/transactions/[id]/move/route';
import { POST as cancelTxRoute } from '../src/app/api/transactions/[id]/cancel/route';
import { POST as restoreTxRoute } from '../src/app/api/transactions/[id]/restore/route';
import { POST as createTransferRoute } from '../src/app/api/transfers/route';
import { POST as allocateJarRoute } from '../src/app/api/savings-jars/[id]/allocate/route';

describe('F-12: Fiscal Month-End Closing Lock & Admin Unlock Recovery (AC-31..AC-33 / TEST-31..TEST-33)', () => {
  const USER1_ID = 'u12-1111-1111-1111-111111111111';
  const USER2_ID = 'u12-2222-2222-2222-222222222222';
  const ADMIN_ID = 'u12-9999-9999-9999-999999999999';

  let user1Token = '';
  let user2Token = '';
  let adminToken = '';

  let walletAId = '';
  let walletBId = '';
  let jarId = '';
  let activeTxId = '';
  let cancelledTxId = '';

  // Dynamic current-month & next-month dates in Asia/Bangkok so tests stay deterministic forever
  const now = new Date();
  const currentPeriod = extractFiscalYearMonth(now);
  const nextMonthYear = currentPeriod.month === 12 ? currentPeriod.year + 1 : currentPeriod.year;
  const nextMonthNum = currentPeriod.month === 12 ? 1 : currentPeriod.month + 1;
  const openOtherMonthDate = new Date(
    `${nextMonthYear}-${String(nextMonthNum).padStart(2, '0')}-15T12:00:00+07:00`
  );

  beforeAll(async () => {
    const hash = await bcrypt.hash('password123', 10);

    await prisma.user.upsert({
      where: { email: 'f12_user1@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: USER1_ID,
        email: 'f12_user1@candycash.local',
        passwordHash: hash,
        fullName: 'F12 Fiscal Owner',
        role: 'USER',
        monthlyBudgetTarget: 15000,
      },
    });

    await prisma.user.upsert({
      where: { email: 'f12_user2@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: USER2_ID,
        email: 'f12_user2@candycash.local',
        passwordHash: hash,
        fullName: 'F12 Other User',
        role: 'USER',
      },
    });

    await prisma.user.upsert({
      where: { email: 'f12_admin@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: ADMIN_ID,
        email: 'f12_admin@candycash.local',
        passwordHash: hash,
        fullName: 'F12 System Admin',
        role: 'ADMIN',
      },
    });

    user1Token = await signSessionToken({
      userId: USER1_ID,
      email: 'f12_user1@candycash.local',
      fullName: 'F12 Fiscal Owner',
      role: 'USER',
    });

    user2Token = await signSessionToken({
      userId: USER2_ID,
      email: 'f12_user2@candycash.local',
      fullName: 'F12 Other User',
      role: 'USER',
    });

    adminToken = await signSessionToken({
      userId: ADMIN_ID,
      email: 'f12_admin@candycash.local',
      fullName: 'F12 System Admin',
      role: 'ADMIN',
    });
  });

  beforeEach(async () => {
    await prisma.fiscalPeriod.deleteMany({ where: { userId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.transaction.deleteMany({ where: { createdById: { in: [USER1_ID, USER2_ID] } } });
    await prisma.savingsJar.deleteMany({ where: { userId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.wallet.deleteMany({ where: { ownerId: { in: [USER1_ID, USER2_ID] } } });

    const wA = await prisma.wallet.create({
      data: { ownerId: USER1_ID, name: 'F12 Main Bank', walletType: 'BANK', balance: 5000 },
    });
    const wB = await prisma.wallet.create({
      data: { ownerId: USER1_ID, name: 'F12 Daily Cash', walletType: 'CASH', balance: 2000 },
    });
    walletAId = wA.id;
    walletBId = wB.id;

    const jar = await prisma.savingsJar.create({
      data: { userId: USER1_ID, name: 'F12 Trip Jar', targetAmount: 10000, currentAmount: 0 },
    });
    jarId = jar.id;

    // Seed 1 active tx and 1 cancelled tx dated TODAY (within 7-day window & inside currentPeriod)
    const txActive = await prisma.transaction.create({
      data: {
        walletId: walletAId,
        createdById: USER1_ID,
        type: 'EXPENSE',
        amount: 200,
        note: 'F12 active entry',
        transactionDate: now,
        isCancelled: false,
      },
    });
    activeTxId = txActive.id;

    const txCancelled = await prisma.transaction.create({
      data: {
        walletId: walletAId,
        createdById: USER1_ID,
        type: 'EXPENSE',
        amount: 150,
        note: 'F12 trash entry',
        transactionDate: now,
        isCancelled: true,
        cancelledAt: now,
      },
    });
    cancelledTxId = txCancelled.id;
  });

  afterAll(async () => {
    await prisma.fiscalPeriod.deleteMany({ where: { userId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.transaction.deleteMany({ where: { createdById: { in: [USER1_ID, USER2_ID] } } });
    await prisma.savingsJar.deleteMany({ where: { userId: { in: [USER1_ID, USER2_ID] } } });
    await prisma.wallet.deleteMany({ where: { ownerId: { in: [USER1_ID, USER2_ID] } } });
  });

  describe('TEST-31 / AC-31: Month-End Closing Lock & 6-Path Cross-Feature BR-08 Guard', () => {
    it('closes current fiscal period with confirmed=true, blocks all 6 mutation paths (422 PERIOD_CLOSED), and permits open months', async () => {
      // Missing confirmed=true -> 400 CONFIRMATION_REQUIRED
      const noConfirmRes = await closePeriodRoute(
        new NextRequest('http://localhost:3000/api/fiscal-periods/close', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ year: currentPeriod.year, month: currentPeriod.month, confirmed: false }),
        })
      );
      expect(noConfirmRes.status).toBe(400);
      expect((await noConfirmRes.json()).code).toBe('CONFIRMATION_REQUIRED');

      // Close current period -> 200 OK (CLOSED)
      const closeRes = await closePeriodRoute(
        new NextRequest('http://localhost:3000/api/fiscal-periods/close', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ year: currentPeriod.year, month: currentPeriod.month, confirmed: true }),
        })
      );
      expect(closeRes.status).toBe(200);
      const closeJson = await closeRes.json();
      expect(closeJson.data.status).toBe('CLOSED');

      // 1) F-03 Add transaction in CLOSED month -> 422 PERIOD_CLOSED
      const addBlocked = await createTxRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            walletId: walletAId,
            type: 'EXPENSE',
            amount: 100,
            transactionDate: now.toISOString(),
          }),
        })
      );
      expect(addBlocked.status).toBe(422);
      expect((await addBlocked.json()).code).toBe('PERIOD_CLOSED');

      // 2) F-04 Move transaction in CLOSED month -> 422 PERIOD_CLOSED
      const moveBlocked = await moveTxRoute(
        new NextRequest(`http://localhost:3000/api/transactions/${activeTxId}/move`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ targetWalletId: walletBId, confirmed: true }),
        }),
        { params: { id: activeTxId } }
      );
      expect(moveBlocked.status).toBe(422);
      expect((await moveBlocked.json()).code).toBe('PERIOD_CLOSED');

      // 3) F-04 Cancel transaction in CLOSED month -> 422 PERIOD_CLOSED
      const cancelBlocked = await cancelTxRoute(
        new NextRequest(`http://localhost:3000/api/transactions/${activeTxId}/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: activeTxId } }
      );
      expect(cancelBlocked.status).toBe(422);
      expect((await cancelBlocked.json()).code).toBe('PERIOD_CLOSED');

      // 4) F-05 Restore transaction in CLOSED month -> 422 PERIOD_CLOSED
      const restoreBlocked = await restoreTxRoute(
        new NextRequest(`http://localhost:3000/api/transactions/${cancelledTxId}/restore`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: cancelledTxId } }
      );
      expect(restoreBlocked.status).toBe(422);
      expect((await restoreBlocked.json()).code).toBe('PERIOD_CLOSED');

      // 5) F-08 Transfer in CLOSED month -> 422 PERIOD_CLOSED
      const transferBlocked = await createTransferRoute(
        new NextRequest('http://localhost:3000/api/transfers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            fromWalletId: walletAId,
            toWalletId: walletBId,
            amount: 300,
            transactionDate: now.toISOString(),
          }),
        })
      );
      expect(transferBlocked.status).toBe(422);
      expect((await transferBlocked.json()).code).toBe('PERIOD_CLOSED');

      // 6) F-09a Jar Allocate in CLOSED month -> 422 PERIOD_CLOSED
      const jarBlocked = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jarId}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            walletId: walletAId,
            amount: 250,
            transactionDate: now.toISOString(),
          }),
        }),
        { params: { id: jarId } }
      );
      expect(jarBlocked.status).toBe(422);
      expect((await jarBlocked.json()).code).toBe('PERIOD_CLOSED');

      // Balances remain untouched (5000 & 2000)
      const [freshA, freshB] = await Promise.all([
        prisma.wallet.findUnique({ where: { id: walletAId } }),
        prisma.wallet.findUnique({ where: { id: walletBId } }),
      ]);
      expect(freshA?.balance).toBe(5000);
      expect(freshB?.balance).toBe(2000);

      // 7) Recording EXPENSE in an OPEN month (next month) succeeds -> 201 Created
      const openMonthRes = await createTxRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            walletId: walletAId,
            type: 'EXPENSE',
            amount: 100,
            note: 'Open next-month expense',
            transactionDate: openOtherMonthDate.toISOString(),
          }),
        })
      );
      expect(openMonthRes.status).toBe(201);
    });
  });

  describe('TEST-32 / AC-32: Unlock Request Workflow & Self-Unlock Prohibition', () => {
    it('allows owner to request unlock (keeping period locked), rejects empty reason (400), and blocks USER/user2 from admin unlock (403)', async () => {
      const closeRes = await closePeriodRoute(
        new NextRequest('http://localhost:3000/api/fiscal-periods/close', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ year: currentPeriod.year, month: currentPeriod.month, confirmed: true }),
        })
      );
      const periodId = (await closeRes.json()).data.id as string;

      // Empty reason -> 400 UNLOCK_REASON_REQUIRED
      const badReason = await requestUnlockRoute(
        new NextRequest(`http://localhost:3000/api/fiscal-periods/${periodId}/request-unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ reason: '  ' }),
        }),
        { params: { id: periodId } }
      );
      expect(badReason.status).toBe(400);
      expect((await badReason.json()).code).toBe('UNLOCK_REASON_REQUIRED');

      // Cross-user cannot request unlock on user1's period -> 403
      const crossUserReq = await requestUnlockRoute(
        new NextRequest(`http://localhost:3000/api/fiscal-periods/${periodId}/request-unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user2Token}` },
          body: JSON.stringify({ reason: 'Trying to unlock someone else' }),
        }),
        { params: { id: periodId } }
      );
      expect(crossUserReq.status).toBe(403);

      // Valid unlock request -> 200 (UNLOCK_REQUESTED)
      const okReq = await requestUnlockRoute(
        new NextRequest(`http://localhost:3000/api/fiscal-periods/${periodId}/request-unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ reason: 'Forgot to log electricity receipt' }),
        }),
        { params: { id: periodId } }
      );
      expect(okReq.status).toBe(200);
      expect((await okReq.json()).data.status).toBe('UNLOCK_REQUESTED');

      // While UNLOCK_REQUESTED, mutations are STILL blocked -> 422 PERIOD_CLOSED
      const stillBlocked = await createTxRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            walletId: walletAId,
            type: 'EXPENSE',
            amount: 50,
            transactionDate: now.toISOString(),
          }),
        })
      );
      expect(stillBlocked.status).toBe(422);
      expect((await stillBlocked.json()).code).toBe('PERIOD_CLOSED');

      // USER cannot call ADMIN unlock or ADMIN queue -> 403 FORBIDDEN
      const userSelfUnlock = await adminUnlockRoute(
        new NextRequest(`http://localhost:3000/api/admin/fiscal-periods/${periodId}/unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: periodId } }
      );
      expect(userSelfUnlock.status).toBe(403);

      const user2Unlock = await adminUnlockRoute(
        new NextRequest(`http://localhost:3000/api/admin/fiscal-periods/${periodId}/unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user2Token}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: periodId } }
      );
      expect(user2Unlock.status).toBe(403);

      const userAdminQueue = await adminRequestsRoute(
        new NextRequest('http://localhost:3000/api/admin/fiscal-periods/requests', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      expect(userAdminQueue.status).toBe(403);
    });
  });

  describe('TEST-33 / AC-33: ADMIN Privacy-Safe Unlock Queue (BR-03) & Period Recovery', () => {
    it('exposes strictly period/reason metadata to ADMIN (zero wallet/balance/tx leak per BR-03) and reopens period on unlock', async () => {
      // ADMIN cannot access personal GET /api/fiscal-periods -> 403
      const adminPersonal = await listPeriodsRoute(
        new NextRequest('http://localhost:3000/api/fiscal-periods', {
          headers: { cookie: `candycash_session=${adminToken}` },
        })
      );
      expect(adminPersonal.status).toBe(403);

      // Close & request unlock as user1
      const closeRes = await closePeriodRoute(
        new NextRequest('http://localhost:3000/api/fiscal-periods/close', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ year: currentPeriod.year, month: currentPeriod.month, confirmed: true }),
        })
      );
      const periodId = (await closeRes.json()).data.id as string;

      await requestUnlockRoute(
        new NextRequest(`http://localhost:3000/api/fiscal-periods/${periodId}/request-unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ reason: 'Need to add late water bill receipt' }),
        }),
        { params: { id: periodId } }
      );

      // 1) ADMIN fetches unlock requests -> strict BR-03 privacy assertion
      const queueRes = await adminRequestsRoute(
        new NextRequest('http://localhost:3000/api/admin/fiscal-periods/requests', {
          headers: { cookie: `candycash_session=${adminToken}` },
        })
      );
      expect(queueRes.status).toBe(200);
      const queueJson = await queueRes.json();
      const targetItem = queueJson.data.requests.find((r: { id: string }) => r.id === periodId);
      expect(targetItem).toBeDefined();
      expect(targetItem.status).toBe('UNLOCK_REQUESTED');
      expect(targetItem.unlockReason).toBe('Need to add late water bill receipt');
      expect(targetItem.user.email).toBe('f12_user1@candycash.local');

      // BR-03 Privacy Guard: ZERO personal financial keys leaked anywhere in response
      const serialized = JSON.stringify(targetItem);
      for (const forbiddenKey of [
        'wallets',
        'balance',
        'transactions',
        'monthlyBudgetTarget',
        'budgetEnvelopes',
        'savingsJars',
        'passwordHash',
        'pinHash',
      ]) {
        expect(serialized).not.toContain(`"${forbiddenKey}"`);
      }

      // 2) ADMIN approves unlock -> 200 OK (OPEN)
      const unlockRes = await adminUnlockRoute(
        new NextRequest(`http://localhost:3000/api/admin/fiscal-periods/${periodId}/unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${adminToken}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: periodId } }
      );
      expect(unlockRes.status).toBe(200);
      const unlockJson = await unlockRes.json();
      expect(unlockJson.data.status).toBe('OPEN');
      expect(unlockJson.data.unlockedByAdminId).toBe(ADMIN_ID);

      // 3) USER can now record EXPENSE in the reopened month -> 201 Created
      const afterUnlockTx = await createTxRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            walletId: walletAId,
            type: 'EXPENSE',
            amount: 120,
            note: 'Late water bill recorded after admin unlock',
            transactionDate: now.toISOString(),
          }),
        })
      );
      expect(afterUnlockTx.status).toBe(201);
    });
  });
});
