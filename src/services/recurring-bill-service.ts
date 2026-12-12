import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import {
  isConfirmedFlag,
  parseSafeIsoDate,
  roundCurrency,
  sanitizeTrimmedText,
  validatePositiveAmount,
} from '@/lib/input-validators';
import { assertFiscalPeriodOpen } from '@/lib/fiscal-policy';
import { sanitizeTransactionWithWallet, sanitizeWallet } from '@/lib/wallet-serializer';
import { checkCategoryOverBudget } from '@/services/envelope-service';
import {
  computeRecurringBillStatus,
  extractBangkokDateParts,
  parseReferenceDateParam,
  RecurringBillDueStatus,
  validateDueDayOfMonth,
  validateRemindDaysBefore,
} from '@/lib/recurring-bill-helpers';

export class RecurringBillServiceError extends Error {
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
    this.name = 'RecurringBillServiceError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface CreateRecurringBillInput {
  title: unknown;
  amount: unknown;
  walletId: unknown;
  categoryId: unknown;
  dueDayOfMonth: unknown;
  remindDaysBefore?: unknown;
}

export interface UpdateRecurringBillInput {
  title?: unknown;
  amount?: unknown;
  walletId?: unknown;
  categoryId?: unknown;
  dueDayOfMonth?: unknown;
  remindDaysBefore?: unknown;
  isActive?: unknown;
}

export interface PayRecurringBillInput {
  confirmed?: unknown;
  walletId?: unknown;
  pin?: unknown;
  overBudgetConfirmed?: unknown;
  transactionDate?: unknown;
}

export interface EnrichedRecurringBill {
  id: string;
  userId: string;
  walletId: string;
  categoryId: string;
  title: string;
  amount: number;
  dueDayOfMonth: number;
  remindDaysBefore: number;
  isActive: boolean;
  lastPaidPeriod: string | null;
  createdAt: Date;
  updatedAt: Date;
  periodKey: string;
  effectiveDueDay: number;
  effectiveDueDate: string;
  wasClamped: boolean;
  daysUntilDue: number;
  dueStatus: RecurringBillDueStatus;
  isPaidThisPeriod: boolean;
  wallet: {
    id: string;
    name: string;
    walletType: string;
    color: string;
    icon: string;
    balance: number;
    isArchived: boolean;
    isLocked: boolean;
    hasPin: boolean;
  };
  category: {
    id: string;
    name: string;
    type: string;
    icon: string;
  };
}

function parseStrictIntegerInput(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) ? raw : null;
  }
  if (typeof raw === 'string' && /^-?\d+$/.test(raw.trim())) {
    return Number(raw.trim());
  }
  return null;
}

function enrichRecurringBill(
  bill: {
    id: string;
    userId: string;
    walletId: string;
    categoryId: string;
    title: string;
    amount: number;
    dueDayOfMonth: number;
    remindDaysBefore: number;
    isActive: boolean;
    lastPaidPeriod: string | null;
    createdAt: Date;
    updatedAt: Date;
    wallet: Record<string, any>;
    category: { id: string; name: string; type: string; icon: string };
  },
  referenceDate: Date = new Date()
): EnrichedRecurringBill {
  const status = computeRecurringBillStatus({
    dueDayOfMonth: bill.dueDayOfMonth,
    remindDaysBefore: bill.remindDaysBefore,
    isActive: bill.isActive,
    lastPaidPeriod: bill.lastPaidPeriod,
    referenceDate,
  });

  const safeWallet = sanitizeWallet(bill.wallet);

  return {
    id: bill.id,
    userId: bill.userId,
    walletId: bill.walletId,
    categoryId: bill.categoryId,
    title: bill.title,
    amount: roundCurrency(Number(bill.amount)),
    dueDayOfMonth: bill.dueDayOfMonth,
    remindDaysBefore: bill.remindDaysBefore,
    isActive: bill.isActive,
    lastPaidPeriod: bill.lastPaidPeriod,
    createdAt: bill.createdAt,
    updatedAt: bill.updatedAt,
    ...status,
    wallet: {
      id: safeWallet.id,
      name: safeWallet.name,
      walletType: safeWallet.walletType,
      color: safeWallet.color,
      icon: safeWallet.icon,
      balance: roundCurrency(Number(safeWallet.balance)),
      isArchived: Boolean(safeWallet.isArchived),
      isLocked: safeWallet.isLocked,
      hasPin: safeWallet.hasPin,
    },
    category: {
      id: bill.category.id,
      name: bill.category.name,
      type: bill.category.type,
      icon: bill.category.icon,
    },
  };
}

