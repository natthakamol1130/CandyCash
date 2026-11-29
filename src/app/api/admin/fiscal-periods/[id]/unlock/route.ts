import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/request-auth';
import {
  adminUnlockFiscalPeriod,
  FiscalPeriodServiceError,
} from '@/services/fiscal-period-service';

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireAdminSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const unlocked = await adminUnlockFiscalPeriod(
      auth.session.userId,
      context.params.id,
      body.confirmed
    );
    return NextResponse.json({ success: true, data: unlocked });
  } catch (err) {
    if (err instanceof FiscalPeriodServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid unlock approval payload', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
