import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  deleteUserSavingsJar,
  SavingsJarServiceError,
  updateUserSavingsJar,
} from '@/services/savings-jar-service';

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const updated = await updateUserSavingsJar(auth.session.userId, context.params.id, {
      name: body.name,
      targetAmount: body.targetAmount,
      targetDate: body.targetDate,
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    if (err instanceof SavingsJarServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid savings jar update payload', code: 'BAD_REQUEST' },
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
    const body = await req.json().catch(() => ({}));
    const result = await deleteUserSavingsJar(
      auth.session.userId,
      context.params.id,
      body.confirmed
    );
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof SavingsJarServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Failed to delete savings jar', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
