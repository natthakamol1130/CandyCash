import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { signSessionToken } from '../src/lib/auth';
import { GET as listEnvelopesRoute, POST as createEnvelopeRoute } from '../src/app/api/envelopes/route';
import { PATCH as updateEnvelopeRoute, DELETE as deleteEnvelopeRoute } from '../src/app/api/envelopes/[id]/route';
import { POST as createTransactionRoute } from '../src/app/api/transactions/route';
import { POST as createCategoryRoute } from '../src/app/api/categories/route';
import { DELETE as deleteCategoryRoute } from '../src/app/api/categories/[id]/route';
import { POST as createTemplateRoute } from '../src/app/api/budget-templates/route';
import { DELETE as deleteTemplateRoute } from '../src/app/api/budget-templates/[id]/route';

describe('F-07: Category Budget Envelopes, Over-Budget Double-Check & POL-04 Safe Delete (AC-16, AC-17)', () => {
  const user1Id = 'u07-1111-1111-1111-111111111111';
  const user2Id = 'u07-2222-2222-2222-222222222222';
  const adminId = 'u07-9999-9999-9999-999999999999';

  let user1Token = '';
  let user2Token = '';
  let adminToken = '';

  let user1WalletId = '';
  let foodCategoryId = '';
  let leisureCategoryId = '';
  let salaryCategoryId = '';
  let createdEnvelopeId = '';
  const createdCategoryIds: string[] = [];
  const createdTemplateIds: string[] = [];

  beforeAll(async () => {
    const hash = await bcrypt.hash('password123', 10);

    const u1 = await prisma.user.upsert({
      where: { email: 'f07_user1@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: user1Id,
        email: 'f07_user1@candycash.local',
        passwordHash: hash,
        fullName: 'F07 User One',
        role: 'USER',
        monthlyBudgetTarget: 12000,
      },
    });

    const u2 = await prisma.user.upsert({
      where: { email: 'f07_user2@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: user2Id,
        email: 'f07_user2@candycash.local',
        passwordHash: hash,
        fullName: 'F07 User Two',
        role: 'USER',
        monthlyBudgetTarget: 10000,
      },
    });

    const adm = await prisma.user.upsert({
      where: { email: 'f07_admin@candycash.local' },
      update: { passwordHash: hash },
      create: {
        id: adminId,
        email: 'f07_admin@candycash.local',
        passwordHash: hash,
        fullName: 'F07 Admin',
        role: 'ADMIN',
      },
    });

    user1Token = await signSessionToken({ userId: u1.id, email: u1.email, fullName: u1.fullName, role: 'USER' });
    user2Token = await signSessionToken({ userId: u2.id, email: u2.email, fullName: u2.fullName, role: 'USER' });
    adminToken = await signSessionToken({ userId: adm.id, email: adm.email, fullName: adm.fullName, role: 'ADMIN' });

    // Clean any leftover envelopes/transactions for isolated F07 test users
    await prisma.budgetEnvelope.deleteMany({ where: { userId: { in: [user1Id, user2Id] } } });
    await prisma.transaction.deleteMany({ where: { createdById: { in: [user1Id, user2Id] } } });
    await prisma.wallet.deleteMany({ where: { ownerId: { in: [user1Id, user2Id] } } });

    const wallet = await prisma.wallet.create({
      data: {
        ownerId: user1Id,
        name: 'F07 Main Wallet',
        walletType: 'BANK',
        balance: 5000.0,
      },
    });
    user1WalletId = wallet.id;

    // Create dedicated EXPENSE and INCOME categories for deterministic isolation
    const suffix = Date.now();
    const foodCat = await prisma.category.create({
      data: { name: `F07 Food ${suffix}`, type: 'EXPENSE', icon: 'utensils', isSystem: true },
    });
    foodCategoryId = foodCat.id;
    createdCategoryIds.push(foodCat.id);

    const leisureCat = await prisma.category.create({
      data: { name: `F07 Leisure ${suffix}`, type: 'EXPENSE', icon: 'shopping-bag', isSystem: true },
    });
    leisureCategoryId = leisureCat.id;
    createdCategoryIds.push(leisureCat.id);

    const salaryCat = await prisma.category.create({
      data: { name: `F07 Salary ${suffix}`, type: 'INCOME', icon: 'banknote', isSystem: true },
    });
    salaryCategoryId = salaryCat.id;
    createdCategoryIds.push(salaryCat.id);
  });

  afterAll(async () => {
    await prisma.budgetEnvelope.deleteMany({ where: { userId: { in: [user1Id, user2Id] } } });
    await prisma.transaction.deleteMany({ where: { createdById: { in: [user1Id, user2Id] } } });
    await prisma.wallet.deleteMany({ where: { ownerId: { in: [user1Id, user2Id] } } });
    if (createdCategoryIds.length > 0) {
      await prisma.category.deleteMany({ where: { id: { in: createdCategoryIds } } });
    }
    if (createdTemplateIds.length > 0) {
      await prisma.budgetTemplate.deleteMany({ where: { id: { in: createdTemplateIds } } });
    }
  });

  describe('TEST-16: Category Envelope CRUD, 3-Tier Status, BR-07 Separation & RBAC (AC-16)', () => {
    it('creates an EXPENSE category envelope and classifies SAFE / WARNING / EXCEEDED accurately while excluding non-EXPENSE & cancelled rows (BR-07)', async () => {
      // Seed current-month transactions: 2500 EXPENSE (counts), 900 cancelled EXPENSE (ignored), 1200 TRANSFER_OUT (ignored), 800 SAVINGS_ALLOCATION (ignored)
      const now = new Date();
      await prisma.transaction.createMany({
        data: [
          {
            walletId: user1WalletId,
            categoryId: foodCategoryId,
            createdById: user1Id,
            type: 'EXPENSE',
            amount: 2500.0,
            note: 'F07 Active Food Spend',
            transactionDate: now,
            isCancelled: false,
          },
          {
            walletId: user1WalletId,
            categoryId: foodCategoryId,
            createdById: user1Id,
            type: 'EXPENSE',
            amount: 900.0,
            note: 'F07 Cancelled Food Spend',
            transactionDate: now,
            isCancelled: true,
            cancelledAt: now,
          },
          {
            walletId: user1WalletId,
            categoryId: foodCategoryId,
            createdById: user1Id,
            type: 'TRANSFER_OUT',
            amount: 1200.0,
            note: 'F07 Transfer Should Not Count',
            transactionDate: now,
            isCancelled: false,
          },
          {
            walletId: user1WalletId,
            categoryId: foodCategoryId,
            createdById: user1Id,
            type: 'SAVINGS_ALLOCATION',
            amount: 800.0,
            note: 'F07 Savings Should Not Count',
            transactionDate: now,
            isCancelled: false,
          },
        ],
      });

      // 1) POST /api/envelopes for Food (limit 3000, threshold 80%) -> 2500/3000 = 83.3% WARNING
      const createRes = await createEnvelopeRoute(
        new NextRequest('http://localhost:3000/api/envelopes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            categoryId: foodCategoryId,
            monthlyLimit: 3000,
            alertThresholdPercent: 80,
          }),
        })
      );

      expect(createRes.status).toBe(201);
      const createJson = await createRes.json();
      expect(createJson.success).toBe(true);
      expect(createJson.data.spentThisMonth).toBe(2500);
      expect(createJson.data.remainingAmount).toBe(500);
      expect(createJson.data.usagePercent).toBe(83.3);
      expect(createJson.data.status).toBe('WARNING');
      createdEnvelopeId = createJson.data.id;

      // Also create Leisure envelope (0 spent -> SAFE)
      const leisureRes = await createEnvelopeRoute(
        new NextRequest('http://localhost:3000/api/envelopes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ categoryId: leisureCategoryId, monthlyLimit: 2000 }),
        })
      );
      expect(leisureRes.status).toBe(201);
      const leisureJson = await leisureRes.json();
      expect(leisureJson.data.status).toBe('SAFE');
      expect(leisureJson.data.usagePercent).toBe(0);

      // GET /api/envelopes returns both envelopes accurately
      const listRes = await listEnvelopesRoute(
        new NextRequest('http://localhost:3000/api/envelopes', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      expect(listRes.status).toBe(200);
      const listJson = await listRes.json();
      expect(listJson.success).toBe(true);
      expect(listJson.data.envelopes).toHaveLength(2);
    });

    it('rejects duplicate category envelope (409), INCOME category (422), and invalid limit/threshold (400)', async () => {
      // Duplicate Food envelope -> 409 ENVELOPE_ALREADY_EXISTS
      const dupRes = await createEnvelopeRoute(
        new NextRequest('http://localhost:3000/api/envelopes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ categoryId: foodCategoryId, monthlyLimit: 4000 }),
        })
      );
      expect(dupRes.status).toBe(409);
      const dupJson = await dupRes.json();
      expect(dupJson.code).toBe('ENVELOPE_ALREADY_EXISTS');

      // INCOME category -> 422 INVALID_ENVELOPE_CATEGORY
      const incomeCatRes = await createEnvelopeRoute(
        new NextRequest('http://localhost:3000/api/envelopes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ categoryId: salaryCategoryId, monthlyLimit: 5000 }),
        })
      );
      expect(incomeCatRes.status).toBe(422);
      const incomeCatJson = await incomeCatRes.json();
      expect(incomeCatJson.code).toBe('INVALID_ENVELOPE_CATEGORY');

      // monthlyLimit <= 0 -> 400 INVALID_BUDGET_LIMIT
      const badLimitRes = await createEnvelopeRoute(
        new NextRequest('http://localhost:3000/api/envelopes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ categoryId: leisureCategoryId, monthlyLimit: 0 }),
        })
      );
      expect(badLimitRes.status).toBe(400);
      expect((await badLimitRes.json()).code).toBe('INVALID_BUDGET_LIMIT');

      // alertThresholdPercent out of [1, 100] -> 400 INVALID_THRESHOLD
      const badThresholdRes = await createEnvelopeRoute(
        new NextRequest('http://localhost:3000/api/envelopes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ categoryId: leisureCategoryId, monthlyLimit: 1000, alertThresholdPercent: 120 }),
        })
      );
      expect(badThresholdRes.status).toBe(400);
      expect((await badThresholdRes.json()).code).toBe('INVALID_THRESHOLD');
    });

    it('blocks cross-user (user2) and ADMIN access to envelopes with 403 FORBIDDEN (BR-03)', async () => {
      // ADMIN GET /api/envelopes -> 403
      const adminGet = await listEnvelopesRoute(
        new NextRequest('http://localhost:3000/api/envelopes', {
          headers: { cookie: `candycash_session=${adminToken}` },
        })
      );
      expect(adminGet.status).toBe(403);

      // user2 PATCH user1's envelope -> 403
      const user2Patch = await updateEnvelopeRoute(
        new NextRequest(`http://localhost:3000/api/envelopes/${createdEnvelopeId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user2Token}` },
          body: JSON.stringify({ monthlyLimit: 9999 }),
        }),
        { params: { id: createdEnvelopeId } }
      );
      expect(user2Patch.status).toBe(403);

      // user2 DELETE user1's envelope -> 403
      const user2Delete = await deleteEnvelopeRoute(
        new NextRequest(`http://localhost:3000/api/envelopes/${createdEnvelopeId}`, {
          method: 'DELETE',
          headers: { cookie: `candycash_session=${user2Token}` },
        }),
        { params: { id: createdEnvelopeId } }
      );
      expect(user2Delete.status).toBe(403);

      // ADMIN DELETE user1's envelope -> 403
      const adminDelete = await deleteEnvelopeRoute(
        new NextRequest(`http://localhost:3000/api/envelopes/${createdEnvelopeId}`, {
          method: 'DELETE',
          headers: { cookie: `candycash_session=${adminToken}` },
        }),
        { params: { id: createdEnvelopeId } }
      );
      expect(adminDelete.status).toBe(403);
    });

    it('allows owner to PATCH envelope limit and DELETE envelope without deleting transactions', async () => {
      // PATCH Food envelope limit from 3000 -> 2500 -> 2500/2500 = 100% EXCEEDED
      const patchRes = await updateEnvelopeRoute(
        new NextRequest(`http://localhost:3000/api/envelopes/${createdEnvelopeId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ monthlyLimit: 2500 }),
        }),
        { params: { id: createdEnvelopeId } }
      );
      expect(patchRes.status).toBe(200);
      const patchJson = await patchRes.json();
      expect(patchJson.data.status).toBe('EXCEEDED');
      expect(patchJson.data.usagePercent).toBe(100.0);

      // Restore Food envelope limit back to 3000 for TEST-17
      const resetRes = await updateEnvelopeRoute(
        new NextRequest(`http://localhost:3000/api/envelopes/${createdEnvelopeId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({ monthlyLimit: 3000 }),
        }),
        { params: { id: createdEnvelopeId } }
      );
      expect(resetRes.status).toBe(200);

      // Delete the Leisure envelope only -> transactions remain intact
      const leisureEnv = await prisma.budgetEnvelope.findUnique({
        where: { userId_categoryId: { userId: user1Id, categoryId: leisureCategoryId } },
      });
      const delRes = await deleteEnvelopeRoute(
        new NextRequest(`http://localhost:3000/api/envelopes/${leisureEnv!.id}`, {
          method: 'DELETE',
          headers: { cookie: `candycash_session=${user1Token}` },
        }),
        { params: { id: leisureEnv!.id } }
      );
      expect(delRes.status).toBe(200);
    });
  });

  describe('TEST-17: Double-Check Over-Budget Guardrail on POST /api/transactions (AC-17)', () => {
    it('rejects over-budget EXPENSE without overBudgetConfirmed with 409 + metrics, allows with overBudgetConfirmed=true, and still enforces BR-02 overdraft 422', async () => {
      // Currently Food spent = 2500, limit = 3000, wallet balance = 5000
      // Add 100 within limit -> 2600/3000 succeeds immediately without confirmation
      const withinRes = await createTransactionRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            walletId: user1WalletId,
            categoryId: foodCategoryId,
            type: 'EXPENSE',
            amount: 100,
            note: 'Coffee within limit',
          }),
        })
      );
      expect(withinRes.status).toBe(201);
      // Wallet balance is now 4900, Food spent = 2600

      // 1) Submit EXPENSE 600 (projected 3200 > 3000) WITHOUT overBudgetConfirmed -> 409
      const blockedRes = await createTransactionRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            walletId: user1WalletId,
            categoryId: foodCategoryId,
            type: 'EXPENSE',
            amount: 600,
            note: 'Over-budget dinner',
          }),
        })
      );
      expect(blockedRes.status).toBe(409);
      const blockedJson = await blockedRes.json();
      expect(blockedJson.success).toBe(false);
      expect(blockedJson.code).toBe('OVER_BUDGET_CONFIRMATION_REQUIRED');
      expect(blockedJson.details).toMatchObject({
        envelopeId: createdEnvelopeId,
        monthlyLimit: 3000,
        currentSpent: 2600,
        projectedSpent: 3200,
        overByAmount: 200,
      });

      // Wallet balance must remain 4900 unchanged
      const unchangedWallet = await prisma.wallet.findUnique({ where: { id: user1WalletId } });
      expect(unchangedWallet?.balance).toBe(4900);

      // 2) Re-submit WITH overBudgetConfirmed: true -> 201 Created, wallet = 4300, envelope EXCEEDED (106.7%)
      const confirmedRes = await createTransactionRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            walletId: user1WalletId,
            categoryId: foodCategoryId,
            type: 'EXPENSE',
            amount: 600,
            note: 'Over-budget dinner confirmed',
            overBudgetConfirmed: true,
          }),
        })
      );
      expect(confirmedRes.status).toBe(201);
      const confirmedWallet = await prisma.wallet.findUnique({ where: { id: user1WalletId } });
      expect(confirmedWallet?.balance).toBe(4300);

      const envCheckRes = await listEnvelopesRoute(
        new NextRequest('http://localhost:3000/api/envelopes', {
          headers: { cookie: `candycash_session=${user1Token}` },
        })
      );
      const envCheckJson = await envCheckRes.json();
      const foodEnv = envCheckJson.data.envelopes.find((e: { id: string }) => e.id === createdEnvelopeId);
      expect(foodEnv.spentThisMonth).toBe(3200);
      expect(foodEnv.usagePercent).toBe(106.7);
      expect(foodEnv.status).toBe('EXCEEDED');

      // 3) Overdraft EXPENSE 6000 (> wallet 4300) WITH overBudgetConfirmed: true -> STILL 422 INSUFFICIENT_BALANCE (BR-02)
      const overdraftRes = await createTransactionRoute(
        new NextRequest('http://localhost:3000/api/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${user1Token}` },
          body: JSON.stringify({
            walletId: user1WalletId,
            categoryId: foodCategoryId,
            type: 'EXPENSE',
            amount: 6000,
            note: 'Overdraft attempt with overBudgetConfirmed',
            overBudgetConfirmed: true,
          }),
        })
      );
      expect(overdraftRes.status).toBe(422);
      const overdraftJson = await overdraftRes.json();
      expect(overdraftJson.code).toBe('INSUFFICIENT_BALANCE');
    });
  });

  describe('POL-04: Safe Admin Delete Guard (409 CATEGORY_IN_USE & Core Protection)', () => {
    it('blocks USER from deleting categories/templates (403), protects 6 core categories & in-use categories (409), and deletes unused custom items (200)', async () => {
      // USER cannot delete category -> 403
      const userDelRes = await deleteCategoryRoute(
        new NextRequest(`http://localhost:3000/api/categories/${foodCategoryId}`, {
          method: 'DELETE',
          headers: { cookie: `candycash_session=${user1Token}` },
        }),
        { params: { id: foodCategoryId } }
      );
      expect(userDelRes.status).toBe(403);

      // ADMIN deleting a core seeded category (catFood) -> 409 CORE_CATEGORY_PROTECTED
      const coreDelRes = await deleteCategoryRoute(
        new NextRequest('http://localhost:3000/api/categories/c2222222-2222-2222-2222-222222222222', {
          method: 'DELETE',
          headers: { cookie: `candycash_session=${adminToken}` },
        }),
        { params: { id: 'c2222222-2222-2222-2222-222222222222' } }
      );
      expect(coreDelRes.status).toBe(409);
      expect((await coreDelRes.json()).code).toBe('CORE_CATEGORY_PROTECTED');

      // ADMIN deleting foodCategoryId (referenced by BudgetEnvelope & Transactions) -> 409 CATEGORY_IN_USE (prevents onDelete: Cascade loss)
      const inUseDelRes = await deleteCategoryRoute(
        new NextRequest(`http://localhost:3000/api/categories/${foodCategoryId}`, {
          method: 'DELETE',
          headers: { cookie: `candycash_session=${adminToken}` },
        }),
        { params: { id: foodCategoryId } }
      );
      expect(inUseDelRes.status).toBe(409);
      expect((await inUseDelRes.json()).code).toBe('CATEGORY_IN_USE');

      // Verify BudgetEnvelope was NOT cascade-deleted
      const stillExists = await prisma.budgetEnvelope.findUnique({ where: { id: createdEnvelopeId } });
      expect(stillExists).not.toBeNull();

      // ADMIN creates and deletes an unused custom category -> 201 then 200
      const customCatRes = await createCategoryRoute(
        new NextRequest('http://localhost:3000/api/categories', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${adminToken}` },
          body: JSON.stringify({ name: `F07 Deletable Cat ${Date.now()}`, type: 'EXPENSE', icon: 'tag' }),
        })
      );
      expect(customCatRes.status).toBe(201);
      const customCatId = (await customCatRes.json()).data.id;
      createdCategoryIds.push(customCatId);

      const delOkRes = await deleteCategoryRoute(
        new NextRequest(`http://localhost:3000/api/categories/${customCatId}`, {
          method: 'DELETE',
          headers: { cookie: `candycash_session=${adminToken}` },
        }),
        { params: { id: customCatId } }
      );
      expect(delOkRes.status).toBe(200);

      // ADMIN creates a custom ratio template (60/20/20) and deletes it -> 201 then 200
      const customTplRes = await createTemplateRoute(
        new NextRequest('http://localhost:3000/api/budget-templates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: `candycash_session=${adminToken}` },
          body: JSON.stringify({
            name: `F07 Custom 60/20/20 ${Date.now()}`,
            description: 'Custom student ratio',
            rulesJson: JSON.stringify({ needs: 60, wants: 20, savings: 20, recommendedMonthlyBudget: 15000 }),
          }),
        })
      );
      expect(customTplRes.status).toBe(201);
      const customTplId = (await customTplRes.json()).data.id;
      createdTemplateIds.push(customTplId);

      const delTplRes = await deleteTemplateRoute(
        new NextRequest(`http://localhost:3000/api/budget-templates/${customTplId}`, {
          method: 'DELETE',
          headers: { cookie: `candycash_session=${adminToken}` },
        }),
        { params: { id: customTplId } }
      );
      expect(delTplRes.status).toBe(200);
    });
  });
});
