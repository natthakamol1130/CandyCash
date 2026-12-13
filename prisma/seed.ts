import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const IDS = {
  user1: '11111111-1111-1111-1111-111111111111',
  user2: '22222222-2222-2222-2222-222222222222',
  admin: '99999999-9999-9999-9999-999999999999',
  catSalary: 'c1111111-1111-1111-1111-111111111111',
  catFood: 'c2222222-2222-2222-2222-222222222222',
  catTransport: 'c3333333-3333-3333-3333-333333333333',
  catHousing: 'c4444444-4444-4444-4444-444444444444',
  catLeisure: 'c5555555-5555-5555-5555-555555555555',
  catHealth: 'c6666666-6666-6666-6666-666666666666',
  wCash: 'w1111111-1111-1111-1111-111111111111',
  wBank: 'w2222222-2222-2222-2222-222222222222',
  wEwallet: 'w3333333-3333-3333-3333-333333333333',
  wShopping: 'w4444444-4444-4444-4444-444444444444',
  wVacation: 'w5555555-5555-5555-5555-555555555555',
  wTreats: 'w6666666-6666-6666-6666-666666666666',
  txSalary: 't1111111-1111-1111-1111-111111111111',
  txLunch: 't2222222-2222-2222-2222-222222222222',
  txBoba: 't3333333-3333-3333-3333-333333333333',
  txOutfit: 't4444444-4444-4444-4444-444444444444',
  tpl503020: 'b1111111-1111-1111-1111-111111111111',
  envFood: 'e1111111-1111-1111-1111-111111111111',
  envLeisure: 'e2222222-2222-2222-2222-222222222222',
  jarJapan: 'j1111111-1111-1111-1111-111111111111',
  jarEmergency: 'j2222222-2222-2222-2222-222222222222',
  billRent: 'r1111111-1111-1111-1111-111111111111',
  billInternet: 'r2222222-2222-2222-2222-222222222222',
};

