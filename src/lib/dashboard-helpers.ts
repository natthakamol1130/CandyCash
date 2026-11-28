import type { Language } from '@/lib/i18n';

export interface ActiveWalletRef {
  id: string;
}

export interface MovePreviewResult {
  sourceAfter: number;
  targetAfter: number;
  isOverdraft: boolean;
}

export interface CancelPreviewResult {
  balanceAfter: number;
  isOverdraft: boolean;
}

/**
 * Reconciles the currently selected wallet ID against the active wallets list.
 * Fixes Issue #46 (UAT-13): prevents submitting a stale archived wallet ID.
 */
export function resolveActiveWalletId(
  activeWallets: ActiveWalletRef[],
  currentWalletId: string
): string {
  if (activeWallets.length === 0) {
    return '';
  }
  if (currentWalletId && activeWallets.some((w) => w.id === currentWalletId)) {
    return currentWalletId;
  }
  return activeWallets[0].id;
}

/**
 * Computes projected source and target wallet balances before moving a transaction.
 * Fixes Issue #43 (UAT-12): enables client-side negative-balance blocking (BR-04).
 */
export function computeMovePreview(
  sourceBalance: number,
  targetBalance: number,
  amount: number,
  type: 'INCOME' | 'EXPENSE'
): MovePreviewResult {
  const delta = type === 'EXPENSE' ? amount : -amount;
  const sourceAfter = Number((sourceBalance + delta).toFixed(2));
  const targetAfter = Number((targetBalance - delta).toFixed(2));
  return {
    sourceAfter,
    targetAfter,
    isOverdraft: sourceAfter < 0 || targetAfter < 0,
  };
}

/**
 * Computes projected wallet balance before cancelling a transaction to Trash.
 * Fixes Issue #43 (UAT-12): prevents cancelling income when balance would become negative (BR-05).
 */
export function computeCancelPreview(
  walletBalance: number,
  amount: number,
  type: 'INCOME' | 'EXPENSE'
): CancelPreviewResult {
  const balanceAfter = Number(
    (type === 'EXPENSE' ? walletBalance + amount : walletBalance - amount).toFixed(2)
  );
  return {
    balanceAfter,
    isOverdraft: balanceAfter < 0,
  };
}

/**
 * Extracts recommendedMonthlyBudget from a BudgetTemplate rulesJson string.
 * Fixes Issue #45 (UAT-14): allows Admin template cards to render configured target budgets.
 */
export function parseTemplateBudget(rulesJson: string | null | undefined): number | null {
  if (!rulesJson) return null;
  try {
    const parsed = JSON.parse(rulesJson);
    const val = Number(parsed?.recommendedMonthlyBudget);
    if (Number.isFinite(val) && val > 0) {
      return val;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Extracts localized text from bilingual strings formatted as "Thai Label (English Label)".
 * Fixes Issue #41 (DEFECT-02): prevents mixed Thai/English display on seeded wallets and notes.
 */
export function formatBilingualLabel(
  text: string | null | undefined,
  lang: Language
): string {
  if (!text) return '';
  const match = text.match(/^(.+?)\s*\(([^)]+)\)$/);
  if (!match) return text;
  const [, primary, secondary] = match;
  const hasThaiInPrimary = /[\u0E00-\u0E7F]/.test(primary);
  const hasThaiInSecondary = /[\u0E00-\u0E7F]/.test(secondary);
  if (hasThaiInPrimary && !hasThaiInSecondary) {
    return lang === 'en' ? secondary.trim() : primary.trim();
  }
  return text;
}
