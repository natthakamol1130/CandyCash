import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  createUserEnvelope,
  EnvelopeServiceError,
  listUserEnvelopes,
} from '@/services/envelope-service';

export async function GET(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const month = req.nextUrl.searchParams.get('month') || undefined;
    const data = await listUserEnvelopes(auth.session.userId, month);
    return NextResponse.json({ success: true, data });
  } catch (err) {
    if (err instanceof EnvelopeServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Failed to load budget envelopes', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const created = await createUserEnvelope(auth.session.userId, {
      categoryId: body.categoryId,
      monthlyLimit: body.monthlyLimit,
      alertThresholdPercent: body.alertThresholdPercent,
    });

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err) {
    if (err instanceof EnvelopeServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid budget envelope payload', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
