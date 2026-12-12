import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  deleteRecurringBill,
  RecurringBillServiceError,
  updateRecurringBill,
} from '@/services/recurring-bill-service';

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const updated = await updateRecurringBill(auth.session.userId, context.params.id, {
      title: body.title,
      amount: body.amount,
      walletId: body.walletId,
      categoryId: body.categoryId,
      dueDayOfMonth: body.dueDayOfMonth,
      remindDaysBefore: body.remindDaysBefore,
      isActive: body.isActive,
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    if (err instanceof RecurringBillServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid recurring bill update', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const result = await deleteRecurringBill(auth.session.userId, context.params.id);
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof RecurringBillServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Failed to delete recurring bill', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
