import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { sanitizeWallet } from '../lib/wallet-serializer';
import { assertFiscalPeriodOpen } from '../lib/fiscal-policy';
import {
  computeSavingsJarPredictor,
  SavingsJarPredictorMetrics,
} from '../lib/savings-jar-helpers';

export class SavingsJarServiceError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'SavingsJarServiceError';
    this.code = code;
    this.status = status;
  }
}

export interface SavingsJarWithPredictor extends SavingsJarPredictorMetrics {
  id: string;
  userId: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string | null;
  isCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSavingsJarInput {
  name: string;
  targetAmount: number;
  targetDate?: string | Date | null;
}

export interface UpdateSavingsJarInput {
  name?: string;
  targetAmount?: number;
  targetDate?: string | Date | null;
}

export interface AllocateToJarInput {
  walletId: string;
  amount: number;
  note?: string | null;
  transactionDate?: string | Date;
  pin?: string;
}

function hasValidTwoDecimals(val: number): boolean {
  return Math.abs(Math.round(val * 100) - val * 100) < 1e-6;
}

function validatePositiveMoney(raw: unknown, code: string, label: string): number {
  const num = Number(raw);
  if (typeof raw === 'boolean' || !Number.isFinite(num) || num <= 0 || !hasValidTwoDecimals(num)) {
    throw new SavingsJarServiceError(
      `${label} must be greater than zero with at most 2 decimal places`,
      code,
      400
    );
  }
  return Number(num.toFixed(2));
}

function parseOptionalTargetDate(raw: unknown): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const parsed = new Date(String(raw));
  if (Number.isNaN(parsed.getTime())) {
    throw new SavingsJarServiceError('Invalid target date format', 'INVALID_TARGET_DATE', 400);
  }
  return parsed;
}

function serializeJar(jar: {
  id: string;
  userId: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: Date | null;
  isCompleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}): SavingsJarWithPredictor {
  const metrics = computeSavingsJarPredictor({
    targetAmount: jar.targetAmount,
    currentAmount: jar.currentAmount,
    createdAt: jar.createdAt,
    targetDate: jar.targetDate,
  });

  return {
    id: jar.id,
    userId: jar.userId,
    name: jar.name,
    targetAmount: Number(jar.targetAmount.toFixed(2)),
    currentAmount: Number(jar.currentAmount.toFixed(2)),
    targetDate: jar.targetDate ? jar.targetDate.toISOString() : null,
    isCompleted: jar.isCompleted,
    createdAt: jar.createdAt.toISOString(),
    updatedAt: jar.updatedAt.toISOString(),
    ...metrics,
  };
}

export async function listUserSavingsJars(userId: string) {
  const jars = await prisma.savingsJar.findMany({
    where: { userId },
    orderBy: [{ isCompleted: 'asc' }, { createdAt: 'asc' }],
  });

  const serialized = jars.map(serializeJar);
  const totalSaved = Number(
    serialized.reduce((sum, j) => sum + j.currentAmount, 0).toFixed(2)
  );
  const totalTarget = Number(
    serialized.reduce((sum, j) => sum + j.targetAmount, 0).toFixed(2)
  );

  return {
    jars: serialized,
    totalCount: serialized.length,
    totalSaved,
    totalTarget,
  };
}

export async function createUserSavingsJar(
  userId: string,
  input: CreateSavingsJarInput
): Promise<SavingsJarWithPredictor> {
  const trimmedName = typeof input.name === 'string' ? input.name.trim() : '';
  if (!trimmedName) {
    throw new SavingsJarServiceError('Savings jar name is required', 'INVALID_JAR_NAME', 400);
  }

  const targetAmount = validatePositiveMoney(
    input.targetAmount,
    'INVALID_TARGET_AMOUNT',
    'Target amount'
  );
  const targetDate = parseOptionalTargetDate(input.targetDate);

  const created = await prisma.savingsJar.create({
    data: {
      userId,
      name: trimmedName,
      targetAmount,
      currentAmount: 0,
      targetDate: targetDate ?? null,
      isCompleted: false,
    },
  });

  return serializeJar(created);
}

export async function updateUserSavingsJar(
  userId: string,
  jarId: string,
  input: UpdateSavingsJarInput
): Promise<SavingsJarWithPredictor> {
  const existing = await prisma.savingsJar.findUnique({ where: { id: jarId } });
  if (!existing) {
    throw new SavingsJarServiceError('Savings jar not found', 'JAR_NOT_FOUND', 404);
  }
  if (existing.userId !== userId) {
    throw new SavingsJarServiceError('Forbidden: You do not own this savings jar', 'FORBIDDEN', 403);
  }

  const updateData: {
    name?: string;
    targetAmount?: number;
    targetDate?: Date | null;
    isCompleted?: boolean;
  } = {};

  if (input.name !== undefined) {
    const trimmed = typeof input.name === 'string' ? input.name.trim() : '';
    if (!trimmed) {
      throw new SavingsJarServiceError('Savings jar name is required', 'INVALID_JAR_NAME', 400);
    }
    updateData.name = trimmed;
  }

  if (input.targetAmount !== undefined) {
    const nextTarget = validatePositiveMoney(
      input.targetAmount,
      'INVALID_TARGET_AMOUNT',
      'Target amount'
    );
    updateData.targetAmount = nextTarget;
    updateData.isCompleted = existing.currentAmount >= nextTarget;
  }

  if (input.targetDate !== undefined) {
    updateData.targetDate = parseOptionalTargetDate(input.targetDate) ?? null;
  }

  if (Object.keys(updateData).length === 0) {
    throw new SavingsJarServiceError('No valid fields provided to update', 'BAD_REQUEST', 400);
  }

  const updated = await prisma.savingsJar.update({
    where: { id: jarId },
    data: updateData,
  });

  return serializeJar(updated);
}

