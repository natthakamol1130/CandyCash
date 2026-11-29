import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { isWithin7Days } from '../lib/lifecycle-policy';
import { isSingleLegProtectedType } from '../lib/dashboard-helpers';
import { sanitizeTransactionWithWallet } from '../lib/wallet-serializer';
import { assertFiscalPeriodOpen } from '../lib/fiscal-policy';
import { checkCategoryOverBudget } from './envelope-service';

async function assertWalletPinIfLocked(
  wallet: { isLocked?: boolean | null; pinHash?: string | null },
  pin?: string
) {
  if (!wallet.isLocked) return;
  if (!pin || typeof pin !== 'string' || pin.trim().length === 0) {
    throw new TransactionServiceError(
      'Folder is PIN-locked. Please provide a valid PIN to continue.',
      'FOLDER_LOCKED_PIN_REQUIRED',
      403
    );
  }
  if (!wallet.pinHash || !(await bcrypt.compare(pin, wallet.pinHash))) {
    throw new TransactionServiceError(
      'Invalid folder PIN provided',
      'INVALID_WALLET_PIN',
      403
    );
  }
}

export class TransactionServiceError extends Error {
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
    this.name = 'TransactionServiceError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface CreateTransactionInput {
  walletId: string;
  categoryId?: string | null;
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  note?: string | null;
  transactionDate?: Date | string;
  overBudgetConfirmed?: boolean;
  pin?: string;
}

export interface TransactionFilterInput {
  walletId?: string;
  categoryId?: string;
  type?: 'INCOME' | 'EXPENSE' | 'TRANSFER_OUT' | 'TRANSFER_IN' | 'SAVINGS_ALLOCATION';
  search?: string;
  startDate?: string;
  endDate?: string;
}

export async function createTransaction(userId: string, input: CreateTransactionInput) {
  const { walletId, categoryId, type, amount, note, transactionDate, overBudgetConfirmed, pin } = input;

  // Validation: Amount must be positive number
  if (typeof amount !== 'number' || isNaN(amount) || amount <= 0) {
    throw new TransactionServiceError('Amount must be greater than zero', 'INVALID_AMOUNT', 400);
  }

  // Validation: Transaction type
  if (type !== 'INCOME' && type !== 'EXPENSE') {
    throw new TransactionServiceError('Transaction type must be INCOME or EXPENSE', 'INVALID_TYPE', 400);
  }

  // Verify wallet existence and ownership
  const wallet = await prisma.wallet.findUnique({
    where: { id: walletId },
  });

  if (!wallet) {
    throw new TransactionServiceError('Wallet not found', 'WALLET_NOT_FOUND', 404);
  }

  if (wallet.ownerId !== userId) {
    throw new TransactionServiceError('Forbidden: Access denied to wallet', 'FORBIDDEN', 403);
  }

  if (wallet.isArchived) {
    throw new TransactionServiceError('Cannot record transaction into an archived wallet', 'WALLET_ARCHIVED', 400);
  }

  // Category Validation (BR-01 / TEST-07): Check category type matches transaction type
  if (categoryId) {
    const category = await prisma.category.findUnique({
      where: { id: categoryId },
    });

    if (!category) {
      throw new TransactionServiceError('Category not found', 'CATEGORY_NOT_FOUND', 404);
    }

    if (!category.isSystem && category.createdById !== userId) {
      throw new TransactionServiceError('Forbidden: Access denied to category', 'FORBIDDEN', 403);
    }

    if (category.type !== type) {
      throw new TransactionServiceError(
        `Category type (${category.type}) does not match transaction type (${type})`,
        'CATEGORY_TYPE_MISMATCH',
        422
      );
    }
  }

  const finalDate = transactionDate ? new Date(transactionDate) : new Date();

  // BR-08 (F-12): Closed Fiscal Period Immutability Guard
  await assertFiscalPeriodOpen(
    prisma,
    userId,
    finalDate,
    (msg, code, status) => new TransactionServiceError(msg, code, status)
  );

  // BR-09: Folder PIN Spending Lock Guard on EXPENSE outflows (INCOME inflows remain permitted)
  if (type === 'EXPENSE') {
    await assertWalletPinIfLocked(wallet, pin);
  }

  // BR-02 Overdraft Pre-Check: always enforce hard stop before over-budget confirmation (AC-17)
  if (type === 'EXPENSE' && wallet.balance < amount) {
    throw new TransactionServiceError(
      'Insufficient balance in wallet',
      'INSUFFICIENT_BALANCE',
      422
    );
  }

  // F-07 Double-Check Over-Budget Guardrail (AC-17): prompt user when category monthly limit is exceeded
  if (type === 'EXPENSE' && categoryId && overBudgetConfirmed !== true) {
    const overBudgetDetails = await checkCategoryOverBudget(userId, categoryId, amount, finalDate);
    if (overBudgetDetails) {
      throw new TransactionServiceError(
        'This expense exceeds your monthly budget envelope for this category. Confirm to proceed.',
        'OVER_BUDGET_CONFIRMATION_REQUIRED',
        409,
        { ...overBudgetDetails }
      );
    }
  }

  // BR-02: Interactive Transaction preventing Race Condition & Overdraft
  return await prisma.$transaction(async (tx) => {
    if (type === 'EXPENSE') {
      // Atomic condition: balance must be >= amount at the exact moment of execution
      const updateResult = await tx.wallet.updateMany({
        where: {
          id: walletId,
          balance: { gte: amount },
        },
        data: {
          balance: { decrement: amount },
        },
      });

      if (updateResult.count === 0) {
        throw new TransactionServiceError(
          'Insufficient balance in wallet',
          'INSUFFICIENT_BALANCE',
          422
        );
      }
    } else {
      await tx.wallet.update({
        where: { id: walletId },
        data: {
          balance: { increment: amount },
        },
      });
    }

    const createdTransaction = await tx.transaction.create({
      data: {
        walletId,
        categoryId: categoryId || null,
        createdById: userId,
        type,
        amount,
        note: note || null,
        transactionDate: finalDate,
      },
      include: {
        category: true,
        wallet: true,
      },
    });

    const updatedWallet = await tx.wallet.findUnique({
      where: { id: walletId },
    });

    return {
      ...sanitizeTransactionWithWallet(createdTransaction),
      walletBalanceAfter: updatedWallet?.balance ?? 0,
    };
  });
}

