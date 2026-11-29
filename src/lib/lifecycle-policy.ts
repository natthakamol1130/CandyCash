export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const SEVEN_DAYS_HOURS = 168;

/**
 * Returns true if the given date is within 7 days (168 hours) of referenceDate (defaults to now).
 */
export function isWithin7Days(
  date: Date | string | number | null | undefined,
  referenceDate: Date | string | number = Date.now()
): boolean {
  if (!date) return false;
  const targetTime = new Date(date).getTime();
  if (isNaN(targetTime)) return false;
  const refTime = typeof referenceDate === 'number' ? referenceDate : new Date(referenceDate).getTime();
  return refTime - targetTime <= SEVEN_DAYS_MS;
}

/**
 * Calculates remaining hours within the 7-day cutoff window (0 if expired).
 */
export function getRemainingCutoffHours(
  date: Date | string | number | null | undefined,
  referenceDate: Date | string | number = Date.now()
): number {
  if (!date) return 0;
  const targetTime = new Date(date).getTime();
  if (isNaN(targetTime)) return 0;
  const refTime = typeof referenceDate === 'number' ? referenceDate : new Date(referenceDate).getTime();
  const diffMs = SEVEN_DAYS_MS - (refTime - targetTime);
  if (diffMs <= 0) return 0;
  return Math.floor(diffMs / (60 * 60 * 1000));
}

export interface LifecycleStatus {
  isEligible: boolean;
  remainingHours: number;
  remainingDays: number;
  isExpired: boolean;
}

/**
 * Computes the lifecycle cutoff status for cancellation or restoration.
 */
export function getLifecycleStatus(
  date: Date | string | number | null | undefined,
  referenceDate: Date | string | number = Date.now()
): LifecycleStatus {
  const eligible = isWithin7Days(date, referenceDate);
  const remainingHours = getRemainingCutoffHours(date, referenceDate);
  const remainingDays = Math.ceil(remainingHours / 24);

  return {
    isEligible: eligible,
    remainingHours,
    remainingDays,
    isExpired: !eligible,
  };
}
