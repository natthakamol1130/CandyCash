import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  closeFiscalPeriod,
  FiscalPeriodServiceError,
} from '@/services/fiscal-period-service';

export async function POST(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const closed = await closeFiscalPeriod(
      auth.session.userId,
      body.year,
      body.month,
      body.confirmed
    );
    return NextResponse.json({ success: true, data: closed });
  } catch (err) {
    if (err instanceof FiscalPeriodServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid fiscal period close payload', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
