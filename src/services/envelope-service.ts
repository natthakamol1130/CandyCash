import { prisma } from '@/lib/prisma';
import {
  computeEnvelopeMetrics,
  evaluateOverBudget,
  getMonthRange,
  hasAtMostTwoDecimals,
  EnvelopeStatus,
} from '@/lib/envelope-helpers';

export class EnvelopeServiceError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(
    message: string,
    code: string,
    status: number,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'EnvelopeServiceError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface EnvelopeSummaryItem {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  monthlyLimit: number;
  alertThresholdPercent: number;
  spentThisMonth: number;
  remainingAmount: number;
  usagePercent: number;
  status: EnvelopeStatus;
}

export interface CreateEnvelopeInput {
  categoryId: string;
  monthlyLimit: number;
  alertThresholdPercent?: number;
}

export interface UpdateEnvelopeInput {
  monthlyLimit?: number;
  alertThresholdPercent?: number;
}

export interface OverBudgetCheckDetails {
  envelopeId: string;
  categoryName: string;
  monthlyLimit: number;
  currentSpent: number;
  projectedSpent: number;
  overByAmount: number;
}

function validateBudgetLimit(limit: unknown): number {
  const num = Number(limit);
  if (typeof limit === 'boolean' || !Number.isFinite(num) || num <= 0 || !hasAtMostTwoDecimals(num)) {
    throw new EnvelopeServiceError(
      'Monthly budget limit must be greater than 0 with at most 2 decimal places',
      'INVALID_BUDGET_LIMIT',
      400
    );
  }
  return Number(num.toFixed(2));
}

function validateThreshold(threshold: unknown): number {
  const num = Number(threshold);
  if (typeof threshold === 'boolean' || !Number.isFinite(num) || num < 1 || num > 100) {
    throw new EnvelopeServiceError(
      'Alert threshold percent must be between 1 and 100',
      'INVALID_THRESHOLD',
      400
    );
  }
  return Number(num.toFixed(1));
}

async function computeCategoryExpenseForMonth(
  userId: string,
  categoryId: string,
  start: Date,
  end: Date
): Promise<number> {
  // BR-07: Only active EXPENSE transactions count toward category budget envelopes
  const rows = await prisma.transaction.findMany({
    where: {
      createdById: userId,
      categoryId,
      type: 'EXPENSE',
      isCancelled: false,
      transactionDate: {
        gte: start,
        lte: end,
      },
    },
    select: { amount: true },
  });

  return Number(rows.reduce((sum, r) => sum + Number(r.amount), 0).toFixed(2));
}

export async function listUserEnvelopes(userId: string, month?: string) {
  let range: { monthKey: string; start: Date; end: Date };
  try {
    range = getMonthRange(month);
  } catch {
    throw new EnvelopeServiceError('Invalid month format (expected YYYY-MM)', 'INVALID_MONTH_FORMAT', 400);
  }

  const envelopes = await prisma.budgetEnvelope.findMany({
    where: { userId },
    include: { category: true },
    orderBy: { createdAt: 'asc' },
  });

  if (envelopes.length === 0) {
    return { month: range.monthKey, envelopes: [] as EnvelopeSummaryItem[] };
  }

  const categoryIds = envelopes.map((e) => e.categoryId);
  // BR-07: Strictly aggregate non-cancelled EXPENSE rows only (excludes INCOME, TRANSFER_*, SAVINGS_ALLOCATION)
  const monthExpenses = await prisma.transaction.findMany({
    where: {
      createdById: userId,
      categoryId: { in: categoryIds },
      type: 'EXPENSE',
      isCancelled: false,
      transactionDate: {
        gte: range.start,
        lte: range.end,
      },
    },
    select: { categoryId: true, amount: true },
  });

  const spendByCategory = new Map<string, number>();
  for (const tx of monthExpenses) {
    if (!tx.categoryId) continue;
    spendByCategory.set(
      tx.categoryId,
      Number(((spendByCategory.get(tx.categoryId) || 0) + Number(tx.amount)).toFixed(2))
    );
  }

  const items: EnvelopeSummaryItem[] = envelopes.map((env) => {
    const spent = spendByCategory.get(env.categoryId) || 0;
    const metrics = computeEnvelopeMetrics(env.monthlyLimit, spent, env.alertThresholdPercent);
    return {
      id: env.id,
      categoryId: env.categoryId,
      categoryName: env.category.name,
      categoryIcon: env.category.icon,
      ...metrics,
    };
  });

  return {
    month: range.monthKey,
    envelopes: items,
  };
}

