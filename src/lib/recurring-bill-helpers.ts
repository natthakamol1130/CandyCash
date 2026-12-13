/**
 * Pure deterministic helpers for F-10 Recurring Bills & Monthly Due Reminder.
 * All calendar date math resolves explicitly in Asia/Bangkok (UTC+7) so due-day
 * clamping and period keys behave identically across local, CI, and Cloud Run.
 */

import { parseSafeIsoDate } from './input-validators';

export type RecurringBillDueStatus = 'PAID' | 'DUE_SOON' | 'OVERDUE' | 'UPCOMING' | 'PAUSED';

export interface BangkokDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  periodKey: string; // YYYY-MM
  dateKey: string; // YYYY-MM-DD
}

export interface RecurringBillStatusInput {
  dueDayOfMonth: number;
  remindDaysBefore: number;
  isActive: boolean;
  lastPaidPeriod: string | null;
  referenceDate?: Date | string;
}

export interface RecurringBillStatusMetrics {
  periodKey: string;
  effectiveDueDay: number;
  effectiveDueDate: string;
  wasClamped: boolean;
  daysUntilDue: number;
  dueStatus: RecurringBillDueStatus;
  isPaidThisPeriod: boolean;
}

const BANGKOK_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Returns the exact number of calendar days in the given year & 1-indexed month (1..12).
 */
export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Clamps a configured monthly due day (1..31) to the last day of shorter months
 * (e.g., 31 -> 28/29 in February, 31 -> 30 in April/June/September/November).
 */
export function clampDueDay(dueDayOfMonth: number, year: number, month: number): number {
  const maxDay = getDaysInMonth(year, month);
  const safeDay = Math.max(1, Math.trunc(dueDayOfMonth));
  return Math.min(safeDay, maxDay);
}

/**
 * Validates dueDayOfMonth is strictly an integer between 1 and 31.
 */
export function validateDueDayOfMonth(raw: unknown): raw is number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 31;
}

/**
 * Validates remindDaysBefore is strictly an integer between 0 and 31.
 */
export function validateRemindDaysBefore(raw: unknown): raw is number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 31;
}

/**
 * Extracts deterministic (year, month, day, periodKey, dateKey) in Asia/Bangkok (UTC+7).
 */
export function extractBangkokDateParts(dateInput: Date | string = new Date()): BangkokDateParts {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid reference date');
  }

  const parts = BANGKOK_DATE_FORMATTER.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  const monthStr = String(month).padStart(2, '0');
  const dayStr = String(day).padStart(2, '0');

  return {
    year,
    month,
    day,
    periodKey: `${year}-${monthStr}`,
    dateKey: `${year}-${monthStr}-${dayStr}`,
  };
}

/**
 * Parses an optional YYYY-MM-DD or ISO date query string into a Date in Asia/Bangkok.
 */
export function parseReferenceDateParam(raw: string | null | undefined): Date | null {
  if (!raw || raw.trim() === '') {
    return new Date();
  }
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    if (m < 1 || m > 12 || d < 1 || d > getDaysInMonth(y, m)) {
      return null;
    }
    return new Date(`${trimmed}T12:00:00+07:00`);
  }
  return parseSafeIsoDate(trimmed);
}

/**
 * Computes effective due date, clamping flag, days until due, and due status badge
 * (PAUSED / PAID / OVERDUE / DUE_SOON / UPCOMING) for a recurring bill.
 */
export function computeRecurringBillStatus(
  input: RecurringBillStatusInput
): RecurringBillStatusMetrics {
  const parts = extractBangkokDateParts(input.referenceDate ?? new Date());
  const effectiveDueDay = clampDueDay(input.dueDayOfMonth, parts.year, parts.month);
  const wasClamped = effectiveDueDay !== input.dueDayOfMonth;
  const effectiveDueDate = `${parts.periodKey}-${String(effectiveDueDay).padStart(2, '0')}`;
  const daysUntilDue = effectiveDueDay - parts.day;
  const isPaidThisPeriod = input.lastPaidPeriod === parts.periodKey;

  let dueStatus: RecurringBillDueStatus;
  if (!input.isActive) {
    dueStatus = 'PAUSED';
  } else if (isPaidThisPeriod) {
    dueStatus = 'PAID';
  } else if (daysUntilDue < 0) {
    dueStatus = 'OVERDUE';
  } else if (daysUntilDue <= input.remindDaysBefore) {
    dueStatus = 'DUE_SOON';
  } else {
    dueStatus = 'UPCOMING';
  }

  return {
    periodKey: parts.periodKey,
    effectiveDueDay,
    effectiveDueDate,
    wasClamped,
    daysUntilDue,
    dueStatus,
    isPaidThisPeriod,
  };
}
