import { describe, it, expect } from 'vitest';
import {
  computeTransferPreview,
  isSingleLegProtectedType,
  formatTransferAmountSign,
} from '../src/lib/dashboard-helpers';

describe('F-08 Unit Helpers: Transfer Preview & Single-Leg Ledger Guards', () => {
  it('computes projected balances for valid inter-wallet transfer without overdraft', () => {
    const preview = computeTransferPreview(35000, 2500, 1500.5);
    expect(preview).toEqual({
      sourceAfter: 33499.5,
      targetAfter: 4000.5,
      isOverdraft: false,
    });
  });

  it('flags overdraft when transfer amount exceeds source wallet balance', () => {
    const preview = computeTransferPreview(500, 1000, 650);
    expect(preview.sourceAfter).toBe(-150);
    expect(preview.targetAfter).toBe(1650);
    expect(preview.isOverdraft).toBe(true);
  });

  it('identifies TRANSFER_OUT, TRANSFER_IN, and SAVINGS_ALLOCATION as protected from single-leg move/cancel/restore', () => {
    expect(isSingleLegProtectedType('TRANSFER_OUT')).toBe(true);
    expect(isSingleLegProtectedType('TRANSFER_IN')).toBe(true);
    expect(isSingleLegProtectedType('SAVINGS_ALLOCATION')).toBe(true);
    expect(isSingleLegProtectedType('INCOME')).toBe(false);
    expect(isSingleLegProtectedType('EXPENSE')).toBe(false);
  });

  it('formats transaction sign consistently across all 5 ledger types', () => {
    expect(formatTransferAmountSign('INCOME')).toBe('+');
    expect(formatTransferAmountSign('TRANSFER_IN')).toBe('+');
    expect(formatTransferAmountSign('EXPENSE')).toBe('-');
    expect(formatTransferAmountSign('TRANSFER_OUT')).toBe('-');
    expect(formatTransferAmountSign('SAVINGS_ALLOCATION')).toBe('-');
  });
});
