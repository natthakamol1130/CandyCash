import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

interface MockWallet {
  id: string;
  ownerId: string;
  name: string;
  balance: number;
  isArchived: boolean;
}

interface MockTransaction {
  id: string;
  walletId: string;
  createdById: string;
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  note: string | null;
  transactionDate: Date;
  isCancelled: boolean;
  cancelledAt: Date | null;
  wallet: MockWallet;
}

const mockWallets: MockWallet[] = [];
const mockTransactions: MockTransaction[] = [];
let currentUserId = 'u7-1111-1111-1111-111111111111';

vi.mock('@/lib/prisma', () => {
  const mockPrisma = {
    $transaction: vi.fn(async (cb: (tx: unknown) => unknown) => {
      return await cb(mockPrisma);
    }),
    wallet: {
      findUnique: vi.fn(async (args: { where: { id: string } }) => {
        return mockWallets.find((w) => w.id === args.where.id) || null;
      }),
      update: vi.fn(async (args: { where: { id: string }; data: { balance?: { increment?: number; decrement?: number } } }) => {
        const w = mockWallets.find((item) => item.id === args.where.id);
        if (!w) throw new Error('Wallet not found');
        if (args.data.balance?.increment) w.balance += args.data.balance.increment;
        if (args.data.balance?.decrement) w.balance -= args.data.balance.decrement;
        return { ...w };
      }),
      updateMany: vi.fn(async (args: { where: { id: string; balance?: { gte?: number } }; data: { balance?: { decrement?: number } } }) => {
        const w = mockWallets.find((item) => item.id === args.where.id);
        if (!w) return { count: 0 };
        if (args.where.balance?.gte !== undefined && w.balance < args.where.balance.gte) {
          return { count: 0 };
        }
        if (args.data.balance?.decrement) {
          w.balance -= args.data.balance.decrement;
        }
        return { count: 1 };
      }),
    },
    transaction: {
      findUnique: vi.fn(async (args: { where: { id: string }; include?: { wallet?: boolean } }) => {
        const tx = mockTransactions.find((t) => t.id === args.where.id);
        if (!tx) return null;
        const wallet = mockWallets.find((w) => w.id === tx.walletId);
        return { ...tx, wallet: wallet ? { ...wallet } : tx.wallet };
      }),
      update: vi.fn(async (args: { where: { id: string }; data: { isCancelled?: boolean; cancelledAt?: Date | null } }) => {
        const tx = mockTransactions.find((t) => t.id === args.where.id);
        if (!tx) throw new Error('Transaction not found');
        if (args.data.isCancelled !== undefined) tx.isCancelled = args.data.isCancelled;
        if (args.data.cancelledAt !== undefined) tx.cancelledAt = args.data.cancelledAt;
        const wallet = mockWallets.find((w) => w.id === tx.walletId);
        return { ...tx, wallet: wallet ? { ...wallet } : tx.wallet };
      }),
      updateMany: vi.fn(async (args: { where: { id: string; isCancelled?: boolean }; data: { isCancelled?: boolean; cancelledAt?: Date | null } }) => {
        const tx = mockTransactions.find((t) => t.id === args.where.id);
        if (!tx) return { count: 0 };
        if (args.where.isCancelled !== undefined && tx.isCancelled !== args.where.isCancelled) {
          return { count: 0 };
        }
        if (args.data.isCancelled !== undefined) tx.isCancelled = args.data.isCancelled;
        if (args.data.cancelledAt !== undefined) tx.cancelledAt = args.data.cancelledAt;
        return { count: 1 };
      }),
    },
  };

  return { prisma: mockPrisma };
});