async function assertValidUserWallet(userId: string, walletId: unknown) {
  if (typeof walletId !== 'string' || !walletId.trim()) {
    throw new RecurringBillServiceError('Wallet is required', 'WALLET_NOT_FOUND', 404);
  }
  const wallet = await prisma.wallet.findUnique({ where: { id: walletId.trim() } });
  if (!wallet) {
    throw new RecurringBillServiceError('Wallet not found', 'WALLET_NOT_FOUND', 404);
  }
  if (wallet.ownerId !== userId) {
    throw new RecurringBillServiceError(
      'Forbidden: You do not own this wallet',
      'FORBIDDEN',
      403
    );
  }
  if (wallet.isArchived) {
    throw new RecurringBillServiceError(
      'Cannot use an archived wallet for a recurring bill (BR-06)',
      'WALLET_ARCHIVED',
      400
    );
  }
  return wallet;
}

async function assertValidExpenseCategory(userId: string, categoryId: unknown) {
  if (typeof categoryId !== 'string' || !categoryId.trim()) {
    throw new RecurringBillServiceError('Category is required', 'CATEGORY_NOT_FOUND', 404);
  }
  const category = await prisma.category.findUnique({ where: { id: categoryId.trim() } });
  if (!category) {
    throw new RecurringBillServiceError('Category not found', 'CATEGORY_NOT_FOUND', 404);
  }
  if (!category.isSystem && category.createdById !== userId) {
    throw new RecurringBillServiceError(
      'Forbidden: Access denied to category',
      'FORBIDDEN',
      403
    );
  }
  if (category.type !== 'EXPENSE') {
    throw new RecurringBillServiceError(
      'Recurring bills must use an EXPENSE category',
      'INVALID_BILL_CATEGORY',
      422
    );
  }
  return category;
}

export async function listUserRecurringBills(userId: string, referenceDateParam?: string | null) {
  const refDate = parseReferenceDateParam(referenceDateParam);
  if (!refDate) {
    throw new RecurringBillServiceError(
      'Invalid referenceDate format (expected YYYY-MM-DD or ISO-8601)',
      'INVALID_REFERENCE_DATE',
      400
    );
  }

  const dateParts = extractBangkokDateParts(refDate);
  const rows = await prisma.recurringBill.findMany({
    where: { userId },
    include: {
      wallet: true,
      category: true,
    },
    orderBy: [{ isActive: 'desc' }, { dueDayOfMonth: 'asc' }, { createdAt: 'asc' }],
  });

  const bills = rows.map((row) => enrichRecurringBill(row, refDate));

  return {
    referenceDate: dateParts.dateKey,
    periodKey: dateParts.periodKey,
    summary: {
      total: bills.length,
      active: bills.filter((b) => b.isActive).length,
      paidCount: bills.filter((b) => b.dueStatus === 'PAID').length,
      dueSoonCount: bills.filter((b) => b.dueStatus === 'DUE_SOON').length,
      overdueCount: bills.filter((b) => b.dueStatus === 'OVERDUE').length,
    },
    bills,
  };
}

