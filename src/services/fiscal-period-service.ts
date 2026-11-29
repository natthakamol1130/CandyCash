import { prisma } from '../lib/prisma';
import { formatPeriodKey, validateFiscalYearMonth } from '../lib/fiscal-policy';

export class FiscalPeriodServiceError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'FiscalPeriodServiceError';
    this.code = code;
    this.status = status;
  }
}

export async function listUserFiscalPeriods(userId: string) {
  const periods = await prisma.fiscalPeriod.findMany({
    where: { userId },
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
  });

  return {
    periods: periods.map((p) => ({
      ...p,
      periodKey: formatPeriodKey(p.year, p.month),
    })),
    totalCount: periods.length,
  };
}

export async function closeFiscalPeriod(
  userId: string,
  year: unknown,
  month: unknown,
  confirmed?: boolean
) {
  if (confirmed !== true) {
    throw new FiscalPeriodServiceError(
      'Double-check confirmation is required to close a fiscal period',
      'CONFIRMATION_REQUIRED',
      400
    );
  }

  const numYear = Number(year);
  const numMonth = Number(month);
  if (
    typeof year === 'boolean' ||
    typeof month === 'boolean' ||
    !validateFiscalYearMonth(numYear, numMonth)
  ) {
    throw new FiscalPeriodServiceError(
      'Fiscal period requires valid integer year (2000-2100) and month (1-12)',
      'INVALID_FISCAL_PERIOD',
      400
    );
  }

  const existing = await prisma.fiscalPeriod.findUnique({
    where: {
      userId_year_month: { userId, year: numYear, month: numMonth },
    },
  });

  if (existing && existing.status !== 'OPEN') {
    throw new FiscalPeriodServiceError(
      `Fiscal period ${formatPeriodKey(numYear, numMonth)} is already closed`,
      'PERIOD_ALREADY_CLOSED',
      409
    );
  }

  const now = new Date();
  const closed = await prisma.fiscalPeriod.upsert({
    where: {
      userId_year_month: { userId, year: numYear, month: numMonth },
    },
    update: {
      status: 'CLOSED',
      closedAt: now,
      unlockReason: null,
      unlockRequestedAt: null,
    },
    create: {
      userId,
      year: numYear,
      month: numMonth,
      status: 'CLOSED',
      closedAt: now,
    },
  });

  return {
    ...closed,
    periodKey: formatPeriodKey(closed.year, closed.month),
  };
}

export async function requestFiscalPeriodUnlock(
  userId: string,
  periodId: string,
  reason: unknown
) {
  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';
  if (trimmedReason.length < 3) {
    throw new FiscalPeriodServiceError(
      'Please provide an unlock reason (at least 3 characters)',
      'UNLOCK_REASON_REQUIRED',
      400
    );
  }

  const period = await prisma.fiscalPeriod.findUnique({ where: { id: periodId } });
  if (!period) {
    throw new FiscalPeriodServiceError('Fiscal period not found', 'FISCAL_PERIOD_NOT_FOUND', 404);
  }
  if (period.userId !== userId) {
    throw new FiscalPeriodServiceError('Forbidden: You do not own this fiscal period', 'FORBIDDEN', 403);
  }
  if (period.status !== 'CLOSED') {
    throw new FiscalPeriodServiceError(
      'Only CLOSED fiscal periods can request an unlock',
      'PERIOD_NOT_CLOSED',
      409
    );
  }

  const updated = await prisma.fiscalPeriod.update({
    where: { id: periodId },
    data: {
      status: 'UNLOCK_REQUESTED',
      unlockReason: trimmedReason,
      unlockRequestedAt: new Date(),
    },
  });

  return {
    ...updated,
    periodKey: formatPeriodKey(updated.year, updated.month),
  };
}

/**
 * Privacy-safe Admin Unlock Queue (BR-03 + FR-12 / AC-33).
 * Explicitly selects ONLY period metadata and user identity (id, email, fullName).
 * NEVER queries or returns wallets, balances, budgets, transactions, envelopes, jars, or hashes.
 */
export async function listAdminUnlockRequests() {
  const rows = await prisma.fiscalPeriod.findMany({
    where: {
      OR: [
        { status: 'UNLOCK_REQUESTED' },
        { unlockedAt: { not: null } },
      ],
    },
    select: {
      id: true,
      year: true,
      month: true,
      status: true,
      closedAt: true,
      unlockReason: true,
      unlockRequestedAt: true,
      unlockedAt: true,
      unlockedByAdminId: true,
      user: {
        select: {
          id: true,
          email: true,
          fullName: true,
        },
      },
    },
    orderBy: [{ unlockRequestedAt: 'desc' }, { updatedAt: 'desc' }],
  });

  const requests = rows.map((r) => ({
    ...r,
    periodKey: formatPeriodKey(r.year, r.month),
  }));

  return {
    requests,
    pendingCount: requests.filter((r) => r.status === 'UNLOCK_REQUESTED').length,
  };
}

export async function adminUnlockFiscalPeriod(
  adminId: string,
  periodId: string,
  confirmed?: boolean
) {
  if (confirmed !== true) {
    throw new FiscalPeriodServiceError(
      'Double-check confirmation is required to unlock this fiscal period',
      'CONFIRMATION_REQUIRED',
      400
    );
  }

  const period = await prisma.fiscalPeriod.findUnique({ where: { id: periodId } });
  if (!period) {
    throw new FiscalPeriodServiceError('Fiscal period not found', 'FISCAL_PERIOD_NOT_FOUND', 404);
  }
  if (period.status !== 'UNLOCK_REQUESTED') {
    throw new FiscalPeriodServiceError(
      'Admin can only unlock fiscal periods with a pending unlock request',
      'UNLOCK_NOT_REQUESTED',
      409
    );
  }

  const unlocked = await prisma.fiscalPeriod.update({
    where: { id: periodId },
    data: {
      status: 'OPEN',
      unlockedAt: new Date(),
      unlockedByAdminId: adminId,
    },
    select: {
      id: true,
      year: true,
      month: true,
      status: true,
      closedAt: true,
      unlockReason: true,
      unlockRequestedAt: true,
      unlockedAt: true,
      unlockedByAdminId: true,
      user: {
        select: {
          id: true,
          email: true,
          fullName: true,
        },
      },
    },
  });

  return {
    ...unlocked,
    periodKey: formatPeriodKey(unlocked.year, unlocked.month),
  };
}
