/**
 * Pure deterministic helpers for F-11 Financial Analytics Dashboard & UTF-8 BOM CSV Export.
 * Enforces BR-07 (excludes TRANSFER_OUT, TRANSFER_IN, SAVINGS_ALLOCATION, and cancelled rows
 * from expenses) and RFC-4180 + OWASP CSV Formula Injection neutralization (=, +, -, @, tab, CR).
 */

import { roundCurrency } from './input-validators';
import { extractBangkokDateParts, getDaysInMonth } from './recurring-bill-helpers';

export interface MonthKeyInfo {
  year: number;
  month: number; // 1..12
  key: string; // YYYY-MM
}

export interface MonthOverMonthDelta {
  current: number;
  previous: number;
  deltaAmount: number;
  deltaPercent: number | null;
}

export interface DailyCashflowPoint {
  date: string; // YYYY-MM-DD
  day: number;
  income: number;
  expense: number;
  net: number;
}

export interface CategoryShareItem {
  categoryId: string | null;
  categoryName: string;
  categoryIcon: string;
  amount: number;
  sharePercent: number;
  transactionCount: number;
}

export interface AnalyticsRowInput {
  type: string;
  amount: number;
  transactionDate: Date | string;
  isCancelled: boolean;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
}

export interface AnalyticsSummaryPayload {
  month: string;
  previousMonth: string;
  totalIncome: number;
  totalExpense: number;
  netCashflow: number;
  totalSavingsAllocated: number;
  totalTransferred: number;
  transactionCount: number;
  incomeChangePercent: number | null;
  expenseChangePercent: number | null;
  previousTotals: {
    totalIncome: number;
    totalExpense: number;
    netCashflow: number;
    totalSavingsAllocated: number;
    totalTransferred: number;
  };
  previousMonthComparison: {
    income: MonthOverMonthDelta;
    expense: MonthOverMonthDelta;
    netCashflow: MonthOverMonthDelta;
    savingsAllocated: MonthOverMonthDelta;
  };
  dailySeries: DailyCashflowPoint[];
  categoryBreakdown: CategoryShareItem[];
}

export interface CsvExportRowInput {
  date: string;
  type: string;
  amount: number;
  walletName: string;
  categoryName: string;
  targetWalletName: string;
  note: string;
  status: string;
}

export const CSV_EXPORT_HEADERS = [
  'Date',
  'Type',
  'Amount',
  'Wallet',
  'Category',
  'TargetWallet',
  'Note',
  'Status',
] as const;

/**
 * Returns the previous calendar month key (handles January -> previous December rollover).
 */
export function getPreviousMonthKey(year: number, month: number): MonthKeyInfo {
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  return {
    year: prevYear,
    month: prevMonth,
    key: `${prevYear}-${String(prevMonth).padStart(2, '0')}`,
  };
}

/**
 * Returns explicit Asia/Bangkok (+07:00) start and end Date boundaries for a YYYY-MM month.
 */
export function getBangkokMonthBounds(year: number, month: number): { start: Date; end: Date } {
  const mm = String(month).padStart(2, '0');
  const lastDay = String(getDaysInMonth(year, month)).padStart(2, '0');
  return {
    start: new Date(`${year}-${mm}-01T00:00:00.000+07:00`),
    end: new Date(`${year}-${mm}-${lastDay}T23:59:59.999+07:00`),
  };
}

/**
 * Computes Month-over-Month absolute & percentage delta; returns deltaPercent = null when previous === 0.
 */
export function computeMonthOverMonthDelta(
  currentRaw: number,
  previousRaw: number
): MonthOverMonthDelta {
  const current = roundCurrency(currentRaw);
  const previous = roundCurrency(previousRaw);
  const deltaAmount = roundCurrency(current - previous);
  const deltaPercent =
    previous === 0
      ? null
      : Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));

  return {
    current,
    previous,
    deltaAmount,
    deltaPercent,
  };
}

/**
 * Sanitizes a single CSV cell per OWASP CSV Injection Defense + RFC-4180 quoting:
 * - Prefixes dangerous leading formula characters (=, +, -, @, tab, CR) with single quote `'`
 * - Quotes cells containing formula prefixes, commas, double quotes, CR, or LF
 */
export function sanitizeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) {
    return '';
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? String(raw) : '';
  }

  let str = String(raw);
  const isFormulaRisk = /^[ \t\r\n]*[=+\-@]|^[\t\r]/.test(str);
  if (isFormulaRisk) {
    str = `'${str}`;
  }

  const needsQuoting = isFormulaRisk || /[",\r\n]/.test(str);
  if (needsQuoting) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Formats a row of CSV values with RFC-4180 quoting and formula sanitization.
 */
export function formatCsvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map((cell) => sanitizeCsvCell(cell)).join(',');
}

/**
 * Builds a complete UTF-8 BOM (\uFEFF) RFC-4180 CSV document for Excel Thai compatibility.
 */
