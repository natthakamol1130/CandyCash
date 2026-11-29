import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { signSessionToken } from '../src/lib/auth';
import { GET as listWalletsRoute } from '../src/app/api/wallets/route';
import { POST as setWalletPinRoute } from '../src/app/api/wallets/[id]/pin/route';
import { POST as unlockWalletPinRoute } from '../src/app/api/wallets/[id]/unlock/route';
import { POST as batchArchiveWalletsRoute } from '../src/app/api/wallets/batch-archive/route';
import { POST as unarchiveWalletRoute } from '../src/app/api/wallets/[id]/unarchive/route';
import { POST as createTransactionRoute, GET as listTransactionsRoute } from '../src/app/api/transactions/route';
import { POST as cancelTransactionRoute } from '../src/app/api/transactions/[id]/cancel/route';
import { POST as moveTransactionRoute } from '../src/app/api/transactions/[id]/move/route';
import { POST as restoreTransactionRoute } from '../src/app/api/transactions/[id]/restore/route';
import { POST as createTransferRoute } from '../src/app/api/transfers/route';

describe('F-09b: PIN-Locked Folders (BR-09) & Multi-Select Batch Archive + Reversible Unarchive (BR-10)', () => {
  const user1Id = 'u09b-1111-1111-1111-111111111111';
  const user2Id = 'u09b-2222-2222-2222-222222222222';
  const adminId = 'u09b-9999-9999-9999-999999999999';

  let user1Token = '';
  let user2Token = '';
  let adminToken = '';

  let walletAId = '';
  let walletBId = '';
  let walletW1Id = '';
  let walletW2Id = '';
  let user2WalletW3Id = '';

  beforeAll(async () => {
    const hash = await bcrypt.hash('password123', 10);

    const u1 = await prisma.user.upsert({
      where: { email: 'f09b_user1@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: user1Id,
        email: 'f09b_user1@candycash.local',
        passwordHash: hash,
        fullName: 'F09b User One',
        role: 'USER',
        monthlyBudgetTarget: 15000,
      },
    });

    const u2 = await prisma.user.upsert({
      where: { email: 'f09b_user2@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: user2Id,
        email: 'f09b_user2@candycash.local',
        passwordHash: hash,
        fullName: 'F09b User Two',
        role: 'USER',
      },
    });

    const adm = await prisma.user.upsert({
      where: { email: 'f09b_admin@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: adminId,
        email: 'f09b_admin@candycash.local',
        passwordHash: hash,
        fullName: 'F09b Admin',
        role: 'ADMIN',
      },
    });

    user1Token = await signSessionToken({ userId: u1.id, email: u1.email, fullName: u1.fullName, role: 'USER' });
    user2Token = await signSessionToken({ userId: u2.id, email: u2.email, fullName: u2.fullName, role: 'USER' });
    adminToken = await signSessionToken({ userId: adm.id, email: adm.email, fullName: adm.fullName, role: 'ADMIN' });

    await prisma.transaction.deleteMany({ where: { createdById: { in: [user1Id, user2Id] } } });
    await prisma.wallet.deleteMany({ where: { ownerId: { in: [user1Id, user2Id] } } });

    const wA = await prisma.wallet.create({
      data: { ownerId: user1Id, name: 'F09b Locked Savings', walletType: 'POCKET', balance: 3000.0 },
    });
    const wB = await prisma.wallet.create({
      data: { ownerId: user1Id, name: 'F09b Spending Cash', walletType: 'CASH', balance: 2000.0 },
    });
    const w1 = await prisma.wallet.create({
      data: { ownerId: user1Id, name: 'F09b Batch W1', walletType: 'BANK', balance: 1000.0 },
    });
    const w2 = await prisma.wallet.create({
      data: { ownerId: user1Id, name: 'F09b Batch W2', walletType: 'EWALLET', balance: 2000.0 },
    });
    const w3 = await prisma.wallet.create({
      data: { ownerId: user2Id, name: 'F09b User2 W3', walletType: 'CASH', balance: 500.0 },
    });

    walletAId = wA.id;
    walletBId = wB.id;
    walletW1Id = w1.id;
    walletW2Id = w2.id;
    user2WalletW3Id = w3.id;
  });

  afterAll(async () => {
    await prisma.transaction.deleteMany({ where: { createdById: { in: [user1Id, user2Id] } } });
    await prisma.wallet.deleteMany({ where: { ownerId: { in: [user1Id, user2Id] } } });
  });

  describe('TEST-22: PIN-Locked Folder Setup, bcrypt Hashing, Zero pinHash Leakage & BR-09 Outflow Guard (AC-22)', () => {
    it('rejects invalid PIN format (400), locks wallet with bcrypt hash, and never exposes pinHash in API responses', async () => {
      const badPinRes = await setWalletPinRoute(
        new NextRequest(`http://localhost:3000/api/wallets/${walletAId}/pin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ pin: '12ab' }),
        }),
        { params: { id: walletAId } }
      );
      expect(badPinRes.status).toBe(400);
      expect((await badPinRes.json()).code).toBe('INVALID_PIN_FORMAT');

      // Cross-user attempt -> 403
      const user2PinRes = await setWalletPinRoute(
        new NextRequest(`http://localhost:3000/api/wallets/${walletAId}/pin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user2Token}` },
          body: JSON.stringify({ pin: '2468' }),
        }),
        { params: { id: walletAId } }
      );
      expect(user2PinRes.status).toBe(403);

      // Owner locks Wallet A with PIN "2468"
      const lockRes = await setWalletPinRoute(
        new NextRequest(`http://localhost:3000/api/wallets/${walletAId}/pin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ pin: '2468' }),
        }),
        { params: { id: walletAId } }
      );
      expect(lockRes.status).toBe(200);
      const lockJson = await lockRes.json();
      expect(lockJson.data.isLocked).toBe(true);
      expect(lockJson.data.hasPin).toBe(true);
      expect('pinHash' in lockJson.data).toBe(false);

      // Verify DB stores real bcrypt hash ($2a$ or $2b$)
      const dbWallet = await prisma.wallet.findUnique({ where: { id: walletAId } });
      expect(dbWallet?.isLocked).toBe(true);
      expect(dbWallet?.pinHash).toMatch(/^\$2[ab]\$/);

      // GET /api/wallets MUST NOT leak pinHash
      const listRes = await listWalletsRoute(
        new NextRequest('http://localhost:3000/api/wallets', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      expect(listRes.status).toBe(200);
      const listJson = await listRes.json();
      const foundA = listJson.data.wallets.find((w: { id: string }) => w.id === walletAId);
      expect(foundA.isLocked).toBe(true);
      expect(foundA.hasPin).toBe(true);
      expect('pinHash' in foundA).toBe(false);
    });

    it('blocks EXPENSE, TRANSFER_OUT, Move EXPENSE, and Restore EXPENSE without valid PIN (403) while allowing INCOME, valid PIN, and unlock', async () => {
      // 1) EXPENSE without PIN -> 403 FOLDER_LOCKED_PIN_REQUIRED
      const expNoPin = await createTransactionRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: walletAId, type: 'EXPENSE', amount: 500 }),
        })
      );
      expect(expNoPin.status).toBe(403);
      expect((await expNoPin.json()).code).toBe('FOLDER_LOCKED_PIN_REQUIRED');

      // 2) TRANSFER_OUT without PIN -> 403 FOLDER_LOCKED_PIN_REQUIRED
      const transferNoPin = await createTransferRoute(
        new NextRequest('http://localhost:3000/api/transfers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ fromWalletId: walletAId, toWalletId: walletBId, amount: 500 }),
        })
      );
      expect(transferNoPin.status).toBe(403);
      expect((await transferNoPin.json()).code).toBe('FOLDER_LOCKED_PIN_REQUIRED');

      // 3) EXPENSE with wrong PIN "9999" -> 403 INVALID_WALLET_PIN
      const expWrongPin = await createTransactionRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: walletAId, type: 'EXPENSE', amount: 500, pin: '9999' }),
        })
      );
      expect(expWrongPin.status).toBe(403);
      expect((await expWrongPin.json()).code).toBe('INVALID_WALLET_PIN');

      // 4) INCOME into locked Wallet A WITHOUT PIN -> 201 Created (inflows allowed!)
      const incNoPin = await createTransactionRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: walletAId, type: 'INCOME', amount: 500, note: 'Deposit while locked' }),
        })
      );
      expect(incNoPin.status).toBe(201);
      // Wallet A balance is now 3500

      // 5) EXPENSE with valid PIN "2468" -> 201 Created (balance -> 3000), and GET /api/transactions strips pinHash
      const expValidPin = await createTransactionRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: walletAId, type: 'EXPENSE', amount: 500, note: 'Unlocked with PIN', pin: '2468' }),
        })
      );
      expect(expValidPin.status).toBe(201);
      const expValidJson = await expValidPin.json();
      expect('pinHash' in expValidJson.data.wallet).toBe(false);
      const expenseTxId = expValidJson.data.id;

      // Verify GET /api/transactions also has zero pinHash leak
      const txListRes = await listTransactionsRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      const txListJson = await txListRes.json();
      expect(txListJson.data.transactions.every((t: { wallet?: Record<string, unknown> }) => !t.wallet || !('pinHash' in t.wallet))).toBe(true);

      // 6) Move EXPENSE from Wallet B into locked Wallet A without PIN -> 403 FOLDER_LOCKED_PIN_REQUIRED
      const bExpRes = await createTransactionRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletId: walletBId, type: 'EXPENSE', amount: 100, note: 'Move test expense' }),
        })
      );
      expect(bExpRes.status).toBe(201);
      const bExpId = (await bExpRes.json()).data.id;

      const moveNoPin = await moveTransactionRoute(
        new NextRequest(`http://localhost:3000/api/transactions/${bExpId}/move`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ targetWalletId: walletAId, confirmed: true }),
        }),
        { params: { id: bExpId } }
      );
      expect(moveNoPin.status).toBe(403);
      expect((await moveNoPin.json()).code).toBe('FOLDER_LOCKED_PIN_REQUIRED');

      // 7) Cancel expenseTxId on locked Wallet A, then attempt Restore WITHOUT PIN -> 403, WITH PIN -> 200
      const cancelRes = await cancelTransactionRoute(
        new NextRequest(`http://localhost:3000/api/transactions/${expenseTxId}/cancel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: expenseTxId } }
      );
      expect(cancelRes.status).toBe(200);

      const restoreNoPin = await restoreTransactionRoute(
        new NextRequest(`http://localhost:3000/api/transactions/${expenseTxId}/restore`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: expenseTxId } }
      );
      expect(restoreNoPin.status).toBe(403);
      expect((await restoreNoPin.json()).code).toBe('FOLDER_LOCKED_PIN_REQUIRED');

      const restoreWithPin = await restoreTransactionRoute(
        new NextRequest(`http://localhost:3000/api/transactions/${expenseTxId}/restore`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ confirmed: true, pin: '2468' }),
        }),
        { params: { id: expenseTxId } }
      );
      expect(restoreWithPin.status).toBe(200);

      // 8) Unlock Wallet A: wrong PIN -> 403, valid PIN "2468" -> 200 (isLocked: false)
      const unlockWrong = await unlockWalletPinRoute(
        new NextRequest(`http://localhost:3000/api/wallets/${walletAId}/unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ pin: '0000' }),
        }),
        { params: { id: walletAId } }
      );
      expect(unlockWrong.status).toBe(403);
      expect((await unlockWrong.json()).code).toBe('INVALID_WALLET_PIN');

      const unlockOk = await unlockWalletPinRoute(
        new NextRequest(`http://localhost:3000/api/wallets/${walletAId}/unlock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ pin: '2468' }),
        }),
        { params: { id: walletAId } }
      );
      expect(unlockOk.status).toBe(200);
      const unlockJson = await unlockOk.json();
      expect(unlockJson.data.isLocked).toBe(false);
      expect('pinHash' in unlockJson.data).toBe(false);
    });
  });

  describe('TEST-23: Multi-Select Batch Archive with All-or-Nothing Ownership Guard (AC-23 / BR-10)', () => {
    it('requires confirmed=true (400), aborts atomically on foreign wallet (403), and archives owned batch cleanly (200)', async () => {
      // Seed a transaction in W1 so we verify history remains intact across archive/unarchive in TEST-24
      await prisma.transaction.create({
        data: {
          walletId: walletW1Id,
          createdById: user1Id,
          type: 'INCOME',
          amount: 250,
          note: 'F09b Historical Entry in W1',
        },
      });

      // 1) Missing confirmed: true -> 400 CONFIRMATION_REQUIRED
      const unconfirmedRes = await batchArchiveWalletsRoute(
        new NextRequest('http://localhost:3000/api/wallets/batch-archive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletIds: [walletW1Id, walletW2Id], confirmed: false }),
        })
      );
      expect(unconfirmedRes.status).toBe(400);
      expect((await unconfirmedRes.json()).code).toBe('CONFIRMATION_REQUIRED');

      // 2) Mixed batch containing user2's wallet W3 -> 403 FORBIDDEN and W1 stays active (all-or-nothing!)
      const foreignBatchRes = await batchArchiveWalletsRoute(
        new NextRequest('http://localhost:3000/api/wallets/batch-archive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletIds: [walletW1Id, user2WalletW3Id], confirmed: true }),
        })
      );
      expect(foreignBatchRes.status).toBe(403);
      const w1StillActive = await prisma.wallet.findUnique({ where: { id: walletW1Id } });
      expect(w1StillActive?.isArchived).toBe(false);

      // Lock W1 before batch-archiving so TEST-24 also verifies unarchive preserves isLocked (PR #60 review note!)
      const lockW1 = await setWalletPinRoute(
        new NextRequest(`http://localhost:3000/api/wallets/${walletW1Id}/pin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ pin: '1357' }),
        }),
        { params: { id: walletW1Id } }
      );
      expect(lockW1.status).toBe(200);

      // 3) Valid batch [W1, W2] with confirmed: true -> 200 OK
      const batchOkRes = await batchArchiveWalletsRoute(
        new NextRequest('http://localhost:3000/api/wallets/batch-archive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ walletIds: [walletW1Id, walletW2Id], confirmed: true }),
        })
      );
      expect(batchOkRes.status).toBe(200);
      const batchJson = await batchOkRes.json();
      expect(batchJson.data.archivedCount).toBe(2);
      expect(batchJson.data.totalArchivedBalance).toBe(3000);
      expect(batchJson.data.wallets.every((w: Record<string, unknown>) => !('pinHash' in w))).toBe(true);

      // Verify W1 & W2 are hidden from default GET /api/wallets
      const activeListRes = await listWalletsRoute(
        new NextRequest('http://localhost:3000/api/wallets', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      const activeIds = (await activeListRes.json()).data.wallets.map((w: { id: string }) => w.id);
      expect(activeIds).not.toContain(walletW1Id);
      expect(activeIds).not.toContain(walletW2Id);
    });
  });

  describe('TEST-24: Reversible Unarchive Recovery & RBAC (AC-24 / BR-10)', () => {
    it('lists archived wallets via includeArchived=true, enforces confirmation/RBAC, restores W1 with preserved isLocked and history', async () => {
      // 1) GET /api/wallets?includeArchived=true returns archived W1 & W2
      const allRes = await listWalletsRoute(
        new NextRequest('http://localhost:3000/api/wallets?includeArchived=true', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      expect(allRes.status).toBe(200);
      const allJson = await allRes.json();
      const archivedW1 = allJson.data.wallets.find((w: { id: string }) => w.id === walletW1Id);
      expect(archivedW1?.isArchived).toBe(true);
      expect('pinHash' in archivedW1).toBe(false);

      // 2) Unarchive without confirmed: true -> 400 CONFIRMATION_REQUIRED
      const noConfirmRes = await unarchiveWalletRoute(
        new NextRequest(`http://localhost:3000/api/wallets/${walletW1Id}/unarchive`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ confirmed: false }),
        }),
        { params: { id: walletW1Id } }
      );
      expect(noConfirmRes.status).toBe(400);
      expect((await noConfirmRes.json()).code).toBe('CONFIRMATION_REQUIRED');

      // 3) Cross-user (user2) & ADMIN attempts -> 403 FORBIDDEN
      const user2Unarchive = await unarchiveWalletRoute(
        new NextRequest(`http://localhost:3000/api/wallets/${walletW1Id}/unarchive`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user2Token}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: walletW1Id } }
      );
      expect(user2Unarchive.status).toBe(403);

      const adminUnarchive = await unarchiveWalletRoute(
        new NextRequest(`http://localhost:3000/api/wallets/${walletW1Id}/unarchive`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${adminToken}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: walletW1Id } }
      );
      expect(adminUnarchive.status).toBe(403);

      // 4) Owner unarchives W1 with confirmed: true -> 200 OK, preserves isLocked=true (cannot bypass PIN lock!)
      const unarchiveOk = await unarchiveWalletRoute(
        new NextRequest(`http://localhost:3000/api/wallets/${walletW1Id}/unarchive`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ confirmed: true }),
        }),
        { params: { id: walletW1Id } }
      );
      expect(unarchiveOk.status).toBe(200);
      const unarchiveJson = await unarchiveOk.json();
      expect(unarchiveJson.data.isArchived).toBe(false);
      expect(unarchiveJson.data.isLocked).toBe(true); // Preserved per PR #60 review note
      expect('pinHash' in unarchiveJson.data).toBe(false);

      // Verify W1 is back in active wallets and transaction history is intact
      const activeAfter = await listWalletsRoute(
        new NextRequest('http://localhost:3000/api/wallets', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      const activeAfterJson = await activeAfter.json();
      expect(activeAfterJson.data.wallets.some((w: { id: string }) => w.id === walletW1Id)).toBe(true);

      const historyCount = await prisma.transaction.count({ where: { walletId: walletW1Id } });
      expect(historyCount).toBeGreaterThanOrEqual(1);
    });
  });
});