export async function listUserTransactions(userId: string, filters: TransactionFilterInput = {}) {
  const whereClause: any = {
    createdById: userId,
    isCancelled: false,
  };

  if (filters.walletId) {
    whereClause.walletId = filters.walletId;
  }

  if (filters.categoryId) {
    whereClause.categoryId = filters.categoryId;
  }

  if (filters.type) {
    whereClause.type = filters.type;
  }

  if (filters.startDate || filters.endDate) {
    whereClause.transactionDate = {};
    if (filters.startDate) whereClause.transactionDate.gte = new Date(filters.startDate);
    if (filters.endDate) whereClause.transactionDate.lte = new Date(filters.endDate);
  }

  const rawTransactions = await prisma.transaction.findMany({
    where: whereClause,
    orderBy: { transactionDate: 'desc' },
    include: {
      category: true,
      wallet: true,
      targetWallet: true,
    },
  });

  const keyword = filters.search?.trim().toLowerCase();
  const transactions = keyword
    ? rawTransactions.filter(
        (t) =>
          (t.note || '').toLowerCase().includes(keyword) ||
          (t.category?.name || '').toLowerCase().includes(keyword) ||
          (t.wallet?.name || '').toLowerCase().includes(keyword)
      )
    : rawTransactions;

  const totalIncome = transactions
    .filter((t) => t.type === 'INCOME')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpense = transactions
    .filter((t) => t.type === 'EXPENSE')
    .reduce((sum, t) => sum + t.amount, 0);

  return {
    transactions: transactions.map((t) => sanitizeTransactionWithWallet(t)),
    totalCount: transactions.length,
    totalIncome,
    totalExpense,
    netTotal: totalIncome - totalExpense,
  };
}

/**
 * Moves a posted transaction from its source wallet to another wallet of the same user (BR-04).
 * Requires confirmed: true and atomically checks two-way balance sufficiency.
 */
