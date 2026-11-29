import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  allocateToSavingsJar,
  SavingsJarServiceError,
} from '@/services/savings-jar-service';

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const numericAmount =
      typeof body.amount === 'number' ? body.amount : Number(body.amount);

    const result = await allocateToSavingsJar(auth.session.userId, context.params.id, {
      walletId: body.walletId,
      amount: numericAmount,
      note: body.note,
      transactionDate: body.transactionDate,
      pin: body.pin,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof SavingsJarServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid savings allocation payload', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
