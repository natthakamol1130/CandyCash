import { describe, it, expect } from 'vitest';
import {
  getPreviousMonthKey,
  computeMonthOverMonthDelta,
  sanitizeCsvCell,
  formatCsvRow,
  buildTransactionsCsv,
  buildAnalyticsSummaryFromRows,
} from '../src/lib/analytics-csv-helpers';

describe('F-11 Pure Unit Helpers: MoM Analytics (BR-07) & UTF-8 BOM CSV Injection Safety', () => {
  it('computes previous month key accurately including January -> prior December rollover', () => {
    expect(getPreviousMonthKey(2026, 12)).toEqual({ year: 2026, month: 11, key: '2026-11' });
    expect(getPreviousMonthKey(2026, 1)).toEqual({ year: 2025, month: 12, key: '2025-12' });
  });

  it('computes Month-over-Month deltas and returns null deltaPercent when previous month is 0', () => {
    expect(computeMonthOverMonthDelta(1250, 1000)).toEqual({
      current: 1250,
      previous: 1000,
      deltaAmount: 250,
      deltaPercent: 25,
    });

    expect(computeMonthOverMonthDelta(750, 1000)).toEqual({
      current: 750,
      previous: 1000,
      deltaAmount: -250,
      deltaPercent: -25,
    });

    expect(computeMonthOverMonthDelta(500, 0)).toEqual({
      current: 500,
      previous: 0,
      deltaAmount: 500,
      deltaPercent: null,
    });

    expect(computeMonthOverMonthDelta(0, 0)).toEqual({
      current: 0,
      previous: 0,
      deltaAmount: 0,
      deltaPercent: null,
    });
  });

  it('neutralizes CSV formula injection (=, +, -, @, tab, CR) and applies RFC-4180 quoting', () => {
    expect(sanitizeCsvCell('=CMD|\' /C calc\'!A0')).toBe('"\'=CMD|\' /C calc\'!A0"');
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(sanitizeCsvCell('-2+3')).toBe('"\'-2+3"');
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe('"\'@SUM(A1:A2)"');
    expect(sanitizeCsvCell('  =HYPERLINK("http://evil")')).toBe('"\'  =HYPERLINK(""http://evil"")"');
    expect(sanitizeCsvCell('ข้าวผัด, "พิเศษ"')).toBe('"ข้าวผัด, ""พิเศษ"""');
    expect(sanitizeCsvCell('Lunch Treat')).toBe('Lunch Treat');
    expect(sanitizeCsvCell(1250.5)).toBe('1250.5');
    expect(sanitizeCsvCell(null)).toBe('');
  });

  it('builds UTF-8 BOM CSV with header row, Thai text, and sanitized formula values', () => {
    const csv = buildTransactionsCsv([
      {
        date: '2026-12-12',
        type: 'EXPENSE',
        amount: 120.5,
        walletName: 'กระเป๋าเงินสด',
        categoryName: 'อาหาร (Food)',
        targetWalletName: '',
        note: '=1+1 ชาไข่มุก, "หวานน้อย"',
        status: 'ACTIVE',
      },
    ]);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('Date,Type,Amount,Wallet,Category,TargetWallet,Note,Status');
    expect(lines[1]).toContain('กระเป๋าเงินสด');
    expect(lines[1]).toContain('120.50');
    expect(lines[1]).toContain('"\'=1+1 ชาไข่มุก, ""หวานน้อย"""');
    expect(formatCsvRow(['a', 'b,c'])).toBe('a,"b,c"');
  });

  it('aggregates monthly cashflow, daily series, categories, and MoM while strictly enforcing BR-07', () => {
    const summary = buildAnalyticsSummaryFromRows(2026, 12, [
      // Prior month (2026-11)
      {
        type: 'INCOME',
        amount: 10000,
        transactionDate: new Date('2026-11-05T12:00:00+07:00'),
        isCancelled: false,
        categoryId: 'cat-sal',
        categoryName: 'Salary',
        categoryIcon: 'briefcase',
      },
      {
        type: 'EXPENSE',
        amount: 2000,
        transactionDate: new Date('2026-11-10T12:00:00+07:00'),
        isCancelled: false,
        categoryId: 'cat-food',
        categoryName: 'Food',
        categoryIcon: 'utensils',
      },
      // Target month (2026-12)
      {
        type: 'INCOME',
        amount: 12000,
        transactionDate: new Date('2026-12-01T12:00:00+07:00'),
        isCancelled: false,
        categoryId: 'cat-sal',
        categoryName: 'Salary',
        categoryIcon: 'briefcase',
      },
      {
        type: 'EXPENSE',
        amount: 1500,
        transactionDate: new Date('2026-12-02T12:00:00+07:00'),
        isCancelled: false,
        categoryId: 'cat-food',
        categoryName: 'Food',
        categoryIcon: 'utensils',
      },
      {
        type: 'EXPENSE',
        amount: 1000,
        transactionDate: new Date('2026-12-02T18:00:00+07:00'),
        isCancelled: false,
        categoryId: 'cat-travel',
        categoryName: 'Transport',
        categoryIcon: 'car',
      },
      // BR-07 non-expense movements: MUST NOT count toward totalExpense or categoryBreakdown
      {
        type: 'TRANSFER_OUT',
        amount: 3000,
        transactionDate: new Date('2026-12-03T12:00:00+07:00'),
        isCancelled: false,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
      },
      {
        type: 'TRANSFER_IN',
        amount: 3000,
        transactionDate: new Date('2026-12-03T12:00:00+07:00'),
        isCancelled: false,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
      },
      {
        type: 'SAVINGS_ALLOCATION',
        amount: 2000,
        transactionDate: new Date('2026-12-04T12:00:00+07:00'),
        isCancelled: false,
        categoryId: null,
        categoryName: null,
        categoryIcon: null,
      },
      // Cancelled row: MUST be completely ignored
      {
        type: 'EXPENSE',
        amount: 9999,
        transactionDate: new Date('2026-12-05T12:00:00+07:00'),
        isCancelled: true,
        categoryId: 'cat-food',
        categoryName: 'Food',
        categoryIcon: 'utensils',
      },
    ]);

    expect(summary.month).toBe('2026-12');
    expect(summary.previousMonth).toBe('2026-11');
    expect(summary.totalIncome).toBe(12000);
    expect(summary.totalExpense).toBe(2500);
    expect(summary.netCashflow).toBe(9500);
    expect(summary.totalSavingsAllocated).toBe(2000);
    expect(summary.totalTransferred).toBe(3000);
    expect(summary.expenseChangePercent).toBe(25);
    expect(summary.incomeChangePercent).toBe(20);
    expect(summary.previousMonthComparison.expense.deltaAmount).toBe(500);
    expect(summary.dailySeries).toHaveLength(31);
    expect(summary.dailySeries[1]).toEqual({
      date: '2026-12-02',
      day: 2,
      income: 0,
      expense: 2500,
      net: -2500,
    });
    expect(summary.categoryBreakdown).toHaveLength(2);
    expect(summary.categoryBreakdown[0]).toMatchObject({
      categoryName: 'Food',
      amount: 1500,
      sharePercent: 60,
    });
    expect(summary.categoryBreakdown[1]).toMatchObject({
      categoryName: 'Transport',
      amount: 1000,
      sharePercent: 40,
    });
  });
});
