import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { signSessionToken } from '../src/lib/auth';
import { GET as listTransactionsRoute } from '../src/app/api/transactions/route';
import { GET as analyticsSummaryRoute } from '../src/app/api/analytics/summary/route';
import { computeLatencySummary } from '../src/lib/benchmark-stats';

const BENCH_USER_ID = 'b4444444-4444-4444-4444-444444444444';
const BENCH_WALLET_ID = 'b5555555-5555-5555-5555-555555555555';
const BENCH_CAT_ID = 'b6666666-6666-6666-6666-666666666666';

describe('TEST-30 / AC-30 / NFR-04: 1,000-Row Query Latency Benchmark (p95 < 300ms) & Composite Index', () => {
  it('computes accurate deterministic percentile metrics (min, mean, p50, p95, max)', () => {
    const samples = Array.from({ length: 100 }, (_, i) => i + 1);
    const stats = computeLatencySummary(samples);
    expect(stats.count).toBe(100);
    expect(stats.minMs).toBe(1);
    expect(stats.p50Ms).toBe(50);
    expect(stats.p95Ms).toBe(95);
    expect(stats.maxMs).toBe(100);
    expect(stats.meanMs).toBe(50.5);
  });

  describe('PostgreSQL 16 1,000-Transaction Benchmark (NFR-04)', () => {
    let benchToken = '';

    beforeAll(async () => {
      await prisma.transaction.deleteMany({ where: { createdById: BENCH_USER_ID } });
      await prisma.wallet.deleteMany({ where: { ownerId: BENCH_USER_ID } });
      await prisma.category.deleteMany({ where: { id: BENCH_CAT_ID } });
      await prisma.user.deleteMany({ where: { id: BENCH_USER_ID } });

      const passwordHash = await bcrypt.hash('BenchOnlyPass123!', 10);
      await prisma.user.create({
        data: {
          id: BENCH_USER_ID,
          email: 'nfr04_bench@candycash.local',
          passwordHash,
          fullName: 'NFR04 Benchmark User',
          role: 'USER',
          monthlyBudgetTarget: 50000,
        },
      });

      await prisma.wallet.create({
        data: {
          id: BENCH_WALLET_ID,
          ownerId: BENCH_USER_ID,
          name: 'Benchmark Main Wallet',
          walletType: 'BANK',
          balance: 250000,
        },
      });

      await prisma.category.create({
        data: {
          id: BENCH_CAT_ID,
          name: 'NFR04 Bench Expense',
          type: 'EXPENSE',
          icon: 'tag',
          isSystem: false,
          createdById: BENCH_USER_ID,
        },
      });

      // Seed 1,000 realistic transactions distributed across current & prior month
      const now = Date.now();
      const rows = Array.from({ length: 1000 }, (_, i) => ({
        walletId: BENCH_WALLET_ID,
        categoryId: BENCH_CAT_ID,
        createdById: BENCH_USER_ID,
        type: i % 10 === 0 ? 'INCOME' : 'EXPENSE',
        amount: Number((50 + (i % 250) * 1.25).toFixed(2)),
        note: `NFR04 synthetic ledger entry #${i + 1}`,
        transactionDate: new Date(now - (i % 60) * 86_400_000),
        isCancelled: i % 25 === 0,
      }));
      await prisma.transaction.createMany({ data: rows });

      benchToken = await signSessionToken({
        userId: BENCH_USER_ID,
        email: 'nfr04_bench@candycash.local',
        fullName: 'NFR04 Benchmark User',
        role: 'USER',
      });
    }, 30000);

    afterAll(async () => {
      await prisma.transaction.deleteMany({ where: { createdById: BENCH_USER_ID } });
      await prisma.wallet.deleteMany({ where: { ownerId: BENCH_USER_ID } });
      await prisma.category.deleteMany({ where: { id: BENCH_CAT_ID } });
      await prisma.user.deleteMany({ where: { id: BENCH_USER_ID } });
    });

    it('verifies NFR-04 composite index exists in PostgreSQL and GET /api/transactions p95 < 300ms over 30 warmed runs on 1,000 rows', async () => {
      // 1. Verify composite index from S3-01 migration exists in PostgreSQL catalog
      const indexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
        SELECT indexname FROM pg_indexes
        WHERE tablename = 'Transaction'
          AND indexname = 'Transaction_createdById_isCancelled_transactionDate_idx'
      `;
      expect(indexes.length).toBe(1);

      // 2. Warmup requests
      for (let w = 0; w < 3; w++) {
        const warmRes = await listTransactionsRoute(
          new NextRequest('http://localhost:3000/api/transactions', {
            headers: { cookie: `candycash_session=${benchToken}` },
          })
        );
        expect(warmRes.status).toBe(200);
      }

      // 3. Measure 30 sequential requests on 1,000-row dataset
      const durationsMs: number[] = [];
      let returnedCount = 0;
      for (let i = 0; i < 30; i++) {
        const t0 = performance.now();
        const res = await listTransactionsRoute(
          new NextRequest('http://localhost:3000/api/transactions', {
            headers: { cookie: `candycash_session=${benchToken}` },
          })
        );
        const dt = performance.now() - t0;
        expect(res.status).toBe(200);
        if (i === 0) {
          const json = await res.json();
          returnedCount = json.data.transactions.length;
        }
        durationsMs.push(dt);
      }

      const summary = computeLatencySummary(durationsMs);
      console.log(
        `[NFR-04] GET /api/transactions (1,000 rows, 30 runs): min=${summary.minMs}ms mean=${summary.meanMs}ms p50=${summary.p50Ms}ms p95=${summary.p95Ms}ms max=${summary.maxMs}ms`
      );
      expect(returnedCount).toBe(960); // 1,000 rows minus 40 cancelled rows (i % 25 === 0)
      expect(summary.p95Ms).toBeLessThan(300);
    }, 30000);

    it('verifies GET /api/analytics/summary p95 < 300ms over 30 warmed runs on the same 1,000-row dataset', async () => {
      const now = new Date();
      const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const targetUrl = `http://localhost:3000/api/analytics/summary?month=${monthKey}`;

      for (let w = 0; w < 3; w++) {
        const warmRes = await analyticsSummaryRoute(
          new NextRequest(targetUrl, {
            headers: { cookie: `candycash_session=${benchToken}` },
          })
        );
        expect(warmRes.status).toBe(200);
      }

      const durationsMs: number[] = [];
      let txCountInMonth = 0;
      for (let i = 0; i < 30; i++) {
        const t0 = performance.now();
        const res = await analyticsSummaryRoute(
          new NextRequest(targetUrl, {
            headers: { cookie: `candycash_session=${benchToken}` },
          })
        );
        const dt = performance.now() - t0;
        expect(res.status).toBe(200);
        if (i === 0) {
          const json = await res.json();
          txCountInMonth = json.data.transactionCount;
        }
        durationsMs.push(dt);
      }

      const summary = computeLatencySummary(durationsMs);
      console.log(
        `[NFR-04] GET /api/analytics/summary?month=${monthKey} (1,000 rows, 30 runs): min=${summary.minMs}ms mean=${summary.meanMs}ms p50=${summary.p50Ms}ms p95=${summary.p95Ms}ms max=${summary.maxMs}ms`
      );
      expect(txCountInMonth).toBeGreaterThan(0);
      expect(summary.p95Ms).toBeLessThan(300);
    }, 30000);
  });
});
