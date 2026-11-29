import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { WalletType } from '../lib/types';
import { sanitizeWallet } from '../lib/wallet-serializer';
import { isValidPinFormat } from '../lib/wallet-pin-helpers';

const ALLOWED_WALLET_TYPES: WalletType[] = ['CASH', 'BANK', 'EWALLET', 'POCKET'];

export class ServiceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface CreateWalletInput {
  name: string;
  walletType?: string;
  color?: string;
  icon?: string;
  initialBalance?: number;
}

/**
 * Lists wallets owned by the user and computes total active balance.
 */
export async function listUserWallets(userId: string, includeArchived = false) {
  const wallets = await prisma.wallet.findMany({
    where: {
      ownerId: userId,
      ...(includeArchived ? {} : { isArchived: false }),
    },
    orderBy: { createdAt: 'asc' },
  });

  const totalBalance = wallets
    .filter((w) => !w.isArchived)
    .reduce((sum, w) => sum + Number(w.balance), 0);

  return {
    wallets: wallets.map((w) => sanitizeWallet(w)),
    totalBalance: Number(totalBalance.toFixed(2)),
  };
}

/**
 * Creates a new custom expense folder/wallet after validating initial balance >= 0.
 */
export async function createUserWallet(userId: string, input: CreateWalletInput) {
  const trimmedName = input.name?.trim();
  if (!trimmedName) {
    throw new ServiceError('Folder name is required', 400, 'INVALID_WALLET_NAME');
  }

  const rawBalance = input.initialBalance ?? 0;
  const numericBalance = Number(rawBalance);
  if (!Number.isFinite(numericBalance) || numericBalance < 0) {
    throw new ServiceError(
      'Initial balance must be greater than or equal to 0.00',
      400,
      'INVALID_INITIAL_BALANCE'
    );
  }

  const walletType = (input.walletType || 'CASH').toUpperCase() as WalletType;
  if (!ALLOWED_WALLET_TYPES.includes(walletType)) {
    throw new ServiceError('Invalid wallet type', 400, 'INVALID_WALLET_TYPE');
  }

  const created = await prisma.wallet.create({
    data: {
      ownerId: userId,
      name: trimmedName,
      walletType,
      color: input.color || '#ec4899',
      icon: input.icon || 'wallet',
      balance: Number(numericBalance.toFixed(2)),
      isArchived: false,
    },
  });

  return sanitizeWallet(created);
}

/**
 * Fetches transactions for a specific wallet, enforcing strict owner-only access.
 */
export async function getWalletTransactions(userId: string, walletId: string) {
  const wallet = await prisma.wallet.findUnique({ where: { id: walletId } });
  if (!wallet) {
    throw new ServiceError('Wallet not found', 404, 'WALLET_NOT_FOUND');
  }
  if (wallet.ownerId !== userId) {
    throw new ServiceError('Forbidden: You do not own this wallet', 403, 'FORBIDDEN');
  }

  return prisma.transaction.findMany({
    where: { walletId },
    include: { category: true },
    orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
  });
}

/**
 * Archives a wallet (soft-hide) only when confirmed: true is explicitly supplied (BR-06).
 */
export async function archiveUserWallet(userId: string, walletId: string, confirmed?: boolean) {
  if (confirmed !== true) {
    throw new ServiceError(
      'Double-check confirmation is required to archive this folder',
      400,
      'CONFIRMATION_REQUIRED'
    );
  }

  const wallet = await prisma.wallet.findUnique({ where: { id: walletId } });
  if (!wallet) {
    throw new ServiceError('Wallet not found', 404, 'WALLET_NOT_FOUND');
  }
  if (wallet.ownerId !== userId) {
    throw new ServiceError('Forbidden: You do not own this wallet', 403, 'FORBIDDEN');
  }

  const updated = await prisma.wallet.update({
    where: { id: walletId },
    data: { isArchived: true },
  });

  return sanitizeWallet(updated);
}

/**
 * Locks a wallet with a 4-6 digit numeric PIN hashed using bcrypt (BR-09 / AC-22).
 * Never exposes `pinHash` in the returned payload.
 */
export async function setWalletPin(
  userId: string,
  walletId: string,
  pin: unknown,
  currentPin?: string
) {
  if (!isValidPinFormat(pin)) {
    throw new ServiceError('PIN must be 4 to 6 numeric digits', 400, 'INVALID_PIN_FORMAT');
  }

  const wallet = await prisma.wallet.findUnique({ where: { id: walletId } });
  if (!wallet) {
    throw new ServiceError('Wallet not found', 404, 'WALLET_NOT_FOUND');
  }
  if (wallet.ownerId !== userId) {
    throw new ServiceError('Forbidden: You do not own this wallet', 403, 'FORBIDDEN');
  }
  if (wallet.isArchived) {
    throw new ServiceError('Cannot configure PIN on an archived wallet', 400, 'WALLET_ARCHIVED');
  }

  if (wallet.pinHash && wallet.isLocked) {
    if (!currentPin || typeof currentPin !== 'string' || !(await bcrypt.compare(currentPin, wallet.pinHash))) {
      throw new ServiceError('Invalid current folder PIN', 403, 'INVALID_WALLET_PIN');
    }
  }

  const pinHash = await bcrypt.hash(pin, 10);
  const updated = await prisma.wallet.update({
    where: { id: walletId },
    data: { isLocked: true, pinHash },
  });

  return sanitizeWallet(updated);
}

