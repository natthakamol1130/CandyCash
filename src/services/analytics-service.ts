import { prisma } from '@/lib/prisma';
import {
  parseMonthKey,
  parseSafeIsoDate,
  parseTransactionType,
} from '@/lib/input-validators';
import { extractBangkokDateParts, getDaysInMonth } from '@/lib/recurring-bill-helpers';
import {
  AnalyticsSummaryPayload,
  buildAnalyticsSummaryFromRows,
  buildTransactionsCsv,
  getBangkokMonthBounds,
  getPreviousMonthKey,
} from '@/lib/analytics-csv-helpers';

export class AnalyticsServiceError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'AnalyticsServiceError';
    this.code = code;
    this.status = status;
  }
}

export interface CsvExportFilterInput {
  startDate?: string | null;
  endDate?: string | null;
  walletId?: string | null;
  type?: string | null;
  includeCancelled?: boolean;
}

function parseBoundaryDate(raw: string, bound: 'start' | 'end'): Date | null {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    if (m < 1 || m > 12 || d < 1 || d > getDaysInMonth(y, m)) {
      return null;
    }
    const timeSuffix = bound === 'start' ? 'T00:00:00.000+07:00' : 'T23:59:59.999+07:00';
    return new Date(`${trimmed}${timeSuffix}`);
  }
  return parseSafeIsoDate(trimmed);
}

/**
 * Computes monthly analytics summary (income, expense, net, savings, transfers, daily series,
 * category shares, and MoM deltas) using a single composite-indexed PostgreSQL query (NFR-04).
 */
export async function getUserAnalyticsSummary(
  userId: string,
  monthParam?: string | null
): Promise<AnalyticsSummaryPayload> {
  let targetYear: number;
  let targetMonth: number;

  if (monthParam && monthParam.trim() !== '') {
    const parsed = parseMonthKey(monthParam);
    if (!parsed) {
      throw new AnalyticsServiceError(
        'Invalid month format (expected YYYY-MM)',
        'INVALID_MONTH_FORMAT',
        400
      );
    }
    targetYear = parsed.year;
    targetMonth = parsed.month;
  } else {
    const nowParts = extractBangkokDateParts(new Date());
    targetYear = nowParts.year;
    targetMonth = nowParts.month;
  }

  const prev = getPreviousMonthKey(targetYear, targetMonth);
  const { start: prevStart } = getBangkokMonthBounds(prev.year, prev.month);
  const { end: targetEnd } = getBangkokMonthBounds(targetYear, targetMonth);

  // Leverages composite index Transaction_createdById_isCancelled_transactionDate_idx (NFR-04)
  const rows = await prisma.transaction.findMany({
    where: {
      createdById: userId,
      isCancelled: false,
      transactionDate: {
        gte: prevStart,
        lte: targetEnd,
      },
    },
    select: {
      type: true,
      amount: true,
      transactionDate: true,
      isCancelled: true,
      categoryId: true,
      category: {
        select: {
          name: true,
          icon: true,
        },
      },
    },
  });

  return buildAnalyticsSummaryFromRows(
    targetYear,
    targetMonth,
    rows.map((r) => ({
      type: r.type,
      amount: Number(r.amount),
      transactionDate: r.transactionDate,
      isCancelled: r.isCancelled,
      categoryId: r.categoryId,
      categoryName: r.category?.name ?? null,
      categoryIcon: r.category?.icon ?? null,
    }))
  );
}

/**
 * Exports strictly the caller's own filtered transactions as a UTF-8 BOM RFC-4180 CSV
 * with OWASP CSV formula injection neutralization (BR-03, AC-29).
 */
export async function exportUserTransactionsCsv(
  userId: string,
  filters: CsvExportFilterInput
): Promise<{ csv: string; filename: string; rowCount: number }> {
  let parsedStart: Date | undefined;
  let parsedEnd: Date | undefined;

  if (filters.startDate && filters.startDate.trim() !== '') {
    const d = parseBoundaryDate(filters.startDate, 'start');
    if (!d) {
      throw new AnalyticsServiceError(
        'Invalid startDate format (expected YYYY-MM-DD or ISO-8601)',
        'INVALID_DATE_RANGE',
        400
      );
    }
    parsedStart = d;
  }

  if (filters.endDate && filters.endDate.trim() !== '') {
    const d = parseBoundaryDate(filters.endDate, 'end');
    if (!d) {
      throw new AnalyticsServiceError(
        'Invalid endDate format (expected YYYY-MM-DD or ISO-8601)',
        'INVALID_DATE_RANGE',
        400
      );
    }
    parsedEnd = d;
  }

  if (parsedStart && parsedEnd && parsedStart.getTime() > parsedEnd.getTime()) {
    throw new AnalyticsServiceError(
      'startDate must be earlier than or equal to endDate',
      'INVALID_DATE_RANGE',
      400
    );
  }

  let verifiedWalletId: string | undefined;
  if (filters.walletId && filters.walletId.trim() !== '') {
    const wallet = await prisma.wallet.findUnique({
      where: { id: filters.walletId.trim() },
      select: { id: true, ownerId: true },
    });
    if (!wallet) {
      throw new AnalyticsServiceError('Wallet not found', 'WALLET_NOT_FOUND', 404);
    }
    if (wallet.ownerId !== userId) {
      throw new AnalyticsServiceError(
        'Forbidden: Cannot export transactions from another user wallet (BR-03)',
        'FORBIDDEN',
        403
      );
    }
    verifiedWalletId = wallet.id;
  }

  let verifiedType: string | undefined;
  if (filters.type && filters.type.trim() !== '' && filters.type.trim() !== 'ALL') {
    const parsedType = parseTransactionType(filters.type.trim());
    if (!parsedType) {
      throw new AnalyticsServiceError(
        'Invalid transaction type filter',
        'INVALID_TRANSACTION_TYPE',
        400
      );
    }
    verifiedType = parsedType;
  }

  const whereClause: Record<string, unknown> = {
    createdById: userId,
  };

  if (!filters.includeCancelled) {
    whereClause.isCancelled = false;
  }
  if (verifiedWalletId) {
    whereClause.walletId = verifiedWalletId;
  }
  if (verifiedType) {
    whereClause.type = verifiedType;
  }
  if (parsedStart || parsedEnd) {
    const dateRange: Record<string, Date> = {};
    if (parsedStart) dateRange.gte = parsedStart;
    if (parsedEnd) dateRange.lte = parsedEnd;
    whereClause.transactionDate = dateRange;
  }

  // Strictly select safe display fields (zero pinHash exposure)
  const rows = await prisma.transaction.findMany({
    where: whereClause,
    orderBy: { transactionDate: 'desc' },
    select: {
      transactionDate: true,
      type: true,
      amount: true,
      note: true,
      isCancelled: true,
      wallet: { select: { name: true } },
      targetWallet: { select: { name: true } },
      category: { select: { name: true } },
    },
  });

  const csvRows = rows.map((row) => ({
    date: extractBangkokDateParts(row.transactionDate).dateKey,
    type: row.type,
    amount: Number(row.amount),
    walletName: row.wallet?.name ?? '',
    categoryName: row.category?.name ?? 'Uncategorized',
    targetWalletName: row.targetWallet?.name ?? '',
    note: row.note ?? '',
    status: row.isCancelled ? 'CANCELLED' : 'ACTIVE',
  }));

  const csv = buildTransactionsCsv(csvRows);
  const todayKey = extractBangkokDateParts(new Date()).dateKey;
  const filename = `candycash-transactions-${todayKey}.csv`;

  return { csv, filename, rowCount: csvRows.length };
}
