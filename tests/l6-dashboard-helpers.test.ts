import { describe, it, expect } from 'vitest';
import {
  resolveActiveWalletId,
  computeMovePreview,
  computeCancelPreview,
  parseTemplateBudget,
  formatBilingualLabel,
} from '../src/lib/dashboard-helpers';

describe('Lab 6 Dashboard Helpers Unit Tests (Issues #41, #43, #45, #46)', () => {
  describe('resolveActiveWalletId (Issue #46 / UAT-13)', () => {
    it('falls back to the next active wallet when the previously selected first wallet was archived', () => {
      const remaining = [{ id: 'w-arch-2' }];
      expect(resolveActiveWalletId(remaining, 'w-arch-1')).toBe('w-arch-2');
    });

    it('keeps the selected wallet if it is still active', () => {
      const active = [{ id: 'w-1' }, { id: 'w-2' }];
      expect(resolveActiveWalletId(active, 'w-2')).toBe('w-2');
    });

    it('returns empty string when no active wallets remain', () => {
      expect(resolveActiveWalletId([], 'w-1')).toBe('');
    });
  });

  describe('computeMovePreview (Issue #43 / UAT-12)', () => {
    it('flags overdraft when moving an EXPENSE larger than the target wallet balance', () => {
      const preview = computeMovePreview(950, 50, 250, 'EXPENSE');
      expect(preview.sourceAfter).toBe(1200);
      expect(preview.targetAfter).toBe(-200);
      expect(preview.isOverdraft).toBe(true);
    });

    it('flags overdraft when moving an INCOME larger than the source wallet balance', () => {
      const preview = computeMovePreview(100, 500, 200, 'INCOME');
      expect(preview.sourceAfter).toBe(-100);
      expect(preview.targetAfter).toBe(700);
      expect(preview.isOverdraft).toBe(true);
    });

    it('allows valid moves where both resulting balances are non-negative', () => {
      const preview = computeMovePreview(850, 500, 250, 'EXPENSE');
      expect(preview.sourceAfter).toBe(1100);
      expect(preview.targetAfter).toBe(250);
      expect(preview.isOverdraft).toBe(false);
    });
  });

  describe('computeCancelPreview (Issue #43 / UAT-12)', () => {
    it('flags overdraft when cancelling an INCOME exceeding current wallet balance', () => {
      const preview = computeCancelPreview(50, 200, 'INCOME');
      expect(preview.balanceAfter).toBe(-150);
      expect(preview.isOverdraft).toBe(true);
    });

    it('allows cancelling an EXPENSE which refunds the wallet', () => {
      const preview = computeCancelPreview(850, 250, 'EXPENSE');
      expect(preview.balanceAfter).toBe(1100);
      expect(preview.isOverdraft).toBe(false);
    });
  });

  describe('parseTemplateBudget (Issue #45 / UAT-14)', () => {
    it('extracts recommendedMonthlyBudget from valid rulesJson', () => {
      const json = JSON.stringify({ needs: 50, wants: 30, savings: 20, recommendedMonthlyBudget: 15000 });
      expect(parseTemplateBudget(json)).toBe(15000);
    });

    it('returns null when recommendedMonthlyBudget is missing or JSON is invalid', () => {
      expect(parseTemplateBudget(JSON.stringify({ needs: 50 }))).toBeNull();
      expect(parseTemplateBudget('not-json')).toBeNull();
      expect(parseTemplateBudget(null)).toBeNull();
    });
  });

  describe('formatBilingualLabel (Issue #41 / DEFECT-02)', () => {
    it('returns English label in EN mode and Thai label in TH mode for bilingual seed text', () => {
      expect(formatBilingualLabel('กระเป๋าเงินสด (Daily Cash)', 'en')).toBe('Daily Cash');
      expect(formatBilingualLabel('กระเป๋าเงินสด (Daily Cash)', 'th')).toBe('กระเป๋าเงินสด');
      expect(formatBilingualLabel('มื้อกลางวันร้านโปรด (Lunch Treat)', 'en')).toBe('Lunch Treat');
      expect(formatBilingualLabel('มื้อกลางวันร้านโปรด (Lunch Treat)', 'th')).toBe('มื้อกลางวันร้านโปรด');
    });

    it('preserves user-created single-language labels unchanged', () => {
      expect(formatBilingualLabel('UAT-Run2-Test', 'en')).toBe('UAT-Run2-Test');
      expect(formatBilingualLabel('UAT-Run2-Test', 'th')).toBe('UAT-Run2-Test');
      expect(formatBilingualLabel('UAT Student 50/30/20 (Plan)', 'en')).toBe('UAT Student 50/30/20 (Plan)');
    });
  });
});