export async function createRecurringBill(
  userId: string,
  input: CreateRecurringBillInput
): Promise<EnrichedRecurringBill> {
  const title = sanitizeTrimmedText(input.title, 120);
  if (!title) {
    throw new RecurringBillServiceError('Bill title is required', 'INVALID_TITLE', 400);
  }

  const amountCheck = validatePositiveAmount(input.amount);
  if (!amountCheck.valid || amountCheck.value === undefined) {
    throw new RecurringBillServiceError(
      amountCheck.error || 'Amount must be greater than 0 with at most 2 decimal places',
      'INVALID_AMOUNT',
      400
    );
  }

  const parsedDueDay = parseStrictIntegerInput(input.dueDayOfMonth);
  if (parsedDueDay === null || !validateDueDayOfMonth(parsedDueDay)) {
    throw new RecurringBillServiceError(
      'Due day of month must be an integer between 1 and 31',
      'INVALID_DUE_DAY',
      400
    );
  }

  let remindDaysBefore = 3;
  if (input.remindDaysBefore !== undefined) {
    const parsedRemind = parseStrictIntegerInput(input.remindDaysBefore);
    if (parsedRemind === null || !validateRemindDaysBefore(parsedRemind)) {
      throw new RecurringBillServiceError(
        'Reminder lead days must be an integer between 0 and 31',
        'INVALID_REMIND_DAYS',
        400
      );
    }
    remindDaysBefore = parsedRemind;
  }

  const wallet = await assertValidUserWallet(userId, input.walletId);
  const category = await assertValidExpenseCategory(userId, input.categoryId);

  const created = await prisma.recurringBill.create({
    data: {
      userId,
      walletId: wallet.id,
      categoryId: category.id,
      title,
      amount: amountCheck.value,
      dueDayOfMonth: parsedDueDay,
      remindDaysBefore,
      isActive: true,
    },
    include: {
      wallet: true,
      category: true,
    },
  });

  return enrichRecurringBill(created);
}

export async function updateRecurringBill(
  userId: string,
  billId: string,
  input: UpdateRecurringBillInput
): Promise<EnrichedRecurringBill> {
  const existing = await prisma.recurringBill.findUnique({
    where: { id: billId },
    include: { wallet: true, category: true },
  });

  if (!existing) {
    throw new RecurringBillServiceError(
      'Recurring bill not found',
      'RECURRING_BILL_NOT_FOUND',
      404
    );
  }
  if (existing.userId !== userId) {
    throw new RecurringBillServiceError(
      'Forbidden: You do not own this recurring bill',
      'FORBIDDEN',
      403
    );
  }

  const updateData: {
    title?: string;
    amount?: number;
    walletId?: string;
    categoryId?: string;
    dueDayOfMonth?: number;
    remindDaysBefore?: number;
    isActive?: boolean;
  } = {};

  if (input.title !== undefined) {
    const title = sanitizeTrimmedText(input.title, 120);
    if (!title) {
      throw new RecurringBillServiceError('Bill title cannot be empty', 'INVALID_TITLE', 400);
    }
    updateData.title = title;
  }

  if (input.amount !== undefined) {
    const amountCheck = validatePositiveAmount(input.amount);
    if (!amountCheck.valid || amountCheck.value === undefined) {
      throw new RecurringBillServiceError(
        amountCheck.error || 'Amount must be greater than 0 with at most 2 decimal places',
        'INVALID_AMOUNT',
        400
      );
    }
    updateData.amount = amountCheck.value;
  }

  if (input.dueDayOfMonth !== undefined) {
    const parsedDueDay = parseStrictIntegerInput(input.dueDayOfMonth);
    if (parsedDueDay === null || !validateDueDayOfMonth(parsedDueDay)) {
      throw new RecurringBillServiceError(
        'Due day of month must be an integer between 1 and 31',
        'INVALID_DUE_DAY',
        400
      );
    }
    updateData.dueDayOfMonth = parsedDueDay;
  }

  if (input.remindDaysBefore !== undefined) {
    const parsedRemind = parseStrictIntegerInput(input.remindDaysBefore);
    if (parsedRemind === null || !validateRemindDaysBefore(parsedRemind)) {
      throw new RecurringBillServiceError(
        'Reminder lead days must be an integer between 0 and 31',
        'INVALID_REMIND_DAYS',
        400
      );
    }
    updateData.remindDaysBefore = parsedRemind;
  }

  if (input.walletId !== undefined) {
    const wallet = await assertValidUserWallet(userId, input.walletId);
    updateData.walletId = wallet.id;
  }

  if (input.categoryId !== undefined) {
    const category = await assertValidExpenseCategory(userId, input.categoryId);
    updateData.categoryId = category.id;
  }

  if (input.isActive !== undefined) {
    if (typeof input.isActive !== 'boolean') {
      throw new RecurringBillServiceError('isActive must be a boolean', 'INVALID_ACTIVE_FLAG', 400);
    }
    updateData.isActive = input.isActive;
  }

  if (Object.keys(updateData).length === 0) {
    throw new RecurringBillServiceError(
      'Provide at least one field to update',
      'NO_UPDATE_FIELDS',
      400
    );
  }

  const updated = await prisma.recurringBill.update({
    where: { id: billId },
    data: updateData,
    include: { wallet: true, category: true },
  });

  return enrichRecurringBill(updated);
}

