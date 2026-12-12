import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { signSessionToken } from '../src/lib/auth';
import { GET as getOpenApiDocsRoute } from '../src/app/api/docs/route';

describe('TD-03: GET /api/docs OpenAPI 3.1 Summary Endpoint (Protected per NFR-01 & BR-03)', () => {
  it('rejects unauthenticated Guest requests with 401 UNAUTHORIZED', async () => {
    const res = await getOpenApiDocsRoute(new NextRequest('http://localhost:3000/api/docs'));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.code).toBe('UNAUTHORIZED');
  });

  it('returns valid OpenAPI 3.1.0 JSON covering all Sprint 1-3 endpoints for USER and ADMIN with zero secrets', async () => {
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

    for (const token of [userToken, adminToken]) {
      const res = await getOpenApiDocsRoute(
        new NextRequest('http://localhost:3000/api/docs', {
          headers: { cookie: `candycash_session=${token}` },
        })
      );
      expect(res.status).toBe(200);
      const spec = await res.json();

      expect(spec.openapi).toBe('3.1.0');
      expect(spec.info.title).toContain('CandyCash');
      expect(spec.components.securitySchemes.cookieAuth.name).toBe('candycash_session');

      const requiredPaths = [
        '/api/health',
        '/api/ready',
        '/api/auth/login',
        '/api/wallets',
        '/api/wallets/{id}/pin',
        '/api/wallets/batch-archive',
        '/api/transactions',
        '/api/transactions/export',
        '/api/envelopes',
        '/api/transfers',
        '/api/savings-jars',
        '/api/fiscal-periods/close',
        '/api/admin/fiscal-periods/requests',
        '/api/recurring-bills',
        '/api/recurring-bills/{id}/pay',
        '/api/analytics/summary',
        '/api/docs',
      ];
      for (const p of requiredPaths) {
        expect(spec.paths[p], `Missing OpenAPI path: ${p}`).toBeDefined();
      }

      const serialized = JSON.stringify(spec);
      expect(serialized).not.toContain('passwordHash');
      expect(serialized).not.toContain('pinHash');
      expect(serialized).not.toContain('DATABASE_URL');
    }
  });
});
