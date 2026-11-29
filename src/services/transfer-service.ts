import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { sanitizeWallet, sanitizeTransactionWithWallet } from '../lib/wallet-serializer';
import { assertFiscalPeriodOpen } from '../lib/fiscal-policy';

export class TransferServiceError extends Error {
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
    this.name = 'TransferServiceError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface CreateTransferInput {
  fromWalletId: string;
  toWalletId: string;
  amount: number;
  note?: string | null;
  transactionDate?: Date | string;
  pin?: string;
}

function hasValidTwoDecimalPrecision(value: number): boolean {
  return Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
}

/**
 * Executes an atomic inter-wallet transfer between two active wallets owned by the same user (F-08 / BR-07).
 * Enforces BR-01 precision, BR-02 concurrent overdraft protection, BR-03 ownership isolation,
 * BR-06 archive guard, and BR-09 PIN lock on the source folder.
 */
export async function createInterWalletTransfer(userId: string, input: CreateTransferInput) {
  const { fromWalletId, toWalletId, amount, note, transactionDate, pin } = input;

  if (!fromWalletId || !toWalletId || typeof fromWalletId !== 'string' || typeof toWalletId !== 'string') {
    throw new TransferServiceError(
      'Both source and target wallets are required',
      'INVALID_WALLET_IDS',
      400
    );
  }

  if (fromWalletId === toWalletId) {
    throw new TransferServiceError(
      'Source and target wallets must be different',
      'SAME_WALLET_TRANSFER',
      400
    );
  }

  if (
    typeof amount !== 'number' ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !hasValidTwoDecimalPrecision(amount)
  ) {
    throw new TransferServiceError(
      'Transfer amount must be greater than zero with at most 2 decimal places',
      'INVALID_AMOUNT',
      400
    );
  }

  const roundedAmount = Number(amount.toFixed(2));
  const finalDate = transactionDate ? new Date(transactionDate) : new Date();
  if (Number.isNaN(finalDate.getTime())) {
    throw new TransferServiceError('Invalid transaction date', 'INVALID_DATE', 400);
  }

  const [fromWallet, toWallet] = await Promise.all([
    prisma.wallet.findUnique({ where: { id: fromWalletId } }),
    prisma.wallet.findUnique({ where: { id: toWalletId } }),
  ]);

  if (!fromWallet || !toWallet) {
    throw new TransferServiceError('Wallet not found', 'WALLET_NOT_FOUND', 404);
  }

  // BR-03: Ownership isolation on BOTH wallets
  if (fromWallet.ownerId !== userId || toWallet.ownerId !== userId) {
    throw new TransferServiceError(
      'Forbidden: You must own both source and target wallets',
      'FORBIDDEN',
      403
    );
  }

  // BR-06: Archived wallets cannot participate in transfers
  if (fromWallet.isArchived || toWallet.isArchived) {
    throw new TransferServiceError(
      'Cannot transfer funds involving an archived wallet',
      'WALLET_ARCHIVED',
      400
    );
  }

  // BR-08 (F-12): Closed Fiscal Period Immutability Guard
  await assertFiscalPeriodOpen(
    prisma,
    userId,
    finalDate,
    (msg, code, status) => new TransferServiceError(msg, code, status)
  );

  // BR-09: Folder PIN Spending Lock Guard on source wallet outflow
  if (fromWallet.isLocked) {
    if (!pin || typeof pin !== 'string' || pin.trim().length === 0) {
      throw new TransferServiceError(
        'Source folder is PIN-locked. Please provide a valid PIN to transfer out.',
        'FOLDER_LOCKED_PIN_REQUIRED',
        403
      );
    }
    if (!fromWallet.pinHash || !(await bcrypt.compare(pin, fromWallet.pinHash))) {
      throw new TransferServiceError(
        'Invalid folder PIN provided',
        'INVALID_WALLET_PIN',
        403
      );
    }
  }

  const transferGroupId = crypto.randomUUID();
  const trimmedNote = note?.trim() || null;

  return await prisma.$transaction(async (tx) => {
    // BR-02: Atomic conditional debit prevents race-condition overdraft under concurrency
    const debitResult = await tx.wallet.updateMany({
      where: {
        id: fromWalletId,
        ownerId: userId,
        isArchived: false,
        balance: { gte: roundedAmount },
      },
      data: {
        balance: { decrement: roundedAmount },
      },
    });

    if (debitResult.count === 0) {
      throw new TransferServiceError(
        'Insufficient balance in source wallet',
        'INSUFFICIENT_BALANCE',
        422
      );
    }

    const updatedToWallet = await tx.wallet.update({
      where: { id: toWalletId },
      data: {
        balance: { increment: roundedAmount },
      },
    });

    const updatedFromWallet = await tx.wallet.findUnique({
      where: { id: fromWalletId },
    });

    const outboundTx = await tx.transaction.create({
      data: {
        walletId: fromWalletId,
        targetWalletId: toWalletId,
        transferGroupId,
        categoryId: null,
        createdById: userId,
        type: 'TRANSFER_OUT',
        amount: roundedAmount,
        note: trimmedNote,
        transactionDate: finalDate,
      },
    });

    const inboundTx = await tx.transaction.create({
      data: {
        walletId: toWalletId,
        targetWalletId: fromWalletId,
        transferGroupId,
        categoryId: null,
        createdById: userId,
        type: 'TRANSFER_IN',
        amount: roundedAmount,
        note: trimmedNote,
        transactionDate: finalDate,
      },
    });

    const safeFrom = sanitizeWallet(updatedFromWallet ?? fromWallet);
    const safeTo = sanitizeWallet(updatedToWallet);

    return {
      transferGroupId,
      amount: roundedAmount,
      note: trimmedNote,
      transactionDate: finalDate.toISOString(),
      fromWallet: {
        ...safeFrom,
        balanceAfter: Number(safeFrom.balance.toFixed(2)),
      },
      toWallet: {
        ...safeTo,
        balanceAfter: Number(safeTo.balance.toFixed(2)),
      },
      outboundTransactionId: outboundTx.id,
      inboundTransactionId: inboundTx.id,
    };
  });
}

/**
 * Lists inter-wallet transfer history (TRANSFER_OUT legs) for the authenticated user.
 */
export async function listUserTransfers(userId: string) {
  const transfers = await prisma.transaction.findMany({
    where: {
      createdById: userId,
      type: 'TRANSFER_OUT',
      isCancelled: false,
    },
    include: {
      wallet: true,
      targetWallet: true,
    },
    orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
  });

  return {
    transfers: transfers.map((t) => sanitizeTransactionWithWallet(t)),
    totalCount: transfers.length,
  };
}
