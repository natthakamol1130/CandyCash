import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import { translations } from '../src/lib/i18n';

// In-memory Prisma mock so route regression tests execute deterministically
// both locally (without a live DB) and in CI against the real route handlers.
const mockCategories: Array<{
  id: string;
  name: string;
  type: string;
  icon: string;
  isSystem: boolean;
  createdById: string | null;
}> = [];

const mockTemplates: Array<{
  id: string;
  name: string;
  description: string | null;
  rulesJson: string;
  isSystem: boolean;
  createdAt: Date;
}> = [];

vi.mock('@/lib/prisma', () => ({
  prisma: {
    category: {
      findMany: vi.fn(async () => [...mockCategories]),
      findFirst: vi.fn(async (args?: { where?: { name?: unknown; type?: string } }) => {
        const where = args?.where;
        if (!where) return null;
        return (
          mockCategories.find((cat) => {
            const typeMatches = !where.type || cat.type === where.type;
            if (!typeMatches) return false;
            if (typeof where.name === 'string') {
              return cat.name === where.name;
            }
            if (where.name && typeof where.name === 'object' && 'equals' in where.name) {
              const target = String((where.name as { equals: string }).equals);
              const mode = (where.name as { mode?: string }).mode;
              return mode === 'insensitive'
                ? cat.name.toLowerCase() === target.toLowerCase()
                : cat.name === target;
            }
            return false;
          }) || null
        );
      }),
      create: vi.fn(async (args: { data: { name: string; type: string; icon?: string; isSystem?: boolean; createdById?: string | null } }) => {
        const item = {
          id: `cat-${mockCategories.length + 1}`,
          name: args.data.name,
          type: args.data.type,
          icon: args.data.icon ?? 'tag',
          isSystem: args.data.isSystem ?? true,
          createdById: args.data.createdById ?? null,
        };
        mockCategories.push(item);
        return item;
      }),
    },
    budgetTemplate: {
      findMany: vi.fn(async () => [...mockTemplates]),
      findFirst: vi.fn(async (args?: { where?: { name?: unknown } }) => {
        const where = args?.where;
        if (!where) return null;
        return (
          mockTemplates.find((tpl) => {
            if (typeof where.name === 'string') {
              return tpl.name === where.name;
            }
            if (where.name && typeof where.name === 'object' && 'equals' in where.name) {
              const target = String((where.name as { equals: string }).equals);
              const mode = (where.name as { mode?: string }).mode;
              return mode === 'insensitive'
                ? tpl.name.toLowerCase() === target.toLowerCase()
                : tpl.name === target;
            }
            return false;
          }) || null
        );
      }),
      create: vi.fn(async (args: { data: { name: string; description?: string | null; rulesJson: string; isSystem?: boolean } }) => {
        const item = {
          id: `tpl-${mockTemplates.length + 1}`,
          name: args.data.name,
          description: args.data.description ?? null,
          rulesJson: args.data.rulesJson,
          isSystem: args.data.isSystem ?? true,
          createdAt: new Date(),
        };
        mockTemplates.push(item);
        return item;
      }),
    },
  },
}));

vi.mock('@/lib/request-auth', () => ({
  requireAnySession: vi.fn(async () => ({
    session: { userId: '99999999-9999-9999-9999-999999999999', role: 'ADMIN', email: 'admin@candycash.local' },
    errorResponse: null,
  })),
  requireAdminSession: vi.fn(async () => ({
    session: { userId: '99999999-9999-9999-9999-999999999999', role: 'ADMIN', email: 'admin@candycash.local' },
    errorResponse: null,
  })),
}));

import { POST as createCategoryRoute } from '../src/app/api/categories/route';
import { POST as createBudgetTemplateRoute } from '../src/app/api/budget-templates/route';

const dashboardSource = fs.readFileSync(
  path.resolve(__dirname, '../src/app/dashboard/page.tsx'),
  'utf-8'
);

