import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { signSessionToken } from '../src/lib/auth';
import { middleware } from '../src/middleware';

describe('S3-01: Sprint 3 Foundation — RecurringBill Schema, NFR-04 Index & BR-03 Middleware Guard', () => {
  describe('Middleware BR-03 & Protected Endpoint Perimeter (F-10, F-11, TD-03)', () => {
    const newPersonalRoutes = [
      '/api/recurring-bills',
      '/api/recurring-bills/r1111111-1111-1111-1111-111111111111',
      '/api/recurring-bills/r1111111-1111-1111-1111-111111111111/pay',
      '/api/analytics/summary',
      '/api/transactions/export',
    ];

    it('blocks unauthenticated Guest requests with 401 across all Sprint 3 & /api/docs routes (NFR-01)', async () => {
      for (const route of [...newPersonalRoutes, '/api/docs']) {
        const req = new NextRequest(`http://localhost:3000${route}`);
        const res = await middleware(req);
        expect(res.status, `Expected 401 for Guest on ${route}`).toBe(401);
      }
    });

    it('blocks ADMIN with 403 Forbidden across all Sprint 3 personal financial routes (BR-03)', async () => {
      const adminToken = await signSessionToken({
        userId: '99999999-9999-9999-9999-999999999999',
        email: 'admin@candycash.local',
        fullName: 'System Administrator',
        role: 'ADMIN',
      });

      for (const route of newPersonalRoutes) {
        const req = new NextRequest(`http://localhost:3000${route}`, {
          headers: { cookie: `candycash_session=${adminToken}` },
        });
        const res = await middleware(req);
        expect(res.status, `Expected 403 for ADMIN on ${route}`).toBe(403);
      }
    });

    it('allows authenticated USER through middleware on Sprint 3 personal routes and both roles on /api/docs', async () => {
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

      for (const route of [...newPersonalRoutes, '/api/docs']) {
        const req = new NextRequest(`http://localhost:3000${route}`, {
          headers: { cookie: `candycash_session=${userToken}` },
        });
        const res = await middleware(req);
        expect(res.status, `Expected pass-through 200 for USER on ${route}`).toBe(200);
      }

      const adminDocsReq = new NextRequest('http://localhost:3000/api/docs', {
        headers: { cookie: `candycash_session=${adminToken}` },
      });
      const adminDocsRes = await middleware(adminDocsReq);
      expect(adminDocsRes.status).toBe(200);
    });
  });

  describe('Prisma Data Model Contract Verification (F-10 RecurringBill & NFR-04 Index)', () => {
    it('exposes RecurringBill model with all required Contract v4.0 fields', () => {
      const recurringModel = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === 'RecurringBill'
      );
      expect(recurringModel).toBeDefined();

      const fieldNames = new Set(recurringModel!.fields.map((f) => f.name));
      for (const requiredField of [
        'id',
        'userId',
        'walletId',
        'categoryId',
        'title',
        'amount',
        'dueDayOfMonth',
        'remindDaysBefore',
        'isActive',
        'lastPaidPeriod',
        'createdAt',
        'updatedAt',
      ]) {
        expect(fieldNames.has(requiredField), `Missing field ${requiredField} on RecurringBill`).toBe(true);
      }
    });

    it('retains Transaction model with composite query fields ready for NFR-04 index', () => {
      const txModel = Prisma.dmmf.datamodel.models.find((m) => m.name === 'Transaction');
      expect(txModel).toBeDefined();

      const fieldNames = new Set(txModel!.fields.map((f) => f.name));
      expect(fieldNames.has('createdById')).toBe(true);
      expect(fieldNames.has('isCancelled')).toBe(true);
      expect(fieldNames.has('transactionDate')).toBe(true);
    });
  });
});
