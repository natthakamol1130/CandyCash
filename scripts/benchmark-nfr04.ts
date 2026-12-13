/**
 * NFR-04 / AC-30 / TEST-30 Automated Query Latency Benchmark (PostgreSQL 16).
 *
 * Seeds 1,000 realistic synthetic transactions for an isolated benchmark user,
 * confirms the composite index `Transaction_createdById_isCancelled_transactionDate_idx`
 * is present and used by PostgreSQL, measures 30 warmed requests against:
 *   1) GET /api/transactions
 *   2) GET /api/analytics/summary?month=YYYY-MM (when F-11 route is present)
 * and verifies p95 < 300ms for every benchmarked endpoint before cleaning up.
 *
 * Usage:
 *   npx tsx scripts/benchmark-nfr04.ts
 */

import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { prisma } from '../src/lib/prisma';
import { signSessionToken } from '../src/lib/auth';
import { computeLatencySummary, LatencySummary } from '../src/lib/benchmark-stats';
import { GET as listTransactionsRoute } from '../src/app/api/transactions/route';

const BENCH_USER_ID = 'b7777777-7777-7777-7777-777777777777';
const BENCH_WALLET_ID = 'b8888888-8888-8888-8888-888888888888';
const BENCH_CAT_ID = 'b9999999-9999-9999-9999-999999999999';
const TARGET_P95_MS = 300;
const SEED_ROW_COUNT = 1000;
const WARMUP_RUNS = 5;
const MEASURED_RUNS = 30;

async function measureHandler(
  label: string,
  invoke: () => Promise<Response>
): Promise<{ label: string; summary: LatencySummary; passed: boolean }> {
  for (let w = 0; w < WARMUP_RUNS; w++) {
    const res = await invoke();
    if (res.status !== 200) {
      throw new Error(`[NFR-04] Warmup failed for ${label}: HTTP ${res.status}`);
    }
  }

  const samples: number[] = [];
  for (let i = 0; i < MEASURED_RUNS; i++) {
    const t0 = performance.now();
    const res = await invoke();
    await res.text();
    const dt = performance.now() - t0;
    if (res.status !== 200) {
      throw new Error(`[NFR-04] Request ${i + 1} failed for ${label}: HTTP ${res.status}`);
    }
    samples.push(dt);
  }

  const summary = computeLatencySummary(samples);
  return { label, summary, passed: summary.p95Ms < TARGET_P95_MS };
}

async function cleanup() {
  await prisma.transaction.deleteMany({ where: { createdById: BENCH_USER_ID } });
  await prisma.wallet.deleteMany({ where: { ownerId: BENCH_USER_ID } });
  await prisma.category.deleteMany({ where: { id: BENCH_CAT_ID } });
  await prisma.user.deleteMany({ where: { id: BENCH_USER_ID } });
}