describe('Lab 6 UAT Regression Suite (Issues #40 - #46)', () => {
  beforeEach(() => {
    mockCategories.length = 0;
    mockTemplates.length = 0;
    vi.clearAllMocks();
  });

  describe('Issue #40 (DEFECT-01): Set Budget Visual Confirmation Feedback', () => {
    it('defines localized budget-saved confirmation text and triggers feedback state in handleUpdateBudget', () => {
      expect((translations.en as Record<string, string>).budgetSavedSuccess).toBeTruthy();
      expect((translations.th as Record<string, string>).budgetSavedSuccess).toBeTruthy();

      const updateBudgetBlock = dashboardSource.slice(
        dashboardSource.indexOf('const handleUpdateBudget'),
        dashboardSource.indexOf('const handleCreateSystemCategory')
      );
      expect(updateBudgetBlock).toMatch(/setBudgetSaved\s*\(\s*true\s*\)/);
      expect(dashboardSource).toContain('t.budgetSavedSuccess');
    });
  });

  describe('Issue #41 (DEFECT-02): Thai/English Localization Consistency', () => {
    it('localizes USER/ADMIN role badges and EXPENSE/INCOME type badges in Thai mode', () => {
      expect(translations.th.userRole).not.toBe('USER');
      expect(translations.th.adminRole).not.toBe('ADMIN');
      expect((translations.th as Record<string, string>).expenseBadge).toBeTruthy();
      expect((translations.th as Record<string, string>).incomeBadge).toBeTruthy();
      expect((translations.th as Record<string, string>).expenseBadge).not.toBe('EXPENSE');
      expect((translations.th as Record<string, string>).incomeBadge).not.toBe('INCOME');

      // Dashboard header must use translated role label instead of raw {user.role}
      expect(dashboardSource).toContain("user.role === 'ADMIN' ? t.adminRole : t.userRole");
      // Bilingual formatting helper must be applied to folder names and transaction notes
      expect(dashboardSource).toContain('formatBilingualLabel(');
    });
  });

  describe('Issue #42 (DEFECT-03 / UAT-11): Switching EXPENSE -> INCOME Resets Stale Category & Shows In-Modal Error', () => {
    it('resets txCategoryId when switching transaction type tabs and displays error inside the Record Entry modal', () => {
      const createTxModal = dashboardSource.slice(
        dashboardSource.indexOf('{/* Create Transaction Modal'),
        dashboardSource.indexOf('{/* Create Wallet Modal')
      );

      // Must NOT use bare onClick={() => setTxType('INCOME')} without resetting txCategoryId
      expect(createTxModal).not.toMatch(/onClick=\{\(\)\s*=>\s*setTxType\(['"]INCOME['"]\)\}/);
      expect(createTxModal).not.toMatch(/onClick=\{\(\)\s*=>\s*setTxType\(['"]EXPENSE['"]\)\}/);

      // Either invokes handleTxTypeChange or explicitly calls setTxCategoryId('')
      const resetsCategory =
        createTxModal.includes("setTxCategoryId('')") ||
        (createTxModal.includes('handleTxTypeChange(') &&
          dashboardSource.includes("setTxCategoryId('')"));
      expect(resetsCategory).toBe(true);

      // Error message must be rendered inside the Create Transaction modal (not hidden behind backdrop)
      expect(createTxModal).toMatch(/\{error\s*&&/);
    });
  });

  describe('Issue #43 (DEFECT-04 / UAT-12): Move, Cancel, and Restore Modals Block Projected Overdraft & Show In-Modal Errors', () => {
    it('prevents submitting projected negative balances in Move, Cancel, and Restore modals with inline warnings and errors', () => {
      const moveModal = dashboardSource.slice(
        dashboardSource.indexOf('{/* Double-Check Move Transaction Modal'),
        dashboardSource.indexOf('{/* Double-Check Cancel Transaction Modal')
      );
      const cancelModal = dashboardSource.slice(
        dashboardSource.indexOf('{/* Double-Check Cancel Transaction Modal'),
        dashboardSource.indexOf('{/* Double-Check Archive Modal')
      );
      const restoreModal = dashboardSource.slice(
        dashboardSource.indexOf('{/* Double-Check Restore Modal')
      );

      // Move modal: detects negative projected balance, disables confirm button, shows warning & error
      expect(moveModal).toMatch(/isMoveOverdraft|sourceAfter\s*<\s*0|targetAfter\s*<\s*0/);
      expect(moveModal).toMatch(/disabled=\{[^}]*(isMoveOverdraft|sourceAfter\s*<\s*0|targetAfter\s*<\s*0)[^}]*\}/);
      expect(moveModal).toMatch(/\{error\s*&&/);

      // Cancel modal: detects negative projected balance, disables confirm button, shows warning & error
      expect(cancelModal).toMatch(/isCancelOverdraft|after\s*<\s*0/);
      expect(cancelModal).toMatch(/disabled=\{[^}]*(isCancelOverdraft|after\s*<\s*0)[^}]*\}/);
      expect(cancelModal).toMatch(/\{error\s*&&/);

      // Restore modal: disables confirm button on overdraft & renders in-modal error
      expect(restoreModal).toMatch(/disabled=\{[^}]*isOverdraftState[^}]*\}/);
      expect(restoreModal).toMatch(/\{error\s*&&/);
    });
  });

  describe('Issue #44 (DEFECT-05 / UAT-10): Duplicate System Category Rejection (POST /api/categories)', () => {
    it('rejects duplicate category name+type case-insensitively with HTTP 409 Conflict', async () => {
      const req1 = new NextRequest('http://localhost:3000/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'UAT-Coffee', type: 'EXPENSE', icon: 'tag' }),
      });
      const res1 = await createCategoryRoute(req1);
      expect(res1.status).toBe(201);

      const req2 = new NextRequest('http://localhost:3000/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '  uat-coffee  ', type: 'EXPENSE', icon: 'tag' }),
      });
      const res2 = await createCategoryRoute(req2);
      const json2 = await res2.json();
      expect(res2.status).toBe(409);
      expect(json2.success).toBe(false);
      expect(json2.code).toBe('CATEGORY_ALREADY_EXISTS');
      expect(mockCategories).toHaveLength(1);

      // Same name under a different type (INCOME vs EXPENSE) should still be allowed
      const req3 = new NextRequest('http://localhost:3000/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'UAT-Coffee', type: 'INCOME', icon: 'tag' }),
      });
      const res3 = await createCategoryRoute(req3);
      expect(res3.status).toBe(201);
      expect(mockCategories).toHaveLength(2);

      // UAT-09 regression: bilingual duplicate ("อาหาร & เครื่องดื่ม" or "Food" vs "อาหาร & เครื่องดื่ม (Food)") -> 409
      mockCategories.push({
        id: 'c2222222-2222-2222-2222-222222222222',
        name: 'อาหาร & เครื่องดื่ม (Food)',
        type: 'EXPENSE',
        icon: 'utensils',
        isSystem: true,
        createdById: null,
      });

      const req4 = new NextRequest('http://localhost:3000/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'อาหาร & เครื่องดื่ม', type: 'EXPENSE', icon: 'tag' }),
      });
      const res4 = await createCategoryRoute(req4);
      const json4 = await res4.json();
      expect(res4.status).toBe(409);
      expect(json4.code).toBe('CATEGORY_ALREADY_EXISTS');

      const req5 = new NextRequest('http://localhost:3000/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'food', type: 'EXPENSE', icon: 'tag' }),
      });
      const res5 = await createCategoryRoute(req5);
      expect(res5.status).toBe(409);
    });
  });

  describe('Issue #45 (DEFECT-06 / UAT-14): Admin Dark Mode, Template Budget Display & Duplicate Template Rejection', () => {
    it('rejects duplicate budget template names case-insensitively with HTTP 409 Conflict', async () => {
      const req1 = new NextRequest('http://localhost:3000/api/budget-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'UAT Student 50/30/20',
          description: 'UAT Starter Plan',
          rulesJson: JSON.stringify({ needs: 50, wants: 30, savings: 20, recommendedMonthlyBudget: 15000 }),
        }),
      });
      const res1 = await createBudgetTemplateRoute(req1);
      expect(res1.status).toBe(201);

      const req2 = new NextRequest('http://localhost:3000/api/budget-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '  uat student 50/30/20 ',
          description: 'Duplicate Attempt',
          rulesJson: JSON.stringify({ needs: 50, wants: 30, savings: 20, recommendedMonthlyBudget: 15000 }),
        }),
      });
      const res2 = await createBudgetTemplateRoute(req2);
      const json2 = await res2.json();
      expect(res2.status).toBe(409);
      expect(json2.success).toBe(false);
      expect(json2.code).toBe('TEMPLATE_ALREADY_EXISTS');
      expect(mockTemplates).toHaveLength(1);
    });

    it('applies dark mode card classes on all 3 Admin cards and displays recommendedMonthlyBudget on template cards', () => {
      const adminBranch = dashboardSource.slice(
        dashboardSource.indexOf("{user?.role === 'ADMIN' ? ("),
        dashboardSource.indexOf('{/* Top Summary Banner */}')
      );

      // All 3 Admin card containers must have dark:bg-slate-900 classes
      const darkCardMatches = adminBranch.match(/dark:bg-slate-900/g) || [];
      expect(darkCardMatches.length).toBeGreaterThanOrEqual(3);

      // Budget template card list must parse and display recommendedMonthlyBudget
      const templateListSection = adminBranch.slice(adminBranch.indexOf('templates.map((tpl)'));
      expect(templateListSection).toMatch(/parseTemplateBudget|recommendedMonthlyBudget/);
    });
  });

  describe('Issue #46 (DEFECT-07 / UAT-13): Archiving Default First Wallet Reconciles txWalletId', () => {
    it('reconciles txWalletId against active wallets in fetchWallets and resets stale archived wallet in handleConfirmArchive', () => {
      const fetchWalletsBlock = dashboardSource.slice(
        dashboardSource.indexOf('const fetchWallets'),
        dashboardSource.indexOf('const fetchTransactions')
      );
      const archiveBlock = dashboardSource.slice(
        dashboardSource.indexOf('const handleConfirmArchive'),
        dashboardSource.indexOf('const openMoveModal')
      );

      // Must verify whether current txWalletId is still in the active wallets list (not only `!txWalletId`)
      expect(fetchWalletsBlock).toMatch(/resolveActiveWalletId|\.some\(/);
      // Archiving the selected wallet must clear/reconcile txWalletId before/after reloading wallets
      expect(archiveBlock).toMatch(/setTxWalletId\(/);
    });
  });
});
