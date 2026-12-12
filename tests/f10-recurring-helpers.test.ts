import { describe, it, expect } from 'vitest';
import {
  getDaysInMonth,
  clampDueDay,
  validateDueDayOfMonth,
  validateRemindDaysBefore,
  extractBangkokDateParts,
  computeRecurringBillStatus,
} from '../src/lib/recurring-bill-helpers';

describe('F-10 Pure Unit Helpers: Due-Day Clamping, Bangkok Date & Status Badges (AC-25)', () => {
  it('computes days in month accurately including leap and non-leap Februaries', () => {
    expect(getDaysInMonth(2026, 1)).toBe(31);
    expect(getDaysInMonth(2026, 2)).toBe(28);
    expect(getDaysInMonth(2024, 2)).toBe(29);
    expect(getDaysInMonth(2026, 4)).toBe(30);
    expect(getDaysInMonth(2026, 11)).toBe(30);
    expect(getDaysInMonth(2026, 12)).toBe(31);
  });

  it('clamps dueDayOfMonth (1..31) to last day on shorter months', () => {
    expect(clampDueDay(31, 2026, 2)).toBe(28);
    expect(clampDueDay(31, 2024, 2)).toBe(29);
    expect(clampDueDay(31, 2026, 11)).toBe(30);
    expect(clampDueDay(30, 2026, 2)).toBe(28);
    expect(clampDueDay(31, 2026, 12)).toBe(31);
    expect(clampDueDay(15, 2026, 2)).toBe(15);
  });

  it('validates dueDayOfMonth (integer 1..31) and remindDaysBefore (integer 0..31)', () => {
    expect(validateDueDayOfMonth(1)).toBe(true);
    expect(validateDueDayOfMonth(31)).toBe(true);
    expect(validateDueDayOfMonth(0)).toBe(false);
    expect(validateDueDayOfMonth(32)).toBe(false);
    expect(validateDueDayOfMonth(15.5)).toBe(false);
    expect(validateDueDayOfMonth('15')).toBe(false);
    expect(validateDueDayOfMonth(null)).toBe(false);

    expect(validateRemindDaysBefore(0)).toBe(true);
    expect(validateRemindDaysBefore(3)).toBe(true);
    expect(validateRemindDaysBefore(31)).toBe(true);
    expect(validateRemindDaysBefore(-1)).toBe(false);
    expect(validateRemindDaysBefore(32)).toBe(false);
    expect(validateRemindDaysBefore(1.5)).toBe(false);
  });

  it('extracts deterministic calendar date parts in Asia/Bangkok (UTC+7)', () => {
    // 2026-11-30 18:30 UTC is 2026-12-01 01:30 ICT (+07:00)
    const rollover = extractBangkokDateParts(new Date('2026-11-30T18:30:00.000Z'));
    expect(rollover).toEqual({
      year: 2026,
      month: 12,
      day: 1,
      periodKey: '2026-12',
      dateKey: '2026-12-01',
    });
  });

  it('computes DUE_SOON with clamped effectiveDueDay=30 on November 28 for dueDayOfMonth=31', () => {
    const status = computeRecurringBillStatus({
      dueDayOfMonth: 31,
      remindDaysBefore: 3,
      isActive: true,
      lastPaidPeriod: null,
      referenceDate: new Date('2026-11-28T12:00:00+07:00'),
    });

    expect(status.periodKey).toBe('2026-11');
    expect(status.effectiveDueDay).toBe(30);
    expect(status.effectiveDueDate).toBe('2026-11-30');
    expect(status.wasClamped).toBe(true);
    expect(status.daysUntilDue).toBe(2);
    expect(status.dueStatus).toBe('DUE_SOON');
    expect(status.isPaidThisPeriod).toBe(false);
  });

  it('computes PAID, OVERDUE, UPCOMING, and PAUSED statuses deterministically', () => {
    const paid = computeRecurringBillStatus({
      dueDayOfMonth: 10,
      remindDaysBefore: 3,
      isActive: true,
      lastPaidPeriod: '2026-12',
      referenceDate: new Date('2026-12-20T12:00:00+07:00'),
    });
    expect(paid.dueStatus).toBe('PAID');
    expect(paid.isPaidThisPeriod).toBe(true);

    const overdue = computeRecurringBillStatus({
      dueDayOfMonth: 10,
      remindDaysBefore: 3,
      isActive: true,
      lastPaidPeriod: '2026-11',
      referenceDate: new Date('2026-12-12T12:00:00+07:00'),
    });
    expect(overdue.dueStatus).toBe('OVERDUE');
    expect(overdue.daysUntilDue).toBe(-2);

    const upcoming = computeRecurringBillStatus({
      dueDayOfMonth: 25,
      remindDaysBefore: 3,
      isActive: true,
      lastPaidPeriod: null,
      referenceDate: new Date('2026-12-10T12:00:00+07:00'),
    });
    expect(upcoming.dueStatus).toBe('UPCOMING');
    expect(upcoming.daysUntilDue).toBe(15);

    const paused = computeRecurringBillStatus({
      dueDayOfMonth: 5,
      remindDaysBefore: 3,
      isActive: false,
      lastPaidPeriod: null,
      referenceDate: new Date('2026-12-20T12:00:00+07:00'),
    });
    expect(paused.dueStatus).toBe('PAUSED');
  });
});
