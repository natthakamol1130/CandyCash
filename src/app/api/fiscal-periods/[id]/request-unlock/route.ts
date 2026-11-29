import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  FiscalPeriodServiceError,
  requestFiscalPeriodUnlock,
} from '@/services/fiscal-period-service';

export async function POST(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const updated = await requestFiscalPeriodUnlock(
      auth.session.userId,
      context.params.id,
      body.reason
    );
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    if (err instanceof FiscalPeriodServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid unlock request payload', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
