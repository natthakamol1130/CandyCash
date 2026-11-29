import type { Language } from '@/lib/i18n';

export interface BatchArchiveWalletRef {
  id: string;
  name: string;
  balance: number;
}

export interface BatchArchiveSummary {
  selectedWallets: BatchArchiveWalletRef[];
  archivedCount: number;
  totalArchivedBalance: number;
}

/**
 * Validates that a folder spending PIN is strictly 4 to 6 numeric digits (BR-09).
 */
export function isValidPinFormat(pin: unknown): pin is string {
  return typeof pin === 'string' && /^\d{4,6}$/.test(pin);
}

/**
 * Computes an itemized summary (selected wallets, count, and combined balance)
 * for the Multi-Select Batch Archive Double-Check Modal (BR-10).
 */
export function computeBatchArchiveSummary(
  wallets: BatchArchiveWalletRef[],
  selectedIds: string[]
): BatchArchiveSummary {
  const idSet = new Set(selectedIds);
  const selectedWallets = wallets.filter((w) => idSet.has(w.id));
  const totalArchivedBalance = Number(
    selectedWallets.reduce((sum, w) => sum + Number(w.balance), 0).toFixed(2)
  );

  return {
    selectedWallets,
    archivedCount: selectedWallets.length,
    totalArchivedBalance,
  };
}

/**
 * Translates wallet type codes into localized EN/TH labels (POL-05).
 */
export function formatWalletTypeLabel(walletType: string, lang: Language): string {
  const upper = (walletType || '').toUpperCase();
  if (lang === 'th') {
    switch (upper) {
      case 'CASH':
        return 'เงินสด';
      case 'BANK':
        return 'บัญชีธนาคาร';
      case 'EWALLET':
        return 'อีวอลเล็ต';
      case 'POCKET':
        return 'กระเป๋าเก็บเงิน';
      default:
        return walletType;
    }
  }
  switch (upper) {
    case 'CASH':
      return 'Cash';
    case 'BANK':
      return 'Bank';
    case 'EWALLET':
      return 'E-Wallet';
    case 'POCKET':
      return 'Pocket';
    default:
      return walletType;
  }
}

/**
 * Validates Record Entry amount input so submit is disabled when blank or <= 0 (POL-05).
 */
export function isValidTransactionAmountInput(raw: string): boolean {
  if (!raw || !raw.trim()) return false;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0;
}

/**
 * Formats a Date as YYYY-MM-DD for HTML <input type="date"> controls (POL-06).
 */
export function getTodayDateInputValue(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
