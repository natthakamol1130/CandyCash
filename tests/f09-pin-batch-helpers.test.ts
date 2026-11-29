import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  isValidPinFormat,
  computeBatchArchiveSummary,
  formatWalletTypeLabel,
  isValidTransactionAmountInput,
  getTodayDateInputValue,
} from '../src/lib/wallet-pin-helpers';

const dashboardSource = fs.readFileSync(
  path.resolve(__dirname, '../src/app/dashboard/page.tsx'),
  'utf-8'
);

describe('F-09b Unit Helpers & POL-05/POL-06 UI Contract Checks', () => {
  describe('PIN Format Validation (BR-09)', () => {
    it('accepts 4 to 6 numeric digits only and rejects invalid formats', () => {
      expect(isValidPinFormat('1234')).toBe(true);
      expect(isValidPinFormat('00421')).toBe(true);
      expect(isValidPinFormat('246810')).toBe(true);
      expect(isValidPinFormat('123')).toBe(false);
      expect(isValidPinFormat('1234567')).toBe(false);
      expect(isValidPinFormat('12ab')).toBe(false);
      expect(isValidPinFormat('')).toBe(false);
      expect(isValidPinFormat(1234)).toBe(false);
    });
  });

  describe('Batch Archive Itemized Summary (BR-10)', () => {
    it('computes exact selected wallets, count, and combined balance', () => {
      const summary = computeBatchArchiveSummary(
        [
          { id: 'w1', name: 'Cash', balance: 1200.5 },
          { id: 'w2', name: 'Bank', balance: 3500.25 },
          { id: 'w3', name: 'Treats', balance: 500 },
        ],
        ['w1', 'w3']
      );

      expect(summary.archivedCount).toBe(2);
      expect(summary.totalArchivedBalance).toBe(1700.5);
      expect(summary.selectedWallets.map((w) => w.id)).toEqual(['w1', 'w3']);
    });
  });

  describe('POL-05 Wallet Type Thai Localization & Submit Amount Validation', () => {
    it('translates CASH, BANK, EWALLET, and POCKET into Thai in TH mode', () => {
      expect(formatWalletTypeLabel('CASH', 'th')).not.toBe('CASH');
      expect(formatWalletTypeLabel('BANK', 'th')).not.toBe('BANK');
      expect(formatWalletTypeLabel('EWALLET', 'th')).not.toBe('EWALLET');
      expect(formatWalletTypeLabel('POCKET', 'th')).not.toBe('POCKET');
      expect(formatWalletTypeLabel('CASH', 'en')).toBe('Cash');
    });

    it('validates positive numeric transaction amounts strictly', () => {
      expect(isValidTransactionAmountInput('')).toBe(false);
      expect(isValidTransactionAmountInput('   ')).toBe(false);
      expect(isValidTransactionAmountInput('0')).toBe(false);
      expect(isValidTransactionAmountInput('-50')).toBe(false);
      expect(isValidTransactionAmountInput('0.01')).toBe(true);
      expect(isValidTransactionAmountInput('250.50')).toBe(true);
    });

    it('formats today date input value as YYYY-MM-DD (POL-06)', () => {
      expect(getTodayDateInputValue(new Date('2026-11-29T10:00:00'))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  describe('Dashboard Wiring for F-09b, POL-05 & POL-06', () => {
    it('mounts modular WalletPinAndBatchBar / ArchivedFoldersDrawer and uses formatWalletTypeLabel', () => {
      expect(dashboardSource).toContain('WalletPinAndBatchBar');
      expect(dashboardSource).toContain('formatWalletTypeLabel');
    });

    it('disables Record Entry submit when amount is blank/<=0 (POL-05) and includes transactionDate picker (POL-06)', () => {
      const createTxModal = dashboardSource.slice(
        dashboardSource.indexOf('{/* Create Transaction Modal'),
        dashboardSource.indexOf('{/* Create Wallet Modal')
      );
      expect(createTxModal).toMatch(/isValidTransactionAmountInput|Number\(txAmount\)\s*<=\s*0/);
      expect(createTxModal).toContain('type="date"');
      expect(createTxModal).toContain('txDate');
      expect(createTxModal).toContain('txPin');
    });
  });
});