vi.mock('@/lib/request-auth', () => ({
  requireUserSession: vi.fn(async (req: NextRequest) => {
    const roleHeader = req.headers.get('x-test-role') || 'USER';
    const userIdHeader = req.headers.get('x-test-user-id') || currentUserId;
    if (roleHeader === 'ADMIN') {
      return {
        session: null,
        errorResponse: new Response(JSON.stringify({ error: 'Forbidden', code: 'FORBIDDEN' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
      };
    }
    return {
      session: { userId: userIdHeader, role: 'USER' },
      errorResponse: null,
    };
  }),
}));

import { POST as cancelTransactionRoute } from '../src/app/api/transactions/[id]/cancel/route';
import { POST as restoreTransactionRoute } from '../src/app/api/transactions/[id]/restore/route';

describe('Lab 7 Sprint 1 Maintenance: 7-Day Lifecycle Policy & Archived Cancel Lock (Contract v2.1)', () => {
  const user1Id = 'u7-1111-1111-1111-111111111111';
  const user2Id = 'u7-2222-2222-2222-222222222222';

  const activeWalletId = 'w7-active-111';
  const archivedWalletId = 'w7-archived-222';

  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const MS_PER_HOUR = 60 * 60 * 1000;

  beforeEach(() => {
    mockWallets.length = 0;
    mockTransactions.length = 0;
    currentUserId = user1Id;
    vi.clearAllMocks();

    const activeWallet: MockWallet = {
      id: activeWalletId,
      ownerId: user1Id,
      name: 'Active Spending Wallet',
      balance: 2000.0,
      isArchived: false,
    };

    const archivedWallet: MockWallet = {
      id: archivedWalletId,
      ownerId: user1Id,
      name: 'Archived Savings Wallet',
      balance: 500.0,
      isArchived: true,
    };

    mockWallets.push(activeWallet, archivedWallet);

    const now = Date.now();

    // 1. Transaction older than 7 days (8 days ago)
    mockTransactions.push({
      id: 'tx-old-expense-8d',
      walletId: activeWalletId,
      createdById: user1Id,
      type: 'EXPENSE',
      amount: 150.0,
      note: 'Dinner 8 days ago',
      transactionDate: new Date(now - 8 * MS_PER_DAY),
      isCancelled: false,
      cancelledAt: null,
      wallet: activeWallet,
    });

    // 2. Income older than 7 days (14 days ago)
    mockTransactions.push({
      id: 'tx-old-income-14d',
      walletId: activeWalletId,
      createdById: user1Id,
      type: 'INCOME',
      amount: 500.0,
      note: 'Freelance 14 days ago',
      transactionDate: new Date(now - 14 * MS_PER_DAY),
      isCancelled: false,
      cancelledAt: null,
      wallet: activeWallet,
    });

    // 3. Boundary expired (169 hours ago)
    mockTransactions.push({
      id: 'tx-boundary-expired-169h',
      walletId: activeWalletId,
      createdById: user1Id,
      type: 'EXPENSE',
      amount: 50.0,
      note: 'Boundary expired: 169 hours ago',
      transactionDate: new Date(now - 169 * MS_PER_HOUR),
      isCancelled: false,
      cancelledAt: null,
      wallet: activeWallet,
    });

    // 4. Boundary within (167 hours ago)
    mockTransactions.push({
      id: 'tx-boundary-within-167h',
      walletId: activeWalletId,
      createdById: user1Id,
      type: 'EXPENSE',
      amount: 50.0,
      note: 'Boundary within: 167 hours ago',
      transactionDate: new Date(now - 167 * MS_PER_HOUR),
      isCancelled: false,
      cancelledAt: null,
      wallet: activeWallet,
    });

    // 5. Recent transaction (3 days ago)
    mockTransactions.push({
      id: 'tx-recent-3d',
      walletId: activeWalletId,
      createdById: user1Id,
      type: 'EXPENSE',
      amount: 250.0,
      note: 'Groceries 3 days ago',
      transactionDate: new Date(now - 3 * MS_PER_DAY),
      isCancelled: false,
      cancelledAt: null,
      wallet: activeWallet,
    });

    // 6. Trash older than 7 days (cancelled 10 days ago)
    mockTransactions.push({
      id: 'tx-old-trash-10d',
      walletId: activeWalletId,
      createdById: user1Id,
      type: 'EXPENSE',
      amount: 100.0,
      note: 'Cancelled 10 days ago',
      transactionDate: new Date(now - 12 * MS_PER_DAY),
      isCancelled: true,
      cancelledAt: new Date(now - 10 * MS_PER_DAY),
      wallet: activeWallet,
    });

    // 7. Recent trash (cancelled 2 days ago)
    mockTransactions.push({
      id: 'tx-recent-trash-2d',
      walletId: activeWalletId,
      createdById: user1Id,
      type: 'EXPENSE',
      amount: 80.0,
      note: 'Cancelled 2 days ago',
      transactionDate: new Date(now - 4 * MS_PER_DAY),
      isCancelled: true,
      cancelledAt: new Date(now - 2 * MS_PER_DAY),
      wallet: activeWallet,
    });

    // 8. Transaction in an archived wallet
    mockTransactions.push({
      id: 'tx-archived-wallet',
      walletId: archivedWalletId,
      createdById: user1Id,
      type: 'EXPENSE',
      amount: 75.0,
      note: 'Expense in archived wallet',
      transactionDate: new Date(now - 1 * MS_PER_DAY),
      isCancelled: false,
      cancelledAt: null,
      wallet: archivedWallet,
    });
  });

  // =========================================================================
  // TEST-13: 7-Day Transaction Cancellation Cutoff Window Guard (BR-05a)
  // =========================================================================
  describe('TEST-13: 7-Day Cancellation Cutoff Window Guard (BR-05a)', () => {
    it('should reject cancelling an EXPENSE older than 7 days (422 CANCELLATION_WINDOW_EXPIRED)', async () => {
      const req = new NextRequest('http://localhost:3000/api/transactions/tx-old-expense-8d/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const res = await cancelTransactionRoute(req, { params: { id: 'tx-old-expense-8d' } });
      expect(res.status).toBe(422);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.code).toBe('CANCELLATION_WINDOW_EXPIRED');

      const tx = mockTransactions.find((t) => t.id === 'tx-old-expense-8d');
      expect(tx?.isCancelled).toBe(false);
    });

    it('should reject cancelling an INCOME older than 7 days (422 CANCELLATION_WINDOW_EXPIRED)', async () => {
      const req = new NextRequest('http://localhost:3000/api/transactions/tx-old-income-14d/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const res = await cancelTransactionRoute(req, { params: { id: 'tx-old-income-14d' } });
      expect(res.status).toBe(422);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.code).toBe('CANCELLATION_WINDOW_EXPIRED');
    });

    it('should reject cancelling at 169 hours boundary (422 CANCELLATION_WINDOW_EXPIRED)', async () => {
      const req = new NextRequest('http://localhost:3000/api/transactions/tx-boundary-expired-169h/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const res = await cancelTransactionRoute(req, { params: { id: 'tx-boundary-expired-169h' } });
      expect(res.status).toBe(422);
      const json = await res.json();
      expect(json.code).toBe('CANCELLATION_WINDOW_EXPIRED');
    });

    it('should allow cancelling an EXPENSE within 7 days (167 hours) and refund balance (200 OK)', async () => {
      const initialBalance = mockWallets.find((w) => w.id === activeWalletId)!.balance;

      const req = new NextRequest('http://localhost:3000/api/transactions/tx-boundary-within-167h/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const res = await cancelTransactionRoute(req, { params: { id: 'tx-boundary-within-167h' } });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      const finalBalance = mockWallets.find((w) => w.id === activeWalletId)!.balance;
      expect(finalBalance).toBe(initialBalance + 50.0);

      const tx = mockTransactions.find((t) => t.id === 'tx-boundary-within-167h');
      expect(tx?.isCancelled).toBe(true);
      expect(tx?.cancelledAt).not.toBeNull();
    });

    it('should allow cancelling a recent transaction (3 days ago) (200 OK)', async () => {
      const req = new NextRequest('http://localhost:3000/api/transactions/tx-recent-3d/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const res = await cancelTransactionRoute(req, { params: { id: 'tx-recent-3d' } });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data.isCancelled).toBe(true);
    });
  });

  // =========================================================================
  // TEST-14: 7-Day Trash Restore Cutoff Window Guard (BR-05b)
  // =========================================================================
  describe('TEST-14: 7-Day Trash Restore Cutoff Window Guard (BR-05b)', () => {
    it('should reject restoring a transaction cancelled more than 7 days ago (422 RESTORE_WINDOW_EXPIRED)', async () => {
      const req = new NextRequest('http://localhost:3000/api/transactions/tx-old-trash-10d/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const res = await restoreTransactionRoute(req, { params: { id: 'tx-old-trash-10d' } });
      expect(res.status).toBe(422);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.code).toBe('RESTORE_WINDOW_EXPIRED');

      const tx = mockTransactions.find((t) => t.id === 'tx-old-trash-10d');
      expect(tx?.isCancelled).toBe(true);
    });

    it('should allow restoring a transaction cancelled within 7 days (2 days ago) (200 OK)', async () => {
      const initialBalance = mockWallets.find((w) => w.id === activeWalletId)!.balance;

      const req = new NextRequest('http://localhost:3000/api/transactions/tx-recent-trash-2d/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const res = await restoreTransactionRoute(req, { params: { id: 'tx-recent-trash-2d' } });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      const finalBalance = mockWallets.find((w) => w.id === activeWalletId)!.balance;
      expect(finalBalance).toBe(initialBalance - 80.0);

      const tx = mockTransactions.find((t) => t.id === 'tx-recent-trash-2d');
      expect(tx?.isCancelled).toBe(false);
      expect(tx?.cancelledAt).toBeNull();
    });
  });

  // =========================================================================
  // TEST-15: Archived-Wallet Cancel Lock Guard (BR-06)
  // =========================================================================
  describe('TEST-15: Archived-Wallet Cancel Lock Guard (BR-06)', () => {
    it('should reject cancelling a transaction in an archived wallet (400 WALLET_ARCHIVED)', async () => {
      const req = new NextRequest('http://localhost:3000/api/transactions/tx-archived-wallet/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true }),
      });

      const res = await cancelTransactionRoute(req, { params: { id: 'tx-archived-wallet' } });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.code).toBe('WALLET_ARCHIVED');

      const tx = mockTransactions.find((t) => t.id === 'tx-archived-wallet');
      expect(tx?.isCancelled).toBe(false);
    });
  });

  // =========================================================================
  // Preserved Invariants & Non-Regression
  // =========================================================================
  describe('Preserved Invariants & Non-Regression', () => {
    it('should block User 2 from cancelling User 1 transaction (403 FORBIDDEN)', async () => {
      const req = new NextRequest('http://localhost:3000/api/transactions/tx-recent-3d/cancel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-test-user-id': user2Id,
        },
        body: JSON.stringify({ confirmed: true }),
      });

      const res = await cancelTransactionRoute(req, { params: { id: 'tx-recent-3d' } });
      expect(res.status).toBe(403);
    });

    it('should block Admin from cancelling User 1 transaction (403 FORBIDDEN)', async () => {
      const req = new NextRequest('http://localhost:3000/api/transactions/tx-recent-3d/cancel', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-test-role': 'ADMIN',
        },
        body: JSON.stringify({ confirmed: true }),
      });

      const res = await cancelTransactionRoute(req, { params: { id: 'tx-recent-3d' } });
      expect(res.status).toBe(403);
    });

    it('should reject cancelling without confirmed: true (400 CONFIRMATION_REQUIRED)', async () => {
      const req = new NextRequest('http://localhost:3000/api/transactions/tx-recent-3d/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      const res = await cancelTransactionRoute(req, { params: { id: 'tx-recent-3d' } });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe('CONFIRMATION_REQUIRED');
    });
  });
});