export async function moveTransaction(
  userId: string,
  transactionId: string,
  targetWalletId: string,
  confirmed?: boolean,
  pin?: string
) {
  if (confirmed !== true) {
    throw new TransactionServiceError(
      'Double-check confirmation is required to move a transaction',
      'CONFIRMATION_REQUIRED',
      400
    );
  }

  if (!targetWalletId) {
    throw new TransactionServiceError('Target wallet is required', 'INVALID_TARGET_WALLET', 400);
  }

  return await prisma.$transaction(async (tx) => {
    const txRecord = await tx.transaction.findUnique({
      where: { id: transactionId },
      include: { wallet: true },
    });

    if (!txRecord) {
      throw new TransactionServiceError('Transaction not found', 'TRANSACTION_NOT_FOUND', 404);
    }

    if (txRecord.createdById !== userId || txRecord.wallet.ownerId !== userId) {
      throw new TransactionServiceError('Forbidden: Access denied to transaction', 'FORBIDDEN', 403);
    }

    if (txRecord.isCancelled) {
      throw new TransactionServiceError(
        'Cannot move a canceled transaction',
        'INVALID_TRANSACTION_STATE',
        409
      );
    }

    // AC-19 / BR-07: Prevent single-leg mutation on paired transfer or savings allocation entries
    if (isSingleLegProtectedType(txRecord.type)) {
      throw new TransactionServiceError(
        'Transfer and savings allocation records cannot be moved as a single leg',
        'TRANSFER_OPERATION_NOT_ALLOWED',
        400
      );
    }

    if (txRecord.walletId === targetWalletId) {
      throw new TransactionServiceError(
        'Target wallet must be different from source wallet',
        'SAME_WALLET_MOVE',
        400
      );
    }

    const targetWallet = await tx.wallet.findUnique({
      where: { id: targetWalletId },
    });

    if (!targetWallet) {
      throw new TransactionServiceError('Target wallet not found', 'WALLET_NOT_FOUND', 404);
    }

    if (targetWallet.ownerId !== userId) {
      throw new TransactionServiceError(
        'Forbidden: Cannot move transaction to another user wallet',
        'FORBIDDEN',
        403
      );
    }

    if (txRecord.wallet.isArchived || targetWallet.isArchived) {
      throw new TransactionServiceError(
        'Cannot move transaction involving an archived wallet',
        'WALLET_ARCHIVED',
        400
      );
    }

    // BR-08 (F-12): Reject moving a transaction dated within a closed fiscal period
    await assertFiscalPeriodOpen(
      tx,
      userId,
      txRecord.transactionDate,
      (msg, code, status) => new TransactionServiceError(msg, code, status)
    );

    if (txRecord.type === 'EXPENSE') {
      // BR-09: Moving an EXPENSE into a PIN-locked target wallet requires a valid PIN
      await assertWalletPinIfLocked(targetWallet, pin);

      // Target wallet B must have >= amount to absorb the expense
      const deductTarget = await tx.wallet.updateMany({
        where: { id: targetWalletId, balance: { gte: txRecord.amount } },
        data: { balance: { decrement: txRecord.amount } },
      });

      if (deductTarget.count === 0) {
        throw new TransactionServiceError(
          'Target wallet does not have sufficient balance to absorb this expense',
          'INSUFFICIENT_TARGET_BALANCE',
          422
        );
      }

      // Refund source wallet A
      await tx.wallet.update({
        where: { id: txRecord.walletId },
        data: { balance: { increment: txRecord.amount } },
      });
    } else if (txRecord.type === 'INCOME') {
      // Source wallet A must have >= amount to deduct the income
      const deductSource = await tx.wallet.updateMany({
        where: { id: txRecord.walletId, balance: { gte: txRecord.amount } },
        data: { balance: { decrement: txRecord.amount } },
      });

      if (deductSource.count === 0) {
        throw new TransactionServiceError(
          'Source wallet does not have sufficient balance to move this income',
          'INSUFFICIENT_SOURCE_BALANCE',
          422
        );
      }

      // Credit target wallet B
      await tx.wallet.update({
        where: { id: targetWalletId },
        data: { balance: { increment: txRecord.amount } },
      });
    }

    const moved = await tx.transaction.update({
      where: { id: transactionId },
      data: { walletId: targetWalletId },
      include: { category: true, wallet: true },
    });

    return sanitizeTransactionWithWallet(moved);
  });
}