export async function deleteRecurringBill(userId: string, billId: string) {
  const existing = await prisma.recurringBill.findUnique({ where: { id: billId } });
  if (!existing) {
    throw new RecurringBillServiceError(
      'Recurring bill not found',
      'RECURRING_BILL_NOT_FOUND',
      404
    );
  }
  if (existing.userId !== userId) {
    throw new RecurringBillServiceError(
      'Forbidden: You do not own this recurring bill',
      'FORBIDDEN',
      403
    );
  }

  await prisma.recurringBill.delete({ where: { id: billId } });
  return { id: billId, deleted: true };
}

export async function payRecurringBill(
  userId: string,
  billId: string,
  input: PayRecurringBillInput
) {
  if (!isConfirmedFlag(input.confirmed)) {
    throw new RecurringBillServiceError(
      'Double-check confirmation (confirmed: true) is required before paying a recurring bill',
      'CONFIRMATION_REQUIRED',
      400
    );
  }

  const bill = await prisma.recurringBill.findUnique({
    where: { id: billId },
    include: { wallet: true, category: true },
  });

  if (!bill) {
    throw new RecurringBillServiceError(
      'Recurring bill not found',
      'RECURRING_BILL_NOT_FOUND',
      404
    );
  }
  if (bill.userId !== userId) {
    throw new RecurringBillServiceError(
      'Forbidden: You do not own this recurring bill',
      'FORBIDDEN',
      403
    );
  }
  if (!bill.isActive) {
    throw new RecurringBillServiceError(
      'Paused recurring bills cannot be paid until resumed',
      'BILL_INACTIVE',
      400
    );
  }

  const paymentDate =
    input.transactionDate !== undefined ? parseSafeIsoDate(input.transactionDate) : new Date();
  if (!paymentDate) {
    throw new RecurringBillServiceError(
      'Invalid payment transactionDate format',
      'INVALID_DATE',
      400
    );
  }

  const { periodKey } = extractBangkokDateParts(paymentDate);
  if (bill.lastPaidPeriod === periodKey) {
    throw new RecurringBillServiceError(
      `Recurring bill "${bill.title}" has already been paid for period ${periodKey}`,
      'BILL_ALREADY_PAID_THIS_PERIOD',
      409
    );
  }

  const targetWalletId =
    typeof input.walletId === 'string' && input.walletId.trim() ? input.walletId.trim() : bill.walletId;
  const targetWallet = await assertValidUserWallet(userId, targetWalletId);

  // 1) BR-08 Closed Fiscal Period Guard (F-12)
  await assertFiscalPeriodOpen(
    prisma,
    userId,
    paymentDate,
    (msg, code, status) => new RecurringBillServiceError(msg, code, status)
  );

  // 2) BR-09 PIN-Locked Spending Folder Guard (F-09b)
  if (targetWallet.isLocked) {
    const providedPin = typeof input.pin === 'string' ? input.pin.trim() : '';
    if (!providedPin) {
      throw new RecurringBillServiceError(
        'This spending folder is locked with a PIN. Please enter your PIN to pay this bill (BR-09).',
        'FOLDER_LOCKED_PIN_REQUIRED',
        403
      );
    }
    if (!targetWallet.pinHash || !(await bcrypt.compare(providedPin, targetWallet.pinHash))) {
      throw new RecurringBillServiceError(
        'Invalid PIN for locked spending folder',
        'INVALID_WALLET_PIN',
        403
      );
    }
  }

  const billAmount = roundCurrency(Number(bill.amount));

  // 3) BR-02 Overdraft Pre-Check (reinforced atomically inside prisma.$transaction)
  if (Number(targetWallet.balance) < billAmount) {
    throw new RecurringBillServiceError(
      'Insufficient balance in wallet to pay recurring bill (BR-02)',
      'INSUFFICIENT_BALANCE',
      422
    );
  }

  // 4) F-07 Category Budget Envelope Over-Budget Double-Check Guard
  if (input.overBudgetConfirmed !== true) {
    const overBudget = await checkCategoryOverBudget(
      userId,
      bill.categoryId,
      billAmount,
      paymentDate
    );
    if (overBudget) {
      throw new RecurringBillServiceError(
        `Paying "${bill.title}" exceeds the monthly budget envelope for "${overBudget.categoryName}" by ${overBudget.overByAmount.toFixed(2)} THB. Confirm with overBudgetConfirmed: true to proceed.`,
        'OVER_BUDGET_CONFIRMATION_REQUIRED',
        409,
        overBudget as unknown as Record<string, unknown>
      );
    }
  }

  // 5) Single ACID transaction: lock period + conditional wallet debit + create EXPENSE ledger entry
  return await prisma.$transaction(async (tx) => {
    await assertFiscalPeriodOpen(
      tx,
      userId,
      paymentDate,
      (msg, code, status) => new RecurringBillServiceError(msg, code, status)
    );

    const periodLockResult = await tx.recurringBill.updateMany({
      where: {
        id: bill.id,
        userId,
        isActive: true,
        OR: [{ lastPaidPeriod: null }, { lastPaidPeriod: { not: periodKey } }],
      },
      data: {
        lastPaidPeriod: periodKey,
      },
    });

    if (periodLockResult.count === 0) {
      throw new RecurringBillServiceError(
        `Recurring bill "${bill.title}" has already been paid for period ${periodKey}`,
        'BILL_ALREADY_PAID_THIS_PERIOD',
        409
      );
    }

    const debitResult = await tx.wallet.updateMany({
      where: {
        id: targetWallet.id,
        ownerId: userId,
        isArchived: false,
        balance: { gte: billAmount },
      },
      data: {
        balance: { decrement: billAmount },
      },
    });

    if (debitResult.count === 0) {
      throw new RecurringBillServiceError(
        'Insufficient balance in wallet to pay recurring bill (BR-02)',
        'INSUFFICIENT_BALANCE',
        422
      );
    }

    const createdTx = await tx.transaction.create({
      data: {
        walletId: targetWallet.id,
        categoryId: bill.categoryId,
        createdById: userId,
        type: 'EXPENSE',
        amount: billAmount,
        note: `[Bill] ${bill.title} (${periodKey})`,
        transactionDate: paymentDate,
      },
      include: {
        wallet: true,
        category: true,
      },
    });

    const updatedWallet = await tx.wallet.findUnique({ where: { id: targetWallet.id } });
    const updatedBill = await tx.recurringBill.findUnique({
      where: { id: bill.id },
      include: { wallet: true, category: true },
    });

    return {
      bill: updatedBill ? enrichRecurringBill(updatedBill, paymentDate) : null,
      transaction: sanitizeTransactionWithWallet(createdTx),
      walletBalanceAfter: roundCurrency(Number(updatedWallet?.balance ?? 0)),
    };
  });
}