/**
 * Unlocks a PIN-locked wallet after verifying the current bcrypt PIN hash (BR-09 / AC-22).
 */
export async function unlockWalletPin(userId: string, walletId: string, pin: unknown) {
  const wallet = await prisma.wallet.findUnique({ where: { id: walletId } });
  if (!wallet) {
    throw new ServiceError('Wallet not found', 404, 'WALLET_NOT_FOUND');
  }
  if (wallet.ownerId !== userId) {
    throw new ServiceError('Forbidden: You do not own this wallet', 403, 'FORBIDDEN');
  }
  if (!wallet.isLocked) {
    throw new ServiceError('Folder is not currently PIN-locked', 400, 'WALLET_NOT_LOCKED');
  }
  if (typeof pin !== 'string' || !wallet.pinHash || !(await bcrypt.compare(pin, wallet.pinHash))) {
    throw new ServiceError('Invalid folder PIN provided', 403, 'INVALID_WALLET_PIN');
  }

  const updated = await prisma.wallet.update({
    where: { id: walletId },
    data: { isLocked: false },
  });

  return sanitizeWallet(updated);
}

/**
 * Atomically archives multiple owned active wallets with all-or-nothing ownership validation (BR-10 / AC-23).
 */
export async function batchArchiveUserWallets(
  userId: string,
  walletIds: unknown,
  confirmed?: boolean
) {
  if (confirmed !== true) {
    throw new ServiceError(
      'Double-check confirmation is required to batch archive folders',
      400,
      'CONFIRMATION_REQUIRED'
    );
  }

  if (
    !Array.isArray(walletIds) ||
    walletIds.length === 0 ||
    !walletIds.every((id) => typeof id === 'string' && id.trim().length > 0)
  ) {
    throw new ServiceError('walletIds must be a non-empty array of wallet IDs', 400, 'INVALID_WALLET_IDS');
  }

  const uniqueIds = Array.from(new Set(walletIds.map((id) => id.trim())));
  if (uniqueIds.length !== walletIds.length) {
    throw new ServiceError('Duplicate wallet IDs are not allowed in batch archive', 400, 'INVALID_WALLET_IDS');
  }

  return await prisma.$transaction(async (tx) => {
    const targetWallets = await tx.wallet.findMany({
      where: { id: { in: uniqueIds } },
    });

    if (targetWallets.length !== uniqueIds.length) {
      throw new ServiceError('One or more selected wallets were not found', 404, 'WALLET_NOT_FOUND');
    }

    if (targetWallets.some((w) => w.ownerId !== userId)) {
      throw new ServiceError(
        'Forbidden: All selected wallets must belong to the authenticated user',
        403,
        'FORBIDDEN'
      );
    }

    if (targetWallets.some((w) => w.isArchived)) {
      throw new ServiceError(
        'One or more selected wallets are already archived',
        409,
        'WALLET_ALREADY_ARCHIVED'
      );
    }

    await tx.wallet.updateMany({
      where: {
        id: { in: uniqueIds },
        ownerId: userId,
        isArchived: false,
      },
      data: { isArchived: true },
    });

    const archivedWallets = await tx.wallet.findMany({
      where: { id: { in: uniqueIds } },
      orderBy: { createdAt: 'asc' },
    });

    const totalArchivedBalance = Number(
      archivedWallets.reduce((sum, w) => sum + Number(w.balance), 0).toFixed(2)
    );

    return {
      archivedCount: archivedWallets.length,
      totalArchivedBalance,
      wallets: archivedWallets.map((w) => sanitizeWallet(w)),
    };
  });
}

/**
 * Restores an archived wallet back to active status while preserving its existing PIN lock state (BR-10 / AC-24).
 */
export async function unarchiveUserWallet(userId: string, walletId: string, confirmed?: boolean) {
  if (confirmed !== true) {
    throw new ServiceError(
      'Double-check confirmation is required to restore this archived folder',
      400,
      'CONFIRMATION_REQUIRED'
    );
  }

  const wallet = await prisma.wallet.findUnique({ where: { id: walletId } });
  if (!wallet) {
    throw new ServiceError('Wallet not found', 404, 'WALLET_NOT_FOUND');
  }
  if (wallet.ownerId !== userId) {
    throw new ServiceError('Forbidden: You do not own this wallet', 403, 'FORBIDDEN');
  }
  if (!wallet.isArchived) {
    throw new ServiceError('Folder is already active', 409, 'WALLET_NOT_ARCHIVED');
  }

  // Explicitly update ONLY isArchived so existing isLocked / pinHash cannot be bypassed via archive->unarchive
  const updated = await prisma.wallet.update({
    where: { id: walletId },
    data: { isArchived: false },
  });

  return sanitizeWallet(updated);
}