export function buildTransactionsCsv(rows: CsvExportRowInput[]): string {
  const lines: string[] = [formatCsvRow([...CSV_EXPORT_HEADERS])];

  for (const row of rows) {
    lines.push(
      formatCsvRow([
        row.date,
        row.type,
        Number(row.amount).toFixed(2),
        row.walletName,
        row.categoryName,
        row.targetWalletName,
        row.note,
        row.status,
      ])
    );
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Aggregates monthly cashflow, daily series, category breakdown, and MoM deltas from raw rows.
 * Strictly enforces BR-07: TRANSFER_OUT, TRANSFER_IN, SAVINGS_ALLOCATION, and cancelled rows
 * NEVER inflate totalExpense or category expense breakdown.
 */
export function buildAnalyticsSummaryFromRows(
  year: number,
  month: number,
  rows: AnalyticsRowInput[]
): AnalyticsSummaryPayload {
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const prev = getPreviousMonthKey(year, month);
  const daysInMonth = getDaysInMonth(year, month);

  const dailySeries: DailyCashflowPoint[] = Array.from({ length: daysInMonth }, (_, idx) => {
    const day = idx + 1;
    return {
      date: `${monthKey}-${String(day).padStart(2, '0')}`,
      day,
      income: 0,
      expense: 0,
      net: 0,
    };
  });

  let totalIncome = 0;
  let totalExpense = 0;
  let totalSavingsAllocated = 0;
  let totalTransferred = 0;
  let transactionCount = 0;

  let prevIncome = 0;
  let prevExpense = 0;
  let prevSavingsAllocated = 0;
  let prevTransferred = 0;

  const categoryMap = new Map<
    string,
    { categoryId: string | null; categoryName: string; categoryIcon: string; amount: number; count: number }
  >();

  for (const row of rows) {
    if (row.isCancelled) continue;

    const parts = extractBangkokDateParts(row.transactionDate);
    const amount = Number(row.amount) || 0;

    if (parts.periodKey === monthKey) {
      transactionCount += 1;

      if (row.type === 'INCOME') {
        totalIncome += amount;
        const slot = dailySeries[parts.day - 1];
        if (slot) slot.income = roundCurrency(slot.income + amount);
      } else if (row.type === 'EXPENSE') {
        totalExpense += amount;
        const slot = dailySeries[parts.day - 1];
        if (slot) slot.expense = roundCurrency(slot.expense + amount);

        const catKey = row.categoryId || '__uncategorized__';
        const existing = categoryMap.get(catKey);
        if (existing) {
          existing.amount = roundCurrency(existing.amount + amount);
          existing.count += 1;
        } else {
          categoryMap.set(catKey, {
            categoryId: row.categoryId,
            categoryName: row.categoryName || 'Uncategorized',
            categoryIcon: row.categoryIcon || 'tag',
            amount: roundCurrency(amount),
            count: 1,
          });
        }
      } else if (row.type === 'SAVINGS_ALLOCATION') {
        totalSavingsAllocated += amount;
      } else if (row.type === 'TRANSFER_OUT') {
        totalTransferred += amount;
      }
    } else if (parts.periodKey === prev.key) {
      if (row.type === 'INCOME') {
        prevIncome += amount;
      } else if (row.type === 'EXPENSE') {
        prevExpense += amount;
      } else if (row.type === 'SAVINGS_ALLOCATION') {
        prevSavingsAllocated += amount;
      } else if (row.type === 'TRANSFER_OUT') {
        prevTransferred += amount;
      }
    }
  }

  for (const point of dailySeries) {
    point.net = roundCurrency(point.income - point.expense);
  }

  const roundedIncome = roundCurrency(totalIncome);
  const roundedExpense = roundCurrency(totalExpense);
  const roundedNet = roundCurrency(roundedIncome - roundedExpense);
  const roundedSavings = roundCurrency(totalSavingsAllocated);
  const roundedTransferred = roundCurrency(totalTransferred);

  const roundedPrevIncome = roundCurrency(prevIncome);
  const roundedPrevExpense = roundCurrency(prevExpense);
  const roundedPrevNet = roundCurrency(roundedPrevIncome - roundedPrevExpense);
  const roundedPrevSavings = roundCurrency(prevSavingsAllocated);
  const roundedPrevTransferred = roundCurrency(prevTransferred);

  const incomeDelta = computeMonthOverMonthDelta(roundedIncome, roundedPrevIncome);
  const expenseDelta = computeMonthOverMonthDelta(roundedExpense, roundedPrevExpense);
  const netDelta = computeMonthOverMonthDelta(roundedNet, roundedPrevNet);
  const savingsDelta = computeMonthOverMonthDelta(roundedSavings, roundedPrevSavings);

  const categoryBreakdown: CategoryShareItem[] = Array.from(categoryMap.values())
    .sort((a, b) => b.amount - a.amount)
    .map((entry) => ({
      categoryId: entry.categoryId,
      categoryName: entry.categoryName,
      categoryIcon: entry.categoryIcon,
      amount: entry.amount,
      sharePercent:
        roundedExpense > 0 ? Number(((entry.amount / roundedExpense) * 100).toFixed(1)) : 0,
      transactionCount: entry.count,
    }));

  return {
    month: monthKey,
    previousMonth: prev.key,
    totalIncome: roundedIncome,
    totalExpense: roundedExpense,
    netCashflow: roundedNet,
    totalSavingsAllocated: roundedSavings,
    totalTransferred: roundedTransferred,
    transactionCount,
    incomeChangePercent: incomeDelta.deltaPercent,
    expenseChangePercent: expenseDelta.deltaPercent,
    previousTotals: {
      totalIncome: roundedPrevIncome,
      totalExpense: roundedPrevExpense,
      netCashflow: roundedPrevNet,
      totalSavingsAllocated: roundedPrevSavings,
      totalTransferred: roundedPrevTransferred,
    },
    previousMonthComparison: {
      income: incomeDelta,
      expense: expenseDelta,
      netCashflow: netDelta,
      savingsAllocated: savingsDelta,
    },
    dailySeries,
    categoryBreakdown,
  };
}
