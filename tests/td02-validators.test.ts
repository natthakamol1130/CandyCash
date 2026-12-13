import { describe, it, expect } from 'vitest';
import {
  hasValidTwoDecimalPrecision,
  roundCurrency,
  validatePositiveAmount,
  validateNonNegativeAmount,
  parseMonthKey,
  parseSafeIsoDate,
  sanitizeTrimmedText,
  isConfirmedFlag,
  parseTransactionType,
  extractCategoryMatchKeys,
  isDuplicateCategoryName,
} from '../src/lib/input-validators';

describe('TD-02: Shared Input Validation Helpers across Sprint 1-3 Routes', () => {
  it('validates two-decimal monetary precision and rounds deterministically (BR-01)', () => {
    expect(hasValidTwoDecimalPrecision(100)).toBe(true);
    expect(hasValidTwoDecimalPrecision(100.5)).toBe(true);
    expect(hasValidTwoDecimalPrecision(100.25)).toBe(true);
    expect(hasValidTwoDecimalPrecision(100.256)).toBe(false);
    expect(hasValidTwoDecimalPrecision(NaN)).toBe(false);
    expect(hasValidTwoDecimalPrecision(Infinity)).toBe(false);

    expect(roundCurrency(19.999)).toBe(20);
    expect(roundCurrency(10.1 + 0.2)).toBe(10.3);
  });

  it('enforces positive and non-negative monetary amount boundaries', () => {
    expect(validatePositiveAmount(250.5)).toEqual({ valid: true, value: 250.5 });
    expect(validatePositiveAmount('99.99')).toEqual({ valid: true, value: 99.99 });
    expect(validatePositiveAmount(0).valid).toBe(false);
    expect(validatePositiveAmount(-50).valid).toBe(false);
    expect(validatePositiveAmount(12.345).valid).toBe(false);
    expect(validatePositiveAmount('abc').valid).toBe(false);

    expect(validateNonNegativeAmount(0)).toEqual({ valid: true, value: 0 });
    expect(validateNonNegativeAmount(500.25)).toEqual({ valid: true, value: 500.25 });
    expect(validateNonNegativeAmount(-0.01).valid).toBe(false);
  });

  it('parses YYYY-MM month keys, ISO dates, trimmed strings, confirmation flags, and 5-type ledger enum', () => {
    expect(parseMonthKey('2026-12')).toEqual({ year: 2026, month: 12, key: '2026-12' });
    expect(parseMonthKey('2026-01')).toEqual({ year: 2026, month: 1, key: '2026-01' });
    expect(parseMonthKey('2026-13')).toBeNull();
    expect(parseMonthKey('2026-00')).toBeNull();
    expect(parseMonthKey('invalid')).toBeNull();

    const parsedDate = parseSafeIsoDate('2026-12-12T10:00:00.000Z');
    expect(parsedDate).toBeInstanceOf(Date);
    expect(parseSafeIsoDate('not-a-date')).toBeNull();

    expect(sanitizeTrimmedText('  Coffee  ', 50)).toBe('Coffee');
    expect(sanitizeTrimmedText('   ', 50)).toBe('');
    expect(sanitizeTrimmedText('abcdefghij', 5)).toBe('abcde');

    expect(isConfirmedFlag(true)).toBe(true);
    expect(isConfirmedFlag('true')).toBe(false);
    expect(isConfirmedFlag(false)).toBe(false);

    expect(parseTransactionType('EXPENSE')).toBe('EXPENSE');
    expect(parseTransactionType('SAVINGS_ALLOCATION')).toBe('SAVINGS_ALLOCATION');
    expect(parseTransactionType('TRANSFER_OUT')).toBe('TRANSFER_OUT');
    expect(parseTransactionType('UNKNOWN')).toBeUndefined();
    expect(parseTransactionType(null)).toBeUndefined();
  });

  it('detects duplicate bilingual and whitespace-variant category names (UAT-09)', () => {
    const keys = extractCategoryMatchKeys('อาหาร & เครื่องดื่ม (Food)');
    expect(keys.has('อาหาร & เครื่องดื่ม (food)')).toBe(true);
    expect(keys.has('อาหาร & เครื่องดื่ม')).toBe(true);
    expect(keys.has('food')).toBe(true);

    expect(isDuplicateCategoryName('อาหาร & เครื่องดื่ม (Food)', 'อาหาร & เครื่องดื่ม')).toBe(true);
    expect(isDuplicateCategoryName('อาหาร & เครื่องดื่ม (Food)', '  FOOD  ')).toBe(true);
    expect(isDuplicateCategoryName('อาหาร & เครื่องดื่ม (Food)', 'อาหาร  &  เครื่องดื่ม')).toBe(true);
    expect(isDuplicateCategoryName('อาหาร & เครื่องดื่ม (Food)', 'ค่าสัตว์เลี้ยง (Pets)')).toBe(false);
  });
});
