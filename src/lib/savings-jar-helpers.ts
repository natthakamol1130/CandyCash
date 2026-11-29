export type PredictorStatus = 'COMPLETED' | 'ON_TRACK' | 'NO_PACE_DATA';

export interface SavingsJarPredictorInput {
  targetAmount: number;
  currentAmount: number;
  createdAt: Date | string;
  targetDate?: Date | string | null;
}

export interface SavingsJarPredictorMetrics {
  remainingAmount: number;
  progressPercent: number;
  averageDailySavings: number;
  predictorStatus: PredictorStatus;
  estimatedDaysToTarget: number | null;
  projectedCompletionDate: string | null;
  requiredDailySavings: number | null;
}

const MS_PER_DAY = 86_400_000;

/**
 * Deterministic backend Target Predictor for Savings Goal Jars (F-09a / AC-21).
 * Guards against division-by-zero (NaN / Infinity) via explicit COMPLETED / ON_TRACK / NO_PACE_DATA states.
 */
export function computeSavingsJarPredictor(
  jar: SavingsJarPredictorInput,
  now = new Date()
): SavingsJarPredictorMetrics {
  const target = Number(Number(jar.targetAmount).toFixed(2));
  const current = Number(Number(jar.currentAmount).toFixed(2));
  const remainingAmount = Math.max(0, Number((target - current).toFixed(2)));
  const progressPercent =
    target > 0 ? Math.min(100, Number(((current / target) * 100).toFixed(1))) : 0;

  const createdMs = new Date(jar.createdAt).getTime();
  const nowMs = now.getTime();
  const elapsedMs = Math.max(0, nowMs - createdMs);
  const daysActive = Math.max(1, Math.ceil(elapsedMs / MS_PER_DAY));
  const averageDailySavings = Number((current / daysActive).toFixed(2));

  let predictorStatus: PredictorStatus;
  let estimatedDaysToTarget: number | null;
  let projectedCompletionDate: string | null;

  if (remainingAmount === 0) {
    predictorStatus = 'COMPLETED';
    estimatedDaysToTarget = 0;
    projectedCompletionDate = now.toISOString();
  } else if (averageDailySavings > 0) {
    predictorStatus = 'ON_TRACK';
    estimatedDaysToTarget = Math.ceil(remainingAmount / averageDailySavings);
    projectedCompletionDate = new Date(
      nowMs + estimatedDaysToTarget * MS_PER_DAY
    ).toISOString();
  } else {
    predictorStatus = 'NO_PACE_DATA';
    estimatedDaysToTarget = null;
    projectedCompletionDate = null;
  }

  let requiredDailySavings: number | null = null;
  if (jar.targetDate) {
    const targetMs = new Date(jar.targetDate).getTime();
    if (!Number.isNaN(targetMs)) {
      if (remainingAmount === 0) {
        requiredDailySavings = 0;
      } else {
        const daysUntilTargetDate = Math.max(1, Math.ceil((targetMs - nowMs) / MS_PER_DAY));
        requiredDailySavings = Number((remainingAmount / daysUntilTargetDate).toFixed(2));
      }
    }
  }

  return {
    remainingAmount,
    progressPercent,
    averageDailySavings,
    predictorStatus,
    estimatedDaysToTarget,
    projectedCompletionDate,
    requiredDailySavings,
  };
}

/**
 * Interactive daily-rate simulator helper for SavingsJarsPanel UI.
 */
export function simulateDailySavingsDays(
  remainingAmount: number,
  dailyContribution: number
): number | null {
  if (!Number.isFinite(remainingAmount) || remainingAmount <= 0) {
    return 0;
  }
  if (!Number.isFinite(dailyContribution) || dailyContribution <= 0) {
    return null;
  }
  return Math.ceil(remainingAmount / dailyContribution);
}
