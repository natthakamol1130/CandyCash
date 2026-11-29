export class FiscalPolicyError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'FiscalPolicyError';
    this.code = code;
    this.status = status;
  }
}

export interface FiscalYearMonth {
  year: number;
  month: number; // 1..12
}

const BANGKOK_YEAR_MONTH_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
});

/**
 * Extracts deterministic (year, month) in Asia/Bangkok (UTC+7) timezone
 * so midnight boundary timestamps resolve identically across local, CI, and Cloud Run (PR #67 review note).
 */
export function extractFiscalYearMonth(dateInput: Date | string): FiscalYearMonth {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    throw new FiscalPolicyError('Invalid date for fiscal period check', 'INVALID_DATE', 400);
  }
  const parts = BANGKOK_YEAR_MONTH_FORMATTER.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  return { year, month };
}

export function validateFiscalYearMonth(year: unknown, month: unknown): boolean {
  return (
    typeof year === 'number' &&
    typeof month === 'number' &&
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    year >= 2000 &&
    year <= 2100 &&
    month >= 1 &&
    month <= 12
  );
}

export function formatPeriodKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

interface FiscalPeriodLookupClient {
  fiscalPeriod?: {
    findUnique?: (args: {
      where: { userId_year_month: { userId: string; year: number; month: number } };
      select?: { status: boolean };
    }) => Promise<{ status: string } | null>;
  };
}

/**
 * Shared BR-08 Cross-Feature Immutability Guard (F-12).
 * Rejects mutations dated within a CLOSED or UNLOCK_REQUESTED fiscal period with HTTP 422 PERIOD_CLOSED.
 */
export async function assertFiscalPeriodOpen(
  dbClient: FiscalPeriodLookupClient,
  userId: string,
  dateInput: Date | string,
  errorFactory?: (message: string, code: string, status: number) => Error
): Promise<void> {
  if (!dbClient?.fiscalPeriod?.findUnique) {
    return;
  }

  const { year, month } = extractFiscalYearMonth(dateInput);
  const period = await dbClient.fiscalPeriod.findUnique({
    where: {
      userId_year_month: { userId, year, month },
    },
    select: { status: true },
  });

  if (period && period.status !== 'OPEN') {
    const key = formatPeriodKey(year, month);
    const msg = `Fiscal period ${key} is closed (${period.status}). Request Admin unlock before modifying entries in this month (BR-08).`;
    if (errorFactory) {
      throw errorFactory(msg, 'PERIOD_CLOSED', 422);
    }
    throw new FiscalPolicyError(msg, 'PERIOD_CLOSED', 422);
  }
}
