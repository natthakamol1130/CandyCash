import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  deleteUserEnvelope,
  EnvelopeServiceError,
  updateUserEnvelope,
} from '@/services/envelope-service';

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const updated = await updateUserEnvelope(auth.session.userId, context.params.id, {
      monthlyLimit: body.monthlyLimit,
      alertThresholdPercent: body.alertThresholdPercent,
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    if (err instanceof EnvelopeServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid budget envelope update', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const result = await deleteUserEnvelope(auth.session.userId, context.params.id);
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof EnvelopeServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Failed to delete budget envelope', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
