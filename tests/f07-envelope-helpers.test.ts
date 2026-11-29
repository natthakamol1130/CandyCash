import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  computeEnvelopeMetrics,
  evaluateOverBudget,
  validateTemplateRatios,
  parseTemplateRules,
  getMonthRange,
} from '../src/lib/envelope-helpers';

const dashboardSource = fs.readFileSync(
  path.resolve(__dirname, '../src/app/dashboard/page.tsx'),
  'utf-8'
);

describe('F-07 Unit & UI Polish Helpers (AC-16, AC-17, POL-03, POL-04)', () => {
  describe('3-Tier Envelope Status Classification (AC-16)', () => {
    it('classifies SAFE (< threshold), WARNING (threshold..99.9%), and EXCEEDED (>= 100%) accurately', () => {
      const safe = computeEnvelopeMetrics(3000, 1500, 80);
      expect(safe.status).toBe('SAFE');
      expect(safe.usagePercent).toBe(50.0);
      expect(safe.remainingAmount).toBe(1500.0);

      const warningBoundary = computeEnvelopeMetrics(3000, 2400, 80);
      expect(warningBoundary.status).toBe('WARNING');
      expect(warningBoundary.usagePercent).toBe(80.0);
      expect(warningBoundary.remainingAmount).toBe(600.0);

      const warningHigh = computeEnvelopeMetrics(3000, 2500, 80);
      expect(warningHigh.status).toBe('WARNING');
      expect(warningHigh.usagePercent).toBe(83.3);

      const exactFull = computeEnvelopeMetrics(3000, 3000, 80);
      expect(exactFull.status).toBe('EXCEEDED');
      expect(exactFull.usagePercent).toBe(100.0);
      expect(exactFull.remainingAmount).toBe(0);

      const exceeded = computeEnvelopeMetrics(3000, 3200, 80);
      expect(exceeded.status).toBe('EXCEEDED');
      expect(exceeded.usagePercent).toBe(106.7);
      expect(exceeded.remainingAmount).toBe(-200.0);
    });

    it('respects custom alertThresholdPercent (e.g. 70%)', () => {
      expect(computeEnvelopeMetrics(1000, 690, 70).status).toBe('SAFE');
      expect(computeEnvelopeMetrics(1000, 700, 70).status).toBe('WARNING');
      expect(computeEnvelopeMetrics(1000, 1000, 70).status).toBe('EXCEEDED');
    });
  });

  describe('Over-Budget Projection Evaluation (AC-17)', () => {
    it('returns isOverBudget=false when projected spend equals or stays below limit', () => {
      const exact = evaluateOverBudget(3000, 2400, 600);
      expect(exact.isOverBudget).toBe(false);
      expect(exact.projectedSpent).toBe(3000);
      expect(exact.overByAmount).toBe(0);
    });

    it('returns isOverBudget=true with exact overByAmount when projected spend exceeds limit', () => {
      const over = evaluateOverBudget(3000, 2600, 600);
      expect(over.isOverBudget).toBe(true);
      expect(over.currentSpent).toBe(2600);
      expect(over.monthlyLimit).toBe(3000);
      expect(over.projectedSpent).toBe(3200);
      expect(over.overByAmount).toBe(200);
    });
  });

  describe('Month Range Parsing', () => {
    it('parses valid YYYY-MM strings and rejects invalid month strings', () => {
      const nov = getMonthRange('2026-11');
      expect(nov.monthKey).toBe('2026-11');
      expect(nov.start.getFullYear()).toBe(2026);
      expect(nov.start.getMonth()).toBe(10);
      expect(nov.end.getDate()).toBe(30);

      expect(() => getMonthRange('2026-13')).toThrow();
      expect(() => getMonthRange('invalid')).toThrow();
    });
  });

  describe('POL-04 Custom Budget Template Ratios Validation', () => {
    it('accepts valid ratios summing to 100 and rejects ratios not summing to 100', () => {
      expect(validateTemplateRatios(60, 20, 20)).toBe(true);
      expect(validateTemplateRatios(50, 30, 20)).toBe(true);
      expect(validateTemplateRatios(50, 40, 20)).toBe(false);
      expect(validateTemplateRatios(-10, 60, 50)).toBe(false);
    });

    it('parses needs/wants/savings and recommendedMonthlyBudget from rulesJson', () => {
      const parsed = parseTemplateRules(
        JSON.stringify({ needs: 60, wants: 20, savings: 20, recommendedMonthlyBudget: 15000 })
      );
      expect(parsed).toEqual({
        needs: 60,
        wants: 20,
        savings: 20,
        recommendedMonthlyBudget: 15000,
      });
    });
  });

  describe('POL-03 & POL-04 Dashboard Contract Checks', () => {
    it('gates user-only API fetches behind session role === USER on initial dashboard mount (POL-03)', () => {
      const mountEffectStart = dashboardSource.indexOf('useEffect(() => {');
      const loadSection = dashboardSource.slice(mountEffectStart, dashboardSource.indexOf('const handleLogout'));
      expect(loadSection).toMatch(/role\s*===\s*['"]USER['"]/);
    });

    it('mounts modular BudgetEnvelopesPanel component and handles 409 OVER_BUDGET_CONFIRMATION_REQUIRED', () => {
      expect(dashboardSource).toContain('BudgetEnvelopesPanel');
      expect(dashboardSource).toContain('OVER_BUDGET_CONFIRMATION_REQUIRED');
      expect(dashboardSource).toContain('overBudgetConfirmed');
    });

    it('supports custom template ratios and recommended budget display in User dropdown (POL-04)', () => {
      expect(dashboardSource).toContain('newTplNeeds');
      expect(dashboardSource).toContain('newTplWants');
      expect(dashboardSource).toContain('newTplSavings');
      const userTemplateSelect = dashboardSource.slice(
        dashboardSource.indexOf('{t.useTemplateOption}'),
        dashboardSource.indexOf('{t.monthlyExpenseBreakdown}')
      );
      expect(userTemplateSelect).toMatch(/parseTemplateBudget|parseTemplateRules/);
    });
  });
});