export async function createUserEnvelope(userId: string, input: CreateEnvelopeInput): Promise<EnvelopeSummaryItem> {
  if (!input.categoryId || typeof input.categoryId !== 'string') {
    throw new EnvelopeServiceError('Category is required', 'CATEGORY_NOT_FOUND', 404);
  }

  const monthlyLimit = validateBudgetLimit(input.monthlyLimit);
  const alertThresholdPercent =
    input.alertThresholdPercent !== undefined ? validateThreshold(input.alertThresholdPercent) : 80.0;

  const category = await prisma.category.findUnique({
    where: { id: input.categoryId },
  });

  if (!category) {
    throw new EnvelopeServiceError('Category not found', 'CATEGORY_NOT_FOUND', 404);
  }

  if (!category.isSystem && category.createdById !== userId) {
    throw new EnvelopeServiceError('Forbidden: Access denied to category', 'FORBIDDEN', 403);
  }

  if (category.type !== 'EXPENSE') {
    throw new EnvelopeServiceError(
      'Budget envelopes can only be created for EXPENSE categories',
      'INVALID_ENVELOPE_CATEGORY',
      422
    );
  }

  const existing = await prisma.budgetEnvelope.findUnique({
    where: {
      userId_categoryId: {
        userId,
        categoryId: input.categoryId,
      },
    },
  });

  if (existing) {
    throw new EnvelopeServiceError(
      `A budget envelope for category "${category.name}" already exists`,
      'ENVELOPE_ALREADY_EXISTS',
      409
    );
  }

  const created = await prisma.budgetEnvelope.create({
    data: {
      userId,
      categoryId: input.categoryId,
      monthlyLimit,
      alertThresholdPercent,
    },
    include: { category: true },
  });

  const { start, end } = getMonthRange();
  const spent = await computeCategoryExpenseForMonth(userId, created.categoryId, start, end);
  const metrics = computeEnvelopeMetrics(created.monthlyLimit, spent, created.alertThresholdPercent);

  return {
    id: created.id,
    categoryId: created.categoryId,
    categoryName: created.category.name,
    categoryIcon: created.category.icon,
    ...metrics,
  };
}

export async function updateUserEnvelope(
  userId: string,
  envelopeId: string,
  input: UpdateEnvelopeInput
): Promise<EnvelopeSummaryItem> {
  const envelope = await prisma.budgetEnvelope.findUnique({
    where: { id: envelopeId },
    include: { category: true },
  });

  if (!envelope) {
    throw new EnvelopeServiceError('Budget envelope not found', 'ENVELOPE_NOT_FOUND', 404);
  }

  if (envelope.userId !== userId) {
    throw new EnvelopeServiceError('Forbidden: You do not own this budget envelope', 'FORBIDDEN', 403);
  }

  const updateData: { monthlyLimit?: number; alertThresholdPercent?: number } = {};
  if (input.monthlyLimit !== undefined) {
    updateData.monthlyLimit = validateBudgetLimit(input.monthlyLimit);
  }
  if (input.alertThresholdPercent !== undefined) {
    updateData.alertThresholdPercent = validateThreshold(input.alertThresholdPercent);
  }

  if (Object.keys(updateData).length === 0) {
    throw new EnvelopeServiceError(
      'Provide monthlyLimit or alertThresholdPercent to update',
      'INVALID_BUDGET_LIMIT',
      400
    );
  }

  const updated = await prisma.budgetEnvelope.update({
    where: { id: envelopeId },
    data: updateData,
    include: { category: true },
  });

  const { start, end } = getMonthRange();
  const spent = await computeCategoryExpenseForMonth(userId, updated.categoryId, start, end);
  const metrics = computeEnvelopeMetrics(updated.monthlyLimit, spent, updated.alertThresholdPercent);

  return {
    id: updated.id,
    categoryId: updated.categoryId,
    categoryName: updated.category.name,
    categoryIcon: updated.category.icon,
    ...metrics,
  };
}

export async function deleteUserEnvelope(userId: string, envelopeId: string) {
  const envelope = await prisma.budgetEnvelope.findUnique({
    where: { id: envelopeId },
  });

  if (!envelope) {
    throw new EnvelopeServiceError('Budget envelope not found', 'ENVELOPE_NOT_FOUND', 404);
  }

  if (envelope.userId !== userId) {
    throw new EnvelopeServiceError('Forbidden: You do not own this budget envelope', 'FORBIDDEN', 403);
  }

  await prisma.budgetEnvelope.delete({
    where: { id: envelopeId },
  });

  return { id: envelopeId, deleted: true };
}

export async function checkCategoryOverBudget(
  userId: string,
  categoryId: string,
  amount: number,
  transactionDate: Date
): Promise<OverBudgetCheckDetails | null> {
  const envelope = await prisma.budgetEnvelope.findUnique({
    where: {
      userId_categoryId: {
        userId,
        categoryId,
      },
    },
    include: { category: true },
  });

  if (!envelope) {
    return null;
  }

  const { start, end } = getMonthRange(undefined, transactionDate);
  const currentSpent = await computeCategoryExpenseForMonth(userId, categoryId, start, end);
  const evaluation = evaluateOverBudget(envelope.monthlyLimit, currentSpent, amount);

  if (!evaluation.isOverBudget) {
    return null;
  }

  return {
    envelopeId: envelope.id,
    categoryName: envelope.category.name,
    monthlyLimit: evaluation.monthlyLimit,
    currentSpent: evaluation.currentSpent,
    projectedSpent: evaluation.projectedSpent,
    overByAmount: evaluation.overByAmount,
  };
}
