import { describe, it, expect } from 'vitest';
import {
  extractFiscalYearMonth,
  validateFiscalYearMonth,
  formatPeriodKey,
} from '../src/lib/fiscal-policy';

describe('F-12 Unit Helpers: Asia/Bangkok Timezone Normalization & Period Validation', () => {
  it('normalizes UTC midnight boundary dates into consistent Asia/Bangkok (UTC+7) year & month', () => {
    // 2026-11-30 17:30 UTC == 2026-12-01 00:30 Asia/Bangkok -> must resolve to Dec 2026
    const afterBkkMidnight = new Date('2026-11-30T17:30:00.000Z');
    expect(extractFiscalYearMonth(afterBkkMidnight)).toEqual({ year: 2026, month: 12 });

    // 2026-11-30 16:59 UTC == 2026-11-30 23:59 Asia/Bangkok -> must resolve to Nov 2026
    const beforeBkkMidnight = new Date('2026-11-30T16:59:00.000Z');
    expect(extractFiscalYearMonth(beforeBkkMidnight)).toEqual({ year: 2026, month: 11 });
  });

  it('validates year and month ranges strictly', () => {
    expect(validateFiscalYearMonth(2026, 11)).toBe(true);
    expect(validateFiscalYearMonth(2026, 1)).toBe(true);
    expect(validateFiscalYearMonth(2026, 12)).toBe(true);
    expect(validateFiscalYearMonth(2026, 0)).toBe(false);
    expect(validateFiscalYearMonth(2026, 13)).toBe(false);
    expect(validateFiscalYearMonth(2026.5, 11)).toBe(false);
    expect(validateFiscalYearMonth(1999, 11)).toBe(false);
  });

  it('formats fiscal period keys cleanly as YYYY-MM', () => {
    expect(formatPeriodKey(2026, 3)).toBe('2026-03');
    expect(formatPeriodKey(2026, 11)).toBe('2026-11');
  });
});
