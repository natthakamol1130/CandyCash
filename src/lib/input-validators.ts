/**
 * Shared Input Validation Helpers (TD-02 Consolidation across Sprint 1-3 API Routes).
 * Enforces BR-01 two-decimal monetary precision, safe date/month parsing, confirmation flags,
 * and canonical 5-type transaction enum parsing without external runtime dependencies.
 */

export const ALLOWED_TRANSACTION_TYPES = [
  'INCOME',
  'EXPENSE',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'SAVINGS_ALLOCATION',
] as const;

export type CanonicalTransactionType = (typeof ALLOWED_TRANSACTION_TYPES)[number];

export interface AmountValidationResult {
  valid: boolean;
  value?: number;
  error?: string;
}

export interface ParsedMonthKey {
  year: number;
  month: number; // 1..12
  key: string; // YYYY-MM
}

/**
 * Checks whether a numeric value is finite and has at most 2 decimal places (BR-01).
 */
export function hasValidTwoDecimalPrecision(value: number): boolean {
  if (!Number.isFinite(value)) return false;
  const scaled = value * 100;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}

/**
 * Deterministic 2-decimal rounding at service boundaries to guard IEEE-754 float drift.
 */
export function roundCurrency(value: number): number {
  return Number(value.toFixed(2));
}

/**
 * Validates strictly positive monetary amounts (> 0, <= 2 decimal places).
 */
export function validatePositiveAmount(raw: unknown): AmountValidationResult {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(num) || num <= 0) {
    return { valid: false, error: 'Amount must be a positive number greater than 0' };
  }
  if (!hasValidTwoDecimalPrecision(num)) {
    return { valid: false, error: 'Amount must have at most 2 decimal places (BR-01)' };
  }
  return { valid: true, value: roundCurrency(num) };
}

/**
 * Validates non-negative monetary amounts (>= 0, <= 2 decimal places), e.g., initial wallet balance.
 */
export function validateNonNegativeAmount(raw: unknown): AmountValidationResult {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, error: 'Amount must be a non-negative number (>= 0)' };
  }
  if (!hasValidTwoDecimalPrecision(num)) {
    return { valid: false, error: 'Amount must have at most 2 decimal places (BR-01)' };
  }
  return { valid: true, value: roundCurrency(num) };
}

/**
 * Parses a strict YYYY-MM month key (years 2000..2100, months 01..12).
 */
export function parseMonthKey(raw: unknown): ParsedMonthKey | null {
  if (typeof raw !== 'string') return null;
  const match = /^(\d{4})-(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return { year, month, key: `${year}-${String(month).padStart(2, '0')}` };
}

/**
 * Safely parses an ISO date string or Date instance; returns null on invalid input.
 */
export function parseSafeIsoDate(raw: unknown): Date | null {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Trims a string and enforces a safe maximum character length.
 */
export function sanitizeTrimmedText(raw: unknown, maxLength = 255): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLength);
}

/**
 * Strict boolean check for Double-Check confirmation payloads (BR-04, BR-05, BR-06, BR-10, F-12).
 */
export function isConfirmedFlag(raw: unknown): boolean {
  return raw === true;
}

/**
 * Parses and narrows an optional transaction type query/body string to the 5-type ledger union.
 */
export function parseTransactionType(raw: unknown): CanonicalTransactionType | undefined {
  if (typeof raw !== 'string') return undefined;
  return ALLOWED_TRANSACTION_TYPES.includes(raw as CanonicalTransactionType)
    ? (raw as CanonicalTransactionType)
    : undefined;
}

/**
 * Extracts normalized case-insensitive match keys from a category name, including both
 * full bilingual text ("อาหาร & เครื่องดื่ม (Food)") and its Thai/English components
 * ("อาหาร & เครื่องดื่ม", "food") so duplicate categories cannot bypass 409 checks.
 */
export function extractCategoryMatchKeys(rawName: string): Set<string> {
  const normalized = rawName.trim().replace(/\s+/g, ' ').toLowerCase();
  const keys = new Set<string>();
  if (!normalized) return keys;
  keys.add(normalized);

  const parenMatch = /^(.+?)\s*\(([^()]+)\)\s*$/.exec(normalized);
  if (parenMatch) {
    const primary = parenMatch[1].trim();
    const secondary = parenMatch[2].trim();
    if (primary) keys.add(primary);
    if (secondary) keys.add(secondary);
  }
  return keys;
}

/**
 * Returns true when candidateName conflicts with existingName (exact or bilingual base-name match).
 */
export function isDuplicateCategoryName(existingName: string, candidateName: string): boolean {
  const existingKeys = extractCategoryMatchKeys(existingName);
  const candidateKeys = extractCategoryMatchKeys(candidateName);
  for (const key of candidateKeys) {
    if (existingKeys.has(key)) return true;
  }
  return false;
}
