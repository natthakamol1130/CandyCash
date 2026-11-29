import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { signSessionToken } from '../src/lib/auth';
import {
  GET as listJarsRoute,
  POST as createJarRoute,
} from '../src/app/api/savings-jars/route';
import {
  PATCH as updateJarRoute,
  DELETE as deleteJarRoute,
} from '../src/app/api/savings-jars/[id]/route';
import { POST as allocateJarRoute } from '../src/app/api/savings-jars/[id]/allocate/route';
import { GET as budgetGetRoute } from '../src/app/api/budget/route';
import { GET as envelopesGetRoute } from '../src/app/api/envelopes/route';

describe('F-09a: Savings Goal Jars, Atomic Allocation & Target Predictor (AC-20, AC-21 / TEST-20, TEST-21)', () => {
  const USER1_ID = 'u09a-1111-1111-1111-111111111111';
  const USER2_ID = 'u09a-2222-2222-2222-222222222222';
  const ADMIN_ID = 'u09a-9999-9999-9999-999999999999';

  let user1Token: string;
  let user2Token: string;
  let adminToken: string;

  let walletAId: string;
  let archivedWalletId: string;
  let lockedWalletId: string;
  let user2WalletId: string;
  let foodCategoryId: string;

  beforeAll(async () => {
    const hash = await bcrypt.hash('password123', 10);

    await prisma.user.upsert({
      where: { email: 'f09a_user1@candycash.local' },
      update: { passwordHash: hash, monthlyBudgetTarget: 12000 },
      create: {
        id: USER1_ID,
        email: 'f09a_user1@candycash.local',
        passwordHash: hash,
        fullName: 'F09a Jar Owner',
        role: 'USER',
        monthlyBudgetTarget: 12000,
      },
    });

    await prisma.user.upsert({
      where: { email: 'f09a_user2@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: USER2_ID,
        email: 'f09a_user2@candycash.local',
        passwordHash: hash,
        fullName: 'F09a Other User',
        role: 'USER',
      },
    });

    await prisma.user.upsert({
      where: { email: 'f09a_admin@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: ADMIN_ID,
        email: 'f09a_admin@candycash.local',
        passwordHash: hash,
        fullName: 'F09a Admin',
        role: 'ADMIN',
      },
    });

    user1Token = await signSessionToken({
      userId: USER1_ID,
      email: 'f09a_user1@candycash.local',
      fullName: 'F09a Jar Owner',
      role: 'USER',
    });

    user2Token = await signSessionToken({
      userId: USER2_ID,
      email: 'f09a_user2@candycash.local',
      fullName: 'F09a Other User',
      role: 'USER',
    });

    adminToken = await signSessionToken({
      userId: ADMIN_ID,
      email: 'f09a_admin@candycash.local',
      fullName: 'F09a Admin',
      role: 'ADMIN',
    });

    let foodCat = await prisma.category.findFirst({ where: { type: 'EXPENSE' } });
    if (!foodCat) {
      foodCat = await prisma.category.create({
        data: { name: 'F09a Food Expense', type: 'EXPENSE', icon: 'utensils', isSystem: true },
      });
    }
    foodCategoryId = foodCat.id;
  });

  beforeEach(async () => {
    await prisma.transaction.deleteMany({
      where: { createdById: { in: [USER1_ID, USER2_ID] } },
    });
    await prisma.savingsJar.deleteMany({
      where: { userId: { in: [USER1_ID, USER2_ID] } },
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
        name: 'F09a Main Wallet',
        walletType: 'BANK',
        balance: 1500.0,
        isArchived: false,
      },
    });
    walletAId = wA.id;

    const wArchived = await prisma.wallet.create({
      data: {
        ownerId: USER1_ID,
        name: 'F09a Archived Wallet',
        walletType: 'POCKET',
        balance: 500.0,
        isArchived: true,
      },
    });
    archivedWalletId = wArchived.id;

    const pinHash = await bcrypt.hash('1357', 10);
    const wLocked = await prisma.wallet.create({
      data: {
        ownerId: USER1_ID,
        name: 'F09a PIN Locked Wallet',
        walletType: 'POCKET',
        balance: 1000.0,
        isArchived: false,
        isLocked: true,
        pinHash,
      },
    });
    lockedWalletId = wLocked.id;

    const w2 = await prisma.wallet.create({
      data: {
        ownerId: USER2_ID,
        name: 'F09a User2 Wallet',
        walletType: 'CASH',
        balance: 1000.0,
        isArchived: false,
      },
    });
    user2WalletId = w2.id;
  });

  afterAll(async () => {
    await prisma.transaction.deleteMany({
      where: { createdById: { in: [USER1_ID, USER2_ID] } },
    });
    await prisma.savingsJar.deleteMany({
      where: { userId: { in: [USER1_ID, USER2_ID] } },
    });
    await prisma.budgetEnvelope.deleteMany({
      where: { userId: USER1_ID },
    });
    await prisma.wallet.deleteMany({
      where: { ownerId: { in: [USER1_ID, USER2_ID] } },
    });
  });

  describe('TEST-20 / AC-20: Savings Jar CRUD, Atomic Allocation, Concurrency, PIN & Safe Delete', () => {
    it('creates a jar, allocates atomically with overdraft & completion guards, and enforces RBAC (403)', async () => {
      // 1) Create jar with target 2000
      const createRes = await createJarRoute(
        new NextRequest('http://localhost:3000/api/savings-jars', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            name: 'Japan Trip Jar',
            targetAmount: 2000,
          }),
        })
      );
      expect(createRes.status).toBe(201);
      const createJson = await createRes.json();
      const jarId = createJson.data.id as string;
      expect(createJson.data.currentAmount).toBe(0);
      expect(createJson.data.isCompleted).toBe(false);
      expect(createJson.data.predictorStatus).toBe('NO_PACE_DATA');
      expect(createJson.data.estimatedDaysToTarget).toBeNull();

      // 2) Allocate 1200 from Wallet A (1500 -> 300)
      const alloc1Res = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jarId}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: walletAId, amount: 1200, note: 'First deposit' }),
        }),
        { params: { id: jarId } }
      );
      expect(alloc1Res.status).toBe(200);
      const alloc1Json = await alloc1Res.json();
      expect(alloc1Json.data.walletBalanceAfter).toBe(300);
      expect(alloc1Json.data.jar.currentAmount).toBe(1200);
      expect(alloc1Json.data.jar.isCompleted).toBe(false);
      expect('pinHash' in alloc1Json.data.wallet).toBe(false);

      // 3) Attempt allocate 500 (> remaining 300 in Wallet A) -> 422 INSUFFICIENT_BALANCE
      const overdraftRes = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jarId}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: walletAId, amount: 500 }),
        }),
        { params: { id: jarId } }
      );
      expect(overdraftRes.status).toBe(422);
      expect((await overdraftRes.json()).code).toBe('INSUFFICIENT_BALANCE');

      // 4) Top up Wallet A to 1000 and allocate 800 -> reaches target 2000 -> isCompleted = true
      await prisma.wallet.update({ where: { id: walletAId }, data: { balance: 1000 } });
      const alloc2Res = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jarId}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: walletAId, amount: 800 }),
        }),
        { params: { id: jarId } }
      );
      expect(alloc2Res.status).toBe(200);
      const alloc2Json = await alloc2Res.json();
      expect(alloc2Json.data.jar.currentAmount).toBe(2000);
      expect(alloc2Json.data.jar.isCompleted).toBe(true);
      expect(alloc2Json.data.jar.predictorStatus).toBe('COMPLETED');
      expect(alloc2Json.data.jar.estimatedDaysToTarget).toBe(0);

      // 5) Cross-user (user2) and ADMIN attempts -> 403 FORBIDDEN
      const user2Alloc = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jarId}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user2Token}` },
          body: JSON.stringify({ walletId: user2WalletId, amount: 100 }),
        }),
        { params: { id: jarId } }
      );
      expect(user2Alloc.status).toBe(403);

      const adminAlloc = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jarId}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${adminToken}` },
          body: JSON.stringify({ walletId: walletAId, amount: 100 }),
        }),
        { params: { id: jarId } }
      );
      expect(adminAlloc.status).toBe(403);

      const adminGet = await listJarsRoute(
        new NextRequest('http://localhost:3000/api/savings-jars', {
          headers: { cookie: `candycash_session=${adminToken}` },
        })
      );
      expect(adminGet.status).toBe(403);
    });

    it('enforces archived wallet (400), BR-09 PIN lock (403), concurrent overdraft (422), and confirmed delete preserving SAVINGS_ALLOCATION history', async () => {
      const jar = await prisma.savingsJar.create({
        data: { userId: USER1_ID, name: 'Emergency Jar', targetAmount: 5000, currentAmount: 0 },
      });

      // Archived wallet -> 400 WALLET_ARCHIVED
      const archivedRes = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jar.id}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: archivedWalletId, amount: 100 }),
        }),
        { params: { id: jar.id } }
      );
      expect(archivedRes.status).toBe(400);
      expect((await archivedRes.json()).code).toBe('WALLET_ARCHIVED');

      // PIN-locked wallet without PIN -> 403 FOLDER_LOCKED_PIN_REQUIRED
      const noPinRes = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jar.id}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: lockedWalletId, amount: 200 }),
        }),
        { params: { id: jar.id } }
      );
      expect(noPinRes.status).toBe(403);
      expect((await noPinRes.json()).code).toBe('FOLDER_LOCKED_PIN_REQUIRED');

      // Wrong PIN -> 403 INVALID_WALLET_PIN
      const wrongPinRes = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jar.id}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: lockedWalletId, amount: 200, pin: '0000' }),
        }),
        { params: { id: jar.id } }
      );
      expect(wrongPinRes.status).toBe(403);
      expect((await wrongPinRes.json()).code).toBe('INVALID_WALLET_PIN');

      // Valid PIN -> 200 and strips pinHash
      const okPinRes = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jar.id}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: lockedWalletId, amount: 200, pin: '1357' }),
        }),
        { params: { id: jar.id } }
      );
      expect(okPinRes.status).toBe(200);
      const okPinJson = await okPinRes.json();
      expect('pinHash' in okPinJson.data.wallet).toBe(false);
      const savedTxId = okPinJson.data.transactionId as string;

      // Concurrent Promise.all on Wallet A (1500 balance): two 1000 allocations -> 1 succeeds, 1 gets 422
      const [c1, c2] = await Promise.all([
        allocateJarRoute(
          new NextRequest(`http://localhost:3000/api/savings-jars/${jar.id}/allocate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
            body: JSON.stringify({ walletId: walletAId, amount: 1000 }),
          }),
          { params: { id: jar.id } }
        ),
        allocateJarRoute(
          new NextRequest(`http://localhost:3000/api/savings-jars/${jar.id}/allocate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
            body: JSON.stringify({ walletId: walletAId, amount: 1000 }),
          }),
          { params: { id: jar.id } }
        ),
      ]);
      expect([c1.status, c2.status].sort()).toEqual([200, 422]);

      // PATCH updates targetAmount & recalculates isCompleted
      const patchRes = await updateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jar.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ targetAmount: 1000 }),
        }),
        { params: { id: jar.id } }
      );
      expect(patchRes.status).toBe(200);
      expect((await patchRes.json()).data.isCompleted).toBe(true);

      // DELETE jar with currentAmount > 0 without confirmed: true -> 400 CONFIRMATION_REQUIRED
      const unconfirmedDel = await deleteJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jar.id}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ confirmed: false }),
        }),
        { params: { id: jar.id } }
      );
      expect(unconfirmedDel.status).toBe(400);
      expect((await unconfirmedDel.json()).code).toBe('CONFIRMATION_REQUIRED');

      // DELETE jar WITH confirmed: true -> 200 and preserves SAVINGS_ALLOCATION row with savingsJarId = null (onDelete: SetNull)
      const confirmedDel = await deleteJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jar.id}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: jar.id } }
      );
      expect(confirmedDel.status).toBe(200);

      const preservedTx = await prisma.transaction.findUnique({ where: { id: savedTxId } });
      expect(preservedTx).not.toBeNull();
      expect(preservedTx?.type).toBe('SAVINGS_ALLOCATION');
      expect(preservedTx?.savingsJarId).toBeNull();
    });
  });

  describe('TEST-21 / AC-21: Target Predictor Accuracy & BR-07 Non-Expense Separation', () => {
    it('computes accurate predictor metrics and keeps /api/budget and /api/envelopes unaffected by jar allocations (BR-07)', async () => {
      // Add 60s buffer inside the 10-day and 20-day Math.ceil boundaries so sub-second DB execution time never rolls into 11/19 days
      const now = Date.now();
      const tenDaysAgo = new Date(now - 10 * 86_400_000 + 60_000);
      const twentyDaysAhead = new Date(now + 20 * 86_400_000 - 60_000);

      const jar = await prisma.savingsJar.create({
        data: {
          userId: USER1_ID,
          name: 'Predictor Test Jar',
          targetAmount: 10000,
          currentAmount: 2000,
          targetDate: twentyDaysAhead,
          createdAt: tenDaysAgo,
        },
      });

      // Verify exact predictor metrics via GET /api/savings-jars
      const listRes = await listJarsRoute(
        new NextRequest('http://localhost:3000/api/savings-jars', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      expect(listRes.status).toBe(200);
      const listJson = await listRes.json();
      expect(listJson.data.jars).toHaveLength(1);
      const predJar = listJson.data.jars[0];
      expect(predJar.progressPercent).toBe(20.0);
      expect(predJar.remainingAmount).toBe(8000);
      expect(predJar.predictorStatus).toBe('ON_TRACK');
      expect(predJar.averageDailySavings).toBe(200);
      expect(predJar.estimatedDaysToTarget).toBe(40);
      expect(predJar.requiredDailySavings).toBe(400);
      expect(predJar.projectedCompletionDate).toBeTruthy();

      // Baseline EXPENSE 300 + Food Envelope (limit 3000)
      await prisma.budgetEnvelope.create({
        data: { userId: USER1_ID, categoryId: foodCategoryId, monthlyLimit: 3000 },
      });
      await prisma.transaction.create({
        data: {
          walletId: walletAId,
          categoryId: foodCategoryId,
          createdById: USER1_ID,
          type: 'EXPENSE',
          amount: 300,
          note: 'Baseline lunch',
        },
      });

      const budgetBefore = (
        await (
          await budgetGetRoute(
            new NextRequest('http://localhost:3000/api/budget', {
              headers: { cookie: `candycash_session=${user1Token}` },
            })
          )
        ).json()
      ).data;

      // Allocate 1000 into jar -> MUST NOT inflate spentThisMonth or envelope spent (BR-07)
      const allocRes = await allocateJarRoute(
        new NextRequest(`http://localhost:3000/api/savings-jars/${jar.id}/allocate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: walletAId, amount: 1000 }),
        }),
        { params: { id: jar.id } }
      );
      expect(allocRes.status).toBe(200);

      const budgetAfter = (
        await (
          await budgetGetRoute(
            new NextRequest('http://localhost:3000/api/budget', {
              headers: { cookie: `candycash_session=${user1Token}` },
            })
          )
        ).json()
      ).data;
      expect(budgetAfter.spentThisMonth).toBe(300);
      expect(budgetAfter.dailySafeToSpend).toBe(budgetBefore.dailySafeToSpend);

      const envAfter = (
        await (
          await envelopesGetRoute(
            new NextRequest('http://localhost:3000/api/envelopes', {
              headers: { cookie: `candycash_session=${user1Token}` },
            })
          )
        ).json()
      ).data;
      expect(envAfter.envelopes[0].spentThisMonth).toBe(300);
    });
  });
});
