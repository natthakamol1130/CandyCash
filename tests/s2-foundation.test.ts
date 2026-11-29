import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken } from '../src/lib/auth';
import { middleware } from '../src/middleware';
import { sanitizeWallet, sanitizeTransactionWithWallet } from '../src/lib/wallet-serializer';
import { TransactionServiceError } from '../src/services/transaction-service';

describe('S2-01: Sprint 2 Foundation — Middleware Defense-in-Depth, Wallet Sanitizer & Error Details', () => {
  describe('Middleware BR-03 & Admin Route Perimeter', () => {
    const personalRoutes = [
      '/api/wallets',
      '/api/wallets/w-123/pin',
      '/api/transactions',
      '/api/trash',
      '/api/budget',
      '/api/envelopes',
      '/api/transfers',
      '/api/savings-jars',
      '/api/fiscal-periods',
    ];

    it('blocks ADMIN with 403 Forbidden across all 8 personal financial route prefixes', async () => {
      const adminToken = await signSessionToken({
        userId: '99999999-9999-9999-9999-999999999999',
        email: 'admin@candycash.local',
        fullName: 'System Administrator',
        role: 'ADMIN',
      });

      for (const route of personalRoutes) {
        const req = new NextRequest(`http://localhost:3000${route}`, {
          headers: { cookie: `candycash_session=${adminToken}` },
        });
        const res = await middleware(req);
        expect(res.status, `Expected 403 for ADMIN on ${route}`).toBe(403);
      }
    });

    it('does NOT collide /api/budget guard with /api/budget-templates for ADMIN', async () => {
      const adminToken = await signSessionToken({
        userId: '99999999-9999-9999-9999-999999999999',
        email: 'admin@candycash.local',
        fullName: 'System Administrator',
        role: 'ADMIN',
      });

      const req = new NextRequest('http://localhost:3000/api/budget-templates', {
        headers: { cookie: `candycash_session=${adminToken}` },
      });
      const res = await middleware(req);
      expect(res.status).toBe(200);
    });

    it('blocks USER with 403 Forbidden on /api/admin/fiscal-periods/requests and allows ADMIN', async () => {
      const userToken = await signSessionToken({
        userId: '11111111-1111-1111-1111-111111111111',
        email: 'user1@candycash.local',
        fullName: 'Alice Walker',
        role: 'USER',
      });
      const adminToken = await signSessionToken({
        userId: '99999999-9999-9999-9999-999999999999',
        email: 'admin@candycash.local',
        fullName: 'System Administrator',
        role: 'ADMIN',
      });

      const userReq = new NextRequest('http://localhost:3000/api/admin/fiscal-periods/requests', {
        headers: { cookie: `candycash_session=${userToken}` },
      });
      const userRes = await middleware(userReq);
      expect(userRes.status).toBe(403);

      const adminReq = new NextRequest('http://localhost:3000/api/admin/fiscal-periods/requests', {
        headers: { cookie: `candycash_session=${adminToken}` },
      });
      const adminRes = await middleware(adminReq);
      expect(adminRes.status).toBe(200);
    });
  });

  describe('sanitizeWallet & sanitizeTransactionWithWallet (BR-09 / NFR-03)', () => {
    it('strips pinHash from wallet objects and exposes safe isLocked and hasPin flags', () => {
      const lockedWallet = sanitizeWallet({
        id: 'w-1',
        name: 'Emergency Pocket',
        balance: 5000,
        isLocked: true,
        pinHash: '$2a$10$secretbcryptpinhashvalue',
      });

      expect('pinHash' in lockedWallet).toBe(false);
      expect(lockedWallet.isLocked).toBe(true);
      expect(lockedWallet.hasPin).toBe(true);
      expect(lockedWallet.name).toBe('Emergency Pocket');

      const unlockedWallet = sanitizeWallet({
        id: 'w-2',
        name: 'Daily Cash',
        balance: 1000,
        isLocked: false,
        pinHash: null,
      });

      expect('pinHash' in unlockedWallet).toBe(false);
      expect(unlockedWallet.isLocked).toBe(false);
      expect(unlockedWallet.hasPin).toBe(false);
    });

    it('strips pinHash from nested wallet and targetWallet relations on transaction payloads', () => {
      const txPayload = sanitizeTransactionWithWallet({
        id: 'tx-1',
        type: 'TRANSFER_OUT',
        amount: 500,
        wallet: {
          id: 'w-1',
          name: 'Source',
          isLocked: true,
          pinHash: '$2a$10$hiddenhash1',
        },
        targetWallet: {
          id: 'w-2',
          name: 'Target',
          isLocked: false,
          pinHash: '$2a$10$hiddenhash2',
        },
      });

      expect('pinHash' in txPayload.wallet).toBe(false);
      expect(txPayload.wallet.hasPin).toBe(true);
      expect('pinHash' in txPayload.targetWallet).toBe(false);
      expect(txPayload.targetWallet.hasPin).toBe(true);
    });
  });

  describe('TransactionServiceError structured details support', () => {
    it('preserves optional details payload for 409 Over-Budget Double-Check responses', () => {
      const err = new TransactionServiceError(
        'Over monthly envelope limit',
        'OVER_BUDGET_CONFIRMATION_REQUIRED',
        409,
        { monthlyLimit: 3000, currentSpent: 2600, projectedSpent: 3200, overByAmount: 200 }
      );

      expect(err.status).toBe(409);
      expect(err.code).toBe('OVER_BUDGET_CONFIRMATION_REQUIRED');
      expect(err.details).toEqual({
        monthlyLimit: 3000,
        currentSpent: 2600,
        projectedSpent: 3200,
        overByAmount: 200,
      });
    });
  });
});
