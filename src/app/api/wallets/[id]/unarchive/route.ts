import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import { unarchiveUserWallet, ServiceError } from '@/services/wallet-service';

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json().catch(() => ({}));
    const updated = await unarchiveUserWallet(
      auth.session.userId,
      context.params.id,
      body.confirmed
    );
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    if (err instanceof ServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Failed to restore archived wallet', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
