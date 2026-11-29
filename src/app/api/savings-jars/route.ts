import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  createUserSavingsJar,
  listUserSavingsJars,
  SavingsJarServiceError,
} from '@/services/savings-jar-service';

export async function GET(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  const data = await listUserSavingsJars(auth.session.userId);
  return NextResponse.json({ success: true, data });
}

export async function POST(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await req.json();
    const created = await createUserSavingsJar(auth.session.userId, {
      name: body.name,
      targetAmount: body.targetAmount,
      targetDate: body.targetDate,
    });
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err) {
    if (err instanceof SavingsJarServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Invalid savings jar payload', code: 'BAD_REQUEST' },
      { status: 400 }
    );
  }
}
