import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  createRecurringBill,
  listUserRecurringBills,
  RecurringBillServiceError,
} from '@/services/recurring-bill-service';

export async function GET(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const referenceDate = searchParams.get('referenceDate');
    const result = await listUserRecurringBills(auth.session.userId, referenceDate);
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof RecurringBillServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Failed to load recurring bills', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const created = await createRecurringBill(auth.session.userId, {
      title: body.title,
      amount: body.amount,
      walletId: body.walletId,
      categoryId: body.categoryId,
      dueDayOfMonth: body.dueDayOfMonth,
      remindDaysBefore: body.remindDaysBefore,
    });
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err) {
    if (err instanceof RecurringBillServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid recurring bill payload', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
