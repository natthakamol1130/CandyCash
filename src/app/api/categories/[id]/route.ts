import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/request-auth';
import { prisma } from '@/lib/prisma';
import { CORE_SYSTEM_CATEGORY_IDS } from '@/lib/envelope-helpers';

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireAdminSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = context.params;

  // POL-04: Protect the 6 core seeded system categories from deletion
  if (CORE_SYSTEM_CATEGORY_IDS.has(id)) {
    return NextResponse.json(
      {
        success: false,
        error: 'Core system categories cannot be deleted',
        code: 'CORE_CATEGORY_PROTECTED',
      },
      { status: 409 }
    );
  }

  const category = await prisma.category.findUnique({ where: { id } });
  if (!category) {
    return NextResponse.json(
      { success: false, error: 'Category not found', code: 'CATEGORY_NOT_FOUND' },
      { status: 404 }
    );
  }

  // POL-04 + Sprint 3: Prevent deleting categories referenced by transactions, envelopes, or recurring bills
  const [txCount, envCount, billCount] = await Promise.all([
    prisma.transaction.count({ where: { categoryId: id } }),
    prisma.budgetEnvelope.count({ where: { categoryId: id } }),
    prisma.recurringBill.count({ where: { categoryId: id } }),
  ]);

  if (txCount > 0 || envCount > 0 || billCount > 0) {
    return NextResponse.json(
      {
        success: false,
        error: 'Cannot delete category while it is referenced by transactions, budget envelopes, or recurring bills',
        code: 'CATEGORY_IN_USE',
      },
      { status: 409 }
    );
  }

  await prisma.category.delete({ where: { id } });

  return NextResponse.json({
    success: true,
    data: { id, deleted: true },
  });
}