async function main() {
  const isProd = process.env.NODE_ENV === 'production';
  const seedDemoData =
    process.env.SEED_DEMO_DATA !== undefined
      ? process.env.SEED_DEMO_DATA === 'true'
      : !isProd;

  const envAdminPassword = process.env.ADMIN_PASSWORD?.trim();
  const envDemoPassword = process.env.DEMO_USER_PASSWORD?.trim();

  if (isProd && !envAdminPassword) {
    throw new Error(
      '[SEED_ERROR] ADMIN_PASSWORD environment variable is required when NODE_ENV=production'
    );
  }
  if (isProd && seedDemoData && !envDemoPassword) {
    throw new Error(
      '[SEED_ERROR] DEMO_USER_PASSWORD environment variable is required when NODE_ENV=production and SEED_DEMO_DATA=true'
    );
  }

  const adminPassword = envAdminPassword || 'dev-local-admin-pass';
  const demoPassword = envDemoPassword || 'dev-local-demo-pass';

  console.log(`[SEED] Seeding CandyCash database (non-destructive, demo=${seedDemoData})...`);

  const adminPasswordHash = await bcrypt.hash(adminPassword, 10);

  // 1. Always upsert initial System Administrator
  await prisma.user.upsert({
    where: { email: 'admin@candycash.local' },
    update: {
      passwordHash: adminPasswordHash,
    },
    create: {
      id: IDS.admin,
      email: 'admin@candycash.local',
      passwordHash: adminPasswordHash,
      fullName: 'System Administrator',
      role: 'ADMIN',
      monthlyBudgetTarget: 20000.0,
    },
  });

  // 2. Always upsert System Standard Categories (idempotent)
  const systemCategories = [
    { id: IDS.catSalary, name: 'เงินเดือน (Salary)', type: 'INCOME', icon: 'banknote' },
    { id: IDS.catFood, name: 'อาหาร & เครื่องดื่ม (Food)', type: 'EXPENSE', icon: 'utensils' },
    { id: IDS.catTransport, name: 'เดินทาง (Transport)', type: 'EXPENSE', icon: 'car' },
    { id: IDS.catHousing, name: 'ที่พัก & บิล (Housing)', type: 'EXPENSE', icon: 'home' },
    { id: IDS.catLeisure, name: 'ช้อปปิ้ง & บันเทิง (Leisure)', type: 'EXPENSE', icon: 'shopping-bag' },
    { id: IDS.catHealth, name: 'สุขภาพ & ยา (Health)', type: 'EXPENSE', icon: 'heart' },
  ];

  for (const cat of systemCategories) {
    await prisma.category.upsert({
      where: { id: cat.id },
      update: {},
      create: {
        id: cat.id,
        name: cat.name,
        type: cat.type,
        icon: cat.icon,
        isSystem: true,
      },
    });
  }

  // 2b. Safe idempotent cleanup of legacy unreferenced duplicate system categories (e.g. UAT-09)
  const coreCategoryIdSet = new Set(systemCategories.map((c) => c.id));
  const allSystemCategories = await prisma.category.findMany({
    where: { isSystem: true },
    include: {
      _count: {
        select: {
          transactions: true,
          budgetEnvelopes: true,
          recurringBills: true,
        },
      },
    },
    orderBy: { id: 'asc' },
  });
  const seenKeysByType = new Map<string, Set<string>>();
  const extractKeys = (raw: string): string[] => {
    const norm = raw.trim().replace(/\s+/g, ' ').toLowerCase();
    const out = [norm];
    const m = /^(.+?)\s*\(([^()]+)\)\s*$/.exec(norm);
    if (m) {
      if (m[1].trim()) out.push(m[1].trim());
      if (m[2].trim()) out.push(m[2].trim());
    }
    return out;
  };
  // Register core system categories first so they always win
  const sortedSystemCats = [
    ...allSystemCategories.filter((c) => coreCategoryIdSet.has(c.id)),
    ...allSystemCategories.filter((c) => !coreCategoryIdSet.has(c.id)),
  ];
  for (const cat of sortedSystemCats) {
    if (!seenKeysByType.has(cat.type)) {
      seenKeysByType.set(cat.type, new Set<string>());
    }
    const seen = seenKeysByType.get(cat.type)!;
    const keys = extractKeys(cat.name);
    const isDup = keys.some((k) => seen.has(k));
    const isUnreferenced =
      cat._count.transactions === 0 &&
      cat._count.budgetEnvelopes === 0 &&
      cat._count.recurringBills === 0;
    if (isDup && !coreCategoryIdSet.has(cat.id) && isUnreferenced) {
      await prisma.category.delete({ where: { id: cat.id } });
    } else {
      for (const k of keys) seen.add(k);
    }
  }

  // 3. Always upsert Standard Budget Template (idempotent)
  await prisma.budgetTemplate.upsert({
    where: { id: IDS.tpl503020 },
    update: {},
    create: {
      id: IDS.tpl503020,
      name: 'สูตรจัดงบ 50/30/20 (Needs / Wants / Savings)',
      description: 'แบ่ง 50% สำหรับของจำเป็น, 30% สำหรับความสุข, 20% สำหรับเก็บออม',
      rulesJson: JSON.stringify({ needs: 50, wants: 30, savings: 20 }),
      isSystem: true,
    },
  });

  // 3b. Safe idempotent reconciliation for legacy templates whose title states N/W/S ratio
  // (e.g. "40/40/20") but rulesJson still holds the pre-Sprint-2 default 50/30/20.
  const allTemplates = await prisma.budgetTemplate.findMany();
  for (const tpl of allTemplates) {
    if (tpl.id === IDS.tpl503020) continue;
    const ratioMatch = /(\d{1,2})\/(\d{1,2})\/(\d{1,2})/.exec(tpl.name);
    if (!ratioMatch) continue;
    const n = Number(ratioMatch[1]);
    const w = Number(ratioMatch[2]);
    const s = Number(ratioMatch[3]);
    if (n + w + s !== 100) continue;
    try {
      const parsed = JSON.parse(tpl.rulesJson);
      if (
        parsed &&
        typeof parsed === 'object' &&
        parsed.needs === 50 &&
        parsed.wants === 30 &&
        parsed.savings === 20 &&
        (n !== 50 || w !== 30 || s !== 20)
      ) {
        await prisma.budgetTemplate.update({
          where: { id: tpl.id },
          data: {
            rulesJson: JSON.stringify({ ...parsed, needs: n, wants: w, savings: s }),
          },
        });
      }
    } catch {
      // ignore non-JSON rules
    }
  }

  console.log('[SEED] Upserted admin account, 6 system categories, and default budget template');

  // 4. Optional Demo Accounts & Showcase Data (controlled by SEED_DEMO_DATA)
  if (seedDemoData) {
    const demoPasswordHash = await bcrypt.hash(demoPassword, 10);

    const user1 = await prisma.user.upsert({
      where: { email: 'user1@candycash.local' },
      update: {
        passwordHash: demoPasswordHash,
      },
      create: {
        id: IDS.user1,
        email: 'user1@candycash.local',
        passwordHash: demoPasswordHash,
        fullName: 'Alice Walker',
        role: 'USER',
        monthlyBudgetTarget: 12000.0,
      },
    });

    await prisma.user.upsert({
      where: { email: 'user2@candycash.local' },
      update: {
        passwordHash: demoPasswordHash,
      },
      create: {
        id: IDS.user2,
        email: 'user2@candycash.local',
        passwordHash: demoPasswordHash,
        fullName: 'Bob Smith',
        role: 'USER',
        monthlyBudgetTarget: 15000.0,
      },
    });

    const showcaseWallets = [
      { id: IDS.wCash, name: 'กระเป๋าเงินสด (Daily Cash)', walletType: 'CASH', color: '#34d399', icon: 'wallet', balance: 2500.0 },
      { id: IDS.wBank, name: 'บัญชีธนาคารหลัก (Main Bank)', walletType: 'BANK', color: '#60a5fa', icon: 'landmark', balance: 35000.0 },
      { id: IDS.wEwallet, name: 'กระเป๋า E-Wallet (TrueMoney)', walletType: 'EWALLET', color: '#fbbf24', icon: 'smartphone', balance: 3200.0 },
      { id: IDS.wShopping, name: 'กระเป๋าช้อปปิ้ง & แฟชั่น (Shopping Pocket)', walletType: 'POCKET', color: '#f472b6', icon: 'shopping-bag', balance: 4500.0 },
      { id: IDS.wVacation, name: 'กระเป๋าออมเงินเที่ยว (Vacation Savings)', walletType: 'POCKET', color: '#a78bfa', icon: 'piggy-bank', balance: 8000.0 },
      { id: IDS.wTreats, name: 'งบขนม & คาเฟ่ (Treats & Cafe)', walletType: 'POCKET', color: '#fb7185', icon: 'utensils', balance: 900.0 },
    ];

    for (const w of showcaseWallets) {
      await prisma.wallet.upsert({
        where: { id: w.id },
        update: {},
        create: {
          id: w.id,
          ownerId: user1.id,
          name: w.name,
          walletType: w.walletType,
          color: w.color,
          icon: w.icon,
          balance: w.balance,
        },
      });
    }

    const sampleTxs = [
      { id: IDS.txSalary, walletId: IDS.wBank, categoryId: IDS.catSalary, amount: 35000.0, type: 'INCOME', note: 'เงินเดือนประจำเดือน (Monthly Salary)' },
      { id: IDS.txLunch, walletId: IDS.wCash, categoryId: IDS.catFood, amount: 350.0, type: 'EXPENSE', note: 'มื้อกลางวันร้านโปรด (Lunch Treat)' },
      { id: IDS.txBoba, walletId: IDS.wTreats, categoryId: IDS.catFood, amount: 120.0, type: 'EXPENSE', note: 'ชาไข่มุกและมาการอง (Boba & Macarons)' },
      { id: IDS.txOutfit, walletId: IDS.wShopping, categoryId: IDS.catLeisure, amount: 1980.0, type: 'EXPENSE', note: 'เสื้อผ้าและของใช้ส่วนตัว (New Outfit)' },
    ];

    for (const tx of sampleTxs) {
      await prisma.transaction.upsert({
        where: { id: tx.id },
        update: {},
        create: {
          id: tx.id,
          createdById: user1.id,
          walletId: tx.walletId,
          categoryId: tx.categoryId,
          amount: tx.amount,
          type: tx.type,
          note: tx.note,
          transactionDate: new Date(),
        },
      });
    }

    // Sprint 2 showcase Budget Envelopes (non-destructive upsert via composite unique key)
    const sampleEnvelopes = [
      { id: IDS.envFood, categoryId: IDS.catFood, monthlyLimit: 3000.0, alertThresholdPercent: 80.0 },
      { id: IDS.envLeisure, categoryId: IDS.catLeisure, monthlyLimit: 2500.0, alertThresholdPercent: 80.0 },
    ];

    for (const env of sampleEnvelopes) {
      await prisma.budgetEnvelope.upsert({
        where: {
          userId_categoryId: {
            userId: user1.id,
            categoryId: env.categoryId,
          },
        },
        update: {},
        create: {
          id: env.id,
          userId: user1.id,
          categoryId: env.categoryId,
          monthlyLimit: env.monthlyLimit,
          alertThresholdPercent: env.alertThresholdPercent,
        },
      });
    }

    // Sprint 2 showcase Savings Goal Jars (non-destructive upsert)
    const sampleJars = [
      {
        id: IDS.jarJapan,
        name: 'ทริปญี่ปุ่น (Japan Trip)',
        targetAmount: 25000.0,
        currentAmount: 5000.0,
        targetDate: new Date('2027-06-01T00:00:00.000Z'),
      },
      {
        id: IDS.jarEmergency,
        name: 'กองทุนฉุกเฉิน (Emergency Fund)',
        targetAmount: 10000.0,
        currentAmount: 2500.0,
        targetDate: new Date('2027-03-01T00:00:00.000Z'),
      },
    ];

    for (const jar of sampleJars) {
      await prisma.savingsJar.upsert({
        where: { id: jar.id },
        update: {},
        create: {
          id: jar.id,
          userId: user1.id,
          name: jar.name,
          targetAmount: jar.targetAmount,
          currentAmount: jar.currentAmount,
          targetDate: jar.targetDate,
          isCompleted: jar.currentAmount >= jar.targetAmount,
        },
      });
    }

    // Sprint 3 showcase Recurring Bills (non-destructive idempotent upsert)
    const sampleBills = [
      {
        id: IDS.billRent,
        walletId: IDS.wBank,
        categoryId: IDS.catHousing,
        title: 'ค่าหอพักรายเดือน (Monthly Dorm Rent)',
        amount: 4500.0,
        dueDayOfMonth: 25,
        remindDaysBefore: 3,
      },
      {
        id: IDS.billInternet,
        walletId: IDS.wEwallet,
        categoryId: IDS.catHousing,
        title: 'ค่าอินเทอร์เน็ต & มือถือ (Internet & Mobile)',
        amount: 599.0,
        dueDayOfMonth: 15,
        remindDaysBefore: 3,
      },
    ];

    for (const bill of sampleBills) {
      await prisma.recurringBill.upsert({
        where: { id: bill.id },
        update: {},
        create: {
          id: bill.id,
          userId: user1.id,
          walletId: bill.walletId,
          categoryId: bill.categoryId,
          title: bill.title,
          amount: bill.amount,
          dueDayOfMonth: bill.dueDayOfMonth,
          remindDaysBefore: bill.remindDaysBefore,
          isActive: true,
        },
      });
    }

    console.log('[SEED] Upserted demo users, 6 showcase wallets, sample transactions, 2 budget envelopes, 2 savings jars, and 2 recurring bills');
  }

  console.log('[SEED] Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error('[SEED_ERROR] Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