/**
 * Deletes a savings jar. Per PR #60 review contract: if currentAmount > 0, requires confirmed: true.
 * Preserves historical SAVINGS_ALLOCATION ledger rows via Prisma onDelete: SetNull on Transaction.savingsJarId.
 */
export async function deleteUserSavingsJar(
  userId: string,
  jarId: string,
  confirmed?: boolean
) {
  const existing = await prisma.savingsJar.findUnique({ where: { id: jarId } });
  if (!existing) {
    throw new SavingsJarServiceError('Savings jar not found', 'JAR_NOT_FOUND', 404);
  }
  if (existing.userId !== userId) {
    throw new SavingsJarServiceError('Forbidden: You do not own this savings jar', 'FORBIDDEN', 403);
  }

  if (existing.currentAmount > 0 && confirmed !== true) {
    throw new SavingsJarServiceError(
      'Double-check confirmation is required to delete a savings jar with saved funds',
      'CONFIRMATION_REQUIRED',
      400
    );
  }

  await prisma.savingsJar.delete({ where: { id: jarId } });
  return { id: jarId, deleted: true };
}

/**
 * Atomically allocates funds from an active owned wallet into an owned SavingsJar (F-09a / AC-20 / BR-07).
 * Enforces BR-02 concurrent overdraft protection, BR-03 ownership isolation, BR-06 archive guard, and BR-09 PIN lock.
 */
export async function allocateToSavingsJar(
  userId: string,
  jarId: string,
  input: AllocateToJarInput
) {
  const { walletId, amount, note, transactionDate, pin } = input;

  if (!walletId || typeof walletId !== 'string') {
    throw new SavingsJarServiceError('Source wallet is required', 'INVALID_WALLET_ID', 400);
  }

  const roundedAmount = validatePositiveMoney(amount, 'INVALID_AMOUNT', 'Allocation amount');
  const finalDate = transactionDate ? new Date(transactionDate) : new Date();
  if (Number.isNaN(finalDate.getTime())) {
    throw new SavingsJarServiceError('Invalid transaction date', 'INVALID_DATE', 400);
  }

  const [jar, wallet] = await Promise.all([
    prisma.savingsJar.findUnique({ where: { id: jarId } }),
    prisma.wallet.findUnique({ where: { id: walletId } }),
  ]);

  if (!jar) {
    throw new SavingsJarServiceError('Savings jar not found', 'JAR_NOT_FOUND', 404);
  }
  if (!wallet) {
    throw new SavingsJarServiceError('Wallet not found', 'WALLET_NOT_FOUND', 404);
  }

  // BR-03: Must own BOTH the jar and the source wallet
  if (jar.userId !== userId || wallet.ownerId !== userId) {
    throw new SavingsJarServiceError(
      'Forbidden: You must own both the savings jar and the source wallet',
      'FORBIDDEN',
      403
    );
  }

  // BR-06: Cannot allocate from an archived wallet
  if (wallet.isArchived) {
    throw new SavingsJarServiceError(
      'Cannot allocate funds from an archived wallet',
      'WALLET_ARCHIVED',
      400
    );
  }

  // BR-08 (F-12): Closed Fiscal Period Immutability Guard
  await assertFiscalPeriodOpen(
    prisma,
    userId,
    finalDate,
    (msg, code, status) => new SavingsJarServiceError(msg, code, status)
  );

  // BR-09: Folder PIN Spending Lock Guard on source wallet
  if (wallet.isLocked) {
    if (!pin || typeof pin !== 'string' || pin.trim().length === 0) {
      throw new SavingsJarServiceError(
        'Source folder is PIN-locked. Please provide a valid PIN to allocate funds.',
        'FOLDER_LOCKED_PIN_REQUIRED',
        403
      );
    }
    if (!wallet.pinHash || !(await bcrypt.compare(pin, wallet.pinHash))) {
      throw new SavingsJarServiceError('Invalid folder PIN provided', 'INVALID_WALLET_PIN', 403);
    }
  }

  const trimmedNote = note?.trim() || `Savings allocation: ${jar.name}`;

  return await prisma.$transaction(async (tx) => {
    // BR-02: Conditional atomic debit prevents concurrent overdraft
    const debitResult = await tx.wallet.updateMany({
      where: {
        id: walletId,
        ownerId: userId,
        isArchived: false,
        balance: { gte: roundedAmount },
      },
      data: {
        balance: { decrement: roundedAmount },
      },
    });

    if (debitResult.count === 0) {
      throw new SavingsJarServiceError(
        'Insufficient balance in wallet',
        'INSUFFICIENT_BALANCE',
        422
      );
    }

    const incrementedJar = await tx.savingsJar.update({
      where: { id: jarId },
      data: {
        currentAmount: { increment: roundedAmount },
      },
    });

    const finalJar =
      incrementedJar.currentAmount >= incrementedJar.targetAmount && !incrementedJar.isCompleted
        ? await tx.savingsJar.update({
            where: { id: jarId },
            data: { isCompleted: true },
          })
        : incrementedJar;

    const ledgerTx = await tx.transaction.create({
      data: {
        walletId,
        savingsJarId: jarId,
        categoryId: null,
        createdById: userId,
        type: 'SAVINGS_ALLOCATION',
        amount: roundedAmount,
        note: trimmedNote,
        transactionDate: finalDate,
      },
    });

    const updatedWallet = await tx.wallet.findUnique({ where: { id: walletId } });
    const safeWallet = sanitizeWallet(updatedWallet ?? wallet);

    return {
      jar: serializeJar(finalJar),
      wallet: safeWallet,
      walletBalanceAfter: Number(safeWallet.balance.toFixed(2)),
      transactionId: ledgerTx.id,
    };
  });
}