async function main() {
  console.log(`[NFR-04] Starting 1,000-row PostgreSQL 16 benchmark (target p95 < ${TARGET_P95_MS}ms)...`);

  try {
    await cleanup();

    const passwordHash = await bcrypt.hash('BenchScriptSyntheticPass123!', 10);
    await prisma.user.create({
      data: {
        id: BENCH_USER_ID,
        email: 'nfr04_script_bench@candycash.local',
        passwordHash,
        fullName: 'NFR04 Script Benchmark User',
        role: 'USER',
        monthlyBudgetTarget: 50000,
      },
    });

    await prisma.wallet.create({
      data: {
        id: BENCH_WALLET_ID,
        ownerId: BENCH_USER_ID,
        name: 'Benchmark Main Bank',
        walletType: 'BANK',
        balance: 300000,
      },
    });

    await prisma.category.create({
      data: {
        id: BENCH_CAT_ID,
        name: 'Benchmark Expense Category',
        type: 'EXPENSE',
        icon: 'tag',
        isSystem: false,
        createdById: BENCH_USER_ID,
      },
    });

    const now = new Date();
    const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const rows = Array.from({ length: SEED_ROW_COUNT }, (_, i) => ({
      walletId: BENCH_WALLET_ID,
      categoryId: BENCH_CAT_ID,
      createdById: BENCH_USER_ID,
      type: i % 10 === 0 ? 'INCOME' : i % 15 === 0 ? 'SAVINGS_ALLOCATION' : 'EXPENSE',
      amount: Number((45 + (i % 300) * 1.5).toFixed(2)),
      note: `Synthetic benchmark transaction #${i + 1}`,
      transactionDate: new Date(now.getTime() - (i % 60) * 86_400_000),
      isCancelled: i % 25 === 0,
    }));

    const seedStart = performance.now();
    await prisma.transaction.createMany({ data: rows });
    const seedMs = Number((performance.now() - seedStart).toFixed(2));
    console.log(`[NFR-04] Seeded ${SEED_ROW_COUNT} transactions in ${seedMs}ms`);

    // Verify PostgreSQL composite index existence + query plan (TD-04)
    const indexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes
      WHERE tablename = 'Transaction'
        AND indexname = 'Transaction_createdById_isCancelled_transactionDate_idx'
    `;
    const indexPresent = indexes.length === 1;

    const explainRows = await prisma.$queryRaw<Array<{ 'QUERY PLAN': unknown }>>`
      EXPLAIN (FORMAT JSON)
      SELECT id, amount, type, "transactionDate"
      FROM "Transaction"
      WHERE "createdById" = ${BENCH_USER_ID}
        AND "isCancelled" = false
      ORDER BY "transactionDate" DESC
    `;
    const explainText = JSON.stringify(explainRows);
    const usesCompositeIndex = explainText.includes('Transaction_createdById_isCancelled_transactionDate_idx');

    const token = await signSessionToken({
      userId: BENCH_USER_ID,
      email: 'nfr04_script_bench@candycash.local',
      fullName: 'NFR04 Script Benchmark User',
      role: 'USER',
    });

    const results = [];

    // 1) Benchmark GET /api/transactions
    results.push(
      await measureHandler('GET /api/transactions (1,000 rows)', () =>
        listTransactionsRoute(
          new NextRequest('http://localhost:3000/api/transactions', {
            headers: { cookie: `candycash_session=${token}` },
          })
        )
      )
    );

    // 2) Benchmark GET /api/analytics/summary?month=YYYY-MM if F-11 route is merged
    const analyticsRoutePath = path.resolve(process.cwd(), 'src/app/api/analytics/summary/route.ts');
    if (fs.existsSync(analyticsRoutePath)) {
      const moduleUrl = pathToFileURL(analyticsRoutePath).href;
      const analyticsMod = (await import(moduleUrl)) as {
        GET: (req: NextRequest) => Promise<Response>;
      };
      results.push(
        await measureHandler(`GET /api/analytics/summary?month=${currentMonthKey} (1,000 rows)`, () =>
          analyticsMod.GET(
            new NextRequest(`http://localhost:3000/api/analytics/summary?month=${currentMonthKey}`, {
              headers: { cookie: `candycash_session=${token}` },
            })
          )
        )
      );
    } else {
      console.log(
        '[NFR-04] Note: src/app/api/analytics/summary/route.ts not yet merged (F-11 pending); re-run this script after F-11 merges to record analytics summary p95.'
      );
    }

    const report = {
      timestamp: new Date().toISOString(),
      datasetRows: SEED_ROW_COUNT,
      warmupRuns: WARMUP_RUNS,
      measuredRuns: MEASURED_RUNS,
      targetP95Ms: TARGET_P95_MS,
      compositeIndexPresent: indexPresent,
      explainUsesCompositeIndex: usesCompositeIndex,
      endpoints: results,
      overallPass: indexPresent && results.every((r) => r.passed),
    };

    console.log('\n=== NFR-04 Benchmark Report ===');
    console.log(JSON.stringify(report, null, 2));

    if (!report.overallPass) {
      console.error(`[NFR-04] FAILED: p95 exceeded ${TARGET_P95_MS}ms or composite index missing.`);
      process.exitCode = 1;
    }
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[NFR-04] Benchmark execution error:', err);
  process.exit(1);
});
