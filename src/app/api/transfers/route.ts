import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  createInterWalletTransfer,
  listUserTransfers,
  TransferServiceError,
} from '@/services/transfer-service';

export async function GET(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  const data = await listUserTransfers(auth.session.userId);
  return NextResponse.json({ success: true, data });
}

export async function POST(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const numericAmount =
      typeof body.amount === 'number' ? body.amount : Number(body.amount);

    const result = await createInterWalletTransfer(auth.session.userId, {
      fromWalletId: body.fromWalletId,
      toWalletId: body.toWalletId,
      amount: numericAmount,
      note: body.note,
      transactionDate: body.transactionDate,
      pin: body.pin,
    });

    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (err) {
    if (err instanceof TransferServiceError) {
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
      { success: false, error: 'Invalid transfer request', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
