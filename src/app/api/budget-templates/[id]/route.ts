import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/request-auth';
import { prisma } from '@/lib/prisma';
import { CORE_BUDGET_TEMPLATE_IDS } from '@/lib/envelope-helpers';

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireAdminSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = context.params;

  if (CORE_BUDGET_TEMPLATE_IDS.has(id)) {
    return NextResponse.json(
      {
        success: false,
        error: 'Core starter budget template cannot be deleted',
        code: 'CORE_TEMPLATE_PROTECTED',
      },
      { status: 409 }
    );
  }

  const template = await prisma.budgetTemplate.findUnique({ where: { id } });
  if (!template) {
    return NextResponse.json(
      { success: false, error: 'Budget template not found', code: 'TEMPLATE_NOT_FOUND' },
      { status: 404 }
    );
  }

  await prisma.budgetTemplate.delete({ where: { id } });

  return NextResponse.json({
    success: true,
    data: { id, deleted: true },
  });
}