/**
 * Cancels a posted transaction into trash (isCancelled: true) with Double-Check (BR-05).
 * Atomically refunds EXPENSE or deducts INCOME (rejecting if balance would go negative).
 */
export async function cancelTransaction(
  userId: string,
  transactionId: string,
  confirmed?: boolean
) {
  if (confirmed !== true) {
    throw new TransactionServiceError(
      'Double-check confirmation is required to cancel a transaction',
      'CONFIRMATION_REQUIRED',
      400
    );
  }

  return await prisma.$transaction(async (tx) => {
    const txRecord = await tx.transaction.findUnique({
      where: { id: transactionId },
      include: { wallet: true },
    });

    if (!txRecord) {
      throw new TransactionServiceError('Transaction not found', 'TRANSACTION_NOT_FOUND', 404);
    }

    if (txRecord.createdById !== userId || txRecord.wallet.ownerId !== userId) {
      throw new TransactionServiceError('Forbidden: Access denied to transaction', 'FORBIDDEN', 403);
    }

    if (txRecord.isCancelled) {
      throw new TransactionServiceError(
        'Transaction is already canceled',
        'INVALID_TRANSACTION_STATE',
        409
      );
    }

    // AC-19 / BR-07: Prevent single-leg cancellation on paired transfer or savings allocation entries
    if (isSingleLegProtectedType(txRecord.type)) {
      throw new TransactionServiceError(
        'Transfer and savings allocation records cannot be cancelled as a single leg',
        'TRANSFER_OPERATION_NOT_ALLOWED',
        400
      );
    }

    // BR-06: Archived-Wallet Cancel Lock
    if (txRecord.wallet.isArchived) {
      throw new TransactionServiceError(
        'Cannot cancel transactions in an archived wallet',
        'WALLET_ARCHIVED',
        400
      );
    }

    // BR-08 (F-12): Reject cancelling a transaction dated within a closed fiscal period
    await assertFiscalPeriodOpen(
      tx,
      userId,
      txRecord.transactionDate,
      (msg, code, status) => new TransactionServiceError(msg, code, status)
    );

    // BR-05a: 7-Day Transaction Cancellation Cutoff Window Guard
    if (!isWithin7Days(txRecord.transactionDate)) {
      throw new TransactionServiceError(
        'Transactions older than 7 days cannot be cancelled',
        'CANCELLATION_WINDOW_EXPIRED',
        422
      );
    }

    if (txRecord.type === 'EXPENSE') {
      await tx.wallet.update({
        where: { id: txRecord.walletId },
        data: { balance: { increment: txRecord.amount } },
      });
    } else if (txRecord.type === 'INCOME') {
      const deductWallet = await tx.wallet.updateMany({
        where: { id: txRecord.walletId, balance: { gte: txRecord.amount } },
        data: { balance: { decrement: txRecord.amount } },
      });

      if (deductWallet.count === 0) {
        throw new TransactionServiceError(
          'Insufficient balance in wallet to cancel this income',
          'INSUFFICIENT_BALANCE_TO_CANCEL',
          422
        );
      }
    }

    const updatedCount = await tx.transaction.updateMany({
      where: { id: transactionId, isCancelled: false },
      data: {
        isCancelled: true,
        cancelledAt: new Date(),
      },
    });

    if (updatedCount.count === 0) {
      throw new TransactionServiceError(
        'Transaction is already canceled',
        'INVALID_TRANSACTION_STATE',
        409
      );
    }

    const canceledRecord = await tx.transaction.findUnique({
      where: { id: transactionId },
      include: { category: true, wallet: true },
    });

    return sanitizeTransactionWithWallet(canceledRecord);
  });
}


