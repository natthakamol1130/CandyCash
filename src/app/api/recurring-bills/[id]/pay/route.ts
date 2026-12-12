import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  payRecurringBill,
  RecurringBillServiceError,
} from '@/services/recurring-bill-service';

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const result = await payRecurringBill(auth.session.userId, context.params.id, {
      confirmed: body.confirmed,
      walletId: body.walletId,
      pin: body.pin,
      overBudgetConfirmed: body.overBudgetConfirmed,
      transactionDate: body.transactionDate,
    });
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof RecurringBillServiceError) {
      return NextResponse.json(
        {
          success: false,
          error: err.message,
          code: err.code,
          ...(err.details ? { details: err.details } : {}),
        },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid bill payment request', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
