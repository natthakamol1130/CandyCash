import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import { batchArchiveUserWallets, ServiceError } from '@/services/wallet-service';

export async function POST(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json().catch(() => ({}));
    const result = await batchArchiveUserWallets(
      auth.session.userId,
      body.walletIds,
      body.confirmed
    );
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof ServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Failed to batch archive wallets', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