export async function listTrashTransactions(userId: string) {
  const trashItems = await prisma.transaction.findMany({
    where: {
      createdById: userId,
      isCancelled: true,
    },
    orderBy: { cancelledAt: 'desc' },
    include: {
      category: true,
      wallet: true,
    },
  });

  const totalCancelledIncome = trashItems
    .filter((t) => t.type === 'INCOME')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalCancelledExpense = trashItems
    .filter((t) => t.type === 'EXPENSE')
    .reduce((sum, t) => sum + t.amount, 0);

  return {
    trashItems: trashItems.map((t) => sanitizeTransactionWithWallet(t)),
    totalCount: trashItems.length,
    totalCancelledIncome,
    totalCancelledExpense,
  };
}

export async function restoreTransaction(
  userId: string,
  transactionId: string,
  confirmed?: boolean,
  pin?: string
) {
  if (!confirmed) {
    throw new TransactionServiceError(
      'Confirmation required to restore transaction',
      'CONFIRMATION_REQUIRED',
      400
    );
  }

  return await prisma.$transaction(async (tx) => {
    const txRecord = await tx.transaction.findUnique({
      where: { id: transactionId },
      include: { wallet: true },
    });

    if (!txRecord) {
      throw new TransactionServiceError('Transaction not found', 'TRANSACTION_NOT_FOUND', 404);
    }

    if (txRecord.createdById !== userId || txRecord.wallet.ownerId !== userId) {
      throw new TransactionServiceError('Forbidden: Access denied to transaction', 'FORBIDDEN', 403);
    }

    if (!txRecord.isCancelled) {
      throw new TransactionServiceError(
        'Transaction is not in cancelled state',
        'TRANSACTION_NOT_CANCELLED',
        400
      );
    }

    // AC-19 / BR-07: Prevent single-leg restoration on paired transfer or savings allocation entries
    if (isSingleLegProtectedType(txRecord.type)) {
      throw new TransactionServiceError(
        'Transfer and savings allocation records cannot be restored as a single leg',
        'TRANSFER_OPERATION_NOT_ALLOWED',
        400
      );
    }

    if (txRecord.wallet.isArchived) {
      throw new TransactionServiceError(
        'Cannot restore transaction into an archived wallet',
        'WALLET_ARCHIVED',
        400
      );
    }

    // BR-08 (F-12): Reject restoring a transaction dated within a closed fiscal period
    await assertFiscalPeriodOpen(
      tx,
      userId,
      txRecord.transactionDate,
      (msg, code, status) => new TransactionServiceError(msg, code, status)
    );

    // BR-05b: 7-Day Trash Restore Cutoff Window Guard
    if (txRecord.cancelledAt && !isWithin7Days(txRecord.cancelledAt)) {
      throw new TransactionServiceError(
        'Transactions cancelled more than 7 days ago cannot be restored',
        'RESTORE_WINDOW_EXPIRED',
        422
      );
    }

    if (txRecord.type === 'EXPENSE') {
      // BR-09: Restoring an EXPENSE into a PIN-locked wallet requires a valid PIN
      await assertWalletPinIfLocked(txRecord.wallet, pin);

      // Re-deduct balance with overdraft protection (BR-05)
      const deductWallet = await tx.wallet.updateMany({
        where: { id: txRecord.walletId, balance: { gte: txRecord.amount } },
        data: { balance: { decrement: txRecord.amount } },
      });

      if (deductWallet.count === 0) {
        throw new TransactionServiceError(
          'Insufficient balance in wallet to restore this expense',
          'INSUFFICIENT_BALANCE_TO_RESTORE',
          422
        );
      }
    } else if (txRecord.type === 'INCOME') {
      // Re-credit balance
      await tx.wallet.update({
        where: { id: txRecord.walletId },
        data: { balance: { increment: txRecord.amount } },
      });
    }

    const updated = await tx.transaction.update({
      where: { id: transactionId },
      data: {
        isCancelled: false,
        cancelledAt: null,
      },
      include: { category: true, wallet: true },
    });

    const updatedWallet = await tx.wallet.findUnique({
      where: { id: txRecord.walletId },
    });

    return {
      ...sanitizeTransactionWithWallet(updated),
      walletBalanceAfter: updatedWallet?.balance ?? 0,
    };
  });
}
