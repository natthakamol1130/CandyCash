export type EnvelopeStatus = 'SAFE' | 'WARNING' | 'EXCEEDED';

export interface EnvelopeMetrics {
  monthlyLimit: number;
  alertThresholdPercent: number;
  spentThisMonth: number;
  remainingAmount: number;
  usagePercent: number;
  status: EnvelopeStatus;
}

export interface OverBudgetEvaluation {
  isOverBudget: boolean;
  monthlyLimit: number;
  currentSpent: number;
  projectedSpent: number;
  overByAmount: number;
}

export interface ParsedTemplateRules {
  needs: number | null;
  wants: number | null;
  savings: number | null;
  recommendedMonthlyBudget: number | null;
}

export const CORE_SYSTEM_CATEGORY_IDS = new Set<string>([
  'c1111111-1111-1111-1111-111111111111', // Salary
  'c2222222-2222-2222-2222-222222222222', // Food
  'c3333333-3333-3333-3333-333333333333', // Transport
  'c4444444-4444-4444-4444-444444444444', // Housing
  'c5555555-5555-5555-5555-555555555555', // Leisure
  'c6666666-6666-6666-6666-666666666666', // Health
]);

export const CORE_BUDGET_TEMPLATE_IDS = new Set<string>([
  'b1111111-1111-1111-1111-111111111111', // Default 50/30/20
]);

export function hasAtMostTwoDecimals(value: number): boolean {
  if (!Number.isFinite(value)) return false;
  return Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
}

export function getMonthRange(month?: string, referenceDate = new Date()): {
  monthKey: string;
  start: Date;
  end: Date;
} {
  let year: number;
  let monthIndex: number; // 0-based

  if (month !== undefined && month !== '') {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month.trim());
    if (!match) {
      throw new Error('Invalid month format (expected YYYY-MM)');
    }
    year = Number(match[1]);
    monthIndex = Number(match[2]) - 1;
  } else {
    year = referenceDate.getFullYear();
    monthIndex = referenceDate.getMonth();
  }

  const start = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const end = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999);
  const monthKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;

  return { monthKey, start, end };
}

export function computeEnvelopeMetrics(
  monthlyLimit: number,
  spentThisMonth: number,
  alertThresholdPercent = 80
): EnvelopeMetrics {
  const limit = Number(Number(monthlyLimit).toFixed(2));
  const spent = Number(Number(spentThisMonth).toFixed(2));
  const threshold = Number(Number(alertThresholdPercent).toFixed(1));
  const remainingAmount = Number((limit - spent).toFixed(2));
  const rawPercent = limit > 0 ? (spent / limit) * 100 : 0;
  const usagePercent = Number(rawPercent.toFixed(1));

  let status: EnvelopeStatus = 'SAFE';
  if (spent >= limit || rawPercent >= 100) {
    status = 'EXCEEDED';
  } else if (rawPercent >= threshold) {
    status = 'WARNING';
  }

  return {
    monthlyLimit: limit,
    alertThresholdPercent: threshold,
    spentThisMonth: spent,
    remainingAmount,
    usagePercent,
    status,
  };
}

export function evaluateOverBudget(
  monthlyLimit: number,
  currentSpent: number,
  newExpenseAmount: number
): OverBudgetEvaluation {
  const limit = Number(Number(monthlyLimit).toFixed(2));
  const spent = Number(Number(currentSpent).toFixed(2));
  const projectedSpent = Number((spent + Number(newExpenseAmount)).toFixed(2));
  const isOverBudget = projectedSpent > limit;
  const overByAmount = isOverBudget ? Number((projectedSpent - limit).toFixed(2)) : 0;

  return {
    isOverBudget,
    monthlyLimit: limit,
    currentSpent: spent,
    projectedSpent,
    overByAmount,
  };
}

export function validateTemplateRatios(needs: number, wants: number, savings: number): boolean {
  if (![needs, wants, savings].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) {
    return false;
  }
  return Math.abs(needs + wants + savings - 100) < 1e-6;
}

export function parseTemplateRules(rulesJson: string | null | undefined): ParsedTemplateRules {
  if (!rulesJson) {
    return { needs: null, wants: null, savings: null, recommendedMonthlyBudget: null };
  }
  try {
    const parsed = JSON.parse(rulesJson);
    const toNumOrNull = (val: unknown): number | null => {
      if (val === undefined || val === null || val === '') return null;
      const n = Number(val);
      return Number.isFinite(n) ? n : null;
    };
    const rec = toNumOrNull(parsed?.recommendedMonthlyBudget);
    return {
      needs: toNumOrNull(parsed?.needs),
      wants: toNumOrNull(parsed?.wants),
      savings: toNumOrNull(parsed?.savings),
      recommendedMonthlyBudget: rec !== null && rec > 0 ? rec : null,
    };
  } catch {
    return { needs: null, wants: null, savings: null, recommendedMonthlyBudget: null };
  }
}
