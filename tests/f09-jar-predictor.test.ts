import { describe, it, expect } from 'vitest';
import {
  computeSavingsJarPredictor,
  simulateDailySavingsDays,
} from '../src/lib/savings-jar-helpers';

describe('F-09a Unit Helpers: Deterministic Savings Target Predictor & Zero-Division Guards', () => {
  const fixedNow = new Date('2026-11-30T00:00:00.000Z');

  it('returns NO_PACE_DATA with null completion date when currentAmount is 0 (no NaN/Infinity)', () => {
    const result = computeSavingsJarPredictor(
      {
        targetAmount: 10000,
        currentAmount: 0,
        createdAt: new Date('2026-11-25T00:00:00.000Z'),
        targetDate: new Date('2026-12-20T00:00:00.000Z'),
      },
      fixedNow
    );

    expect(result.predictorStatus).toBe('NO_PACE_DATA');
    expect(result.progressPercent).toBe(0);
    expect(result.remainingAmount).toBe(10000);
    expect(result.averageDailySavings).toBe(0);
    expect(result.estimatedDaysToTarget).toBeNull();
    expect(result.projectedCompletionDate).toBeNull();
    expect(result.requiredDailySavings).toBe(500);
  });

  it('computes exact ON_TRACK pace and deadline rate for a 10-day active jar', () => {
    const result = computeSavingsJarPredictor(
      {
        targetAmount: 10000,
        currentAmount: 2000,
        createdAt: new Date('2026-11-20T00:00:00.000Z'),
        targetDate: new Date('2026-12-20T00:00:00.000Z'),
      },
      fixedNow
    );

    expect(result.predictorStatus).toBe('ON_TRACK');
    expect(result.progressPercent).toBe(20);
    expect(result.remainingAmount).toBe(8000);
    expect(result.averageDailySavings).toBe(200);
    expect(result.estimatedDaysToTarget).toBe(40);
    expect(result.requiredDailySavings).toBe(400);
    expect(result.projectedCompletionDate).toBe('2027-01-09T00:00:00.000Z');
  });

  it('returns COMPLETED with 0 days remaining when currentAmount >= targetAmount', () => {
    const result = computeSavingsJarPredictor(
      {
        targetAmount: 5000,
        currentAmount: 5250,
        createdAt: new Date('2026-11-01T00:00:00.000Z'),
        targetDate: new Date('2026-12-31T00:00:00.000Z'),
      },
      fixedNow
    );

    expect(result.predictorStatus).toBe('COMPLETED');
    expect(result.progressPercent).toBe(100);
    expect(result.remainingAmount).toBe(0);
    expect(result.estimatedDaysToTarget).toBe(0);
    expect(result.requiredDailySavings).toBe(0);
    expect(result.projectedCompletionDate).toBe(fixedNow.toISOString());
  });

  it('simulates days to reach target safely for positive vs zero/negative daily contribution', () => {
    expect(simulateDailySavingsDays(4500, 150)).toBe(30);
    expect(simulateDailySavingsDays(0, 150)).toBe(0);
    expect(simulateDailySavingsDays(4500, 0)).toBeNull();
    expect(simulateDailySavingsDays(4500, -100)).toBeNull();
  });
});
