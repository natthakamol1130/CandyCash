import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/request-auth';
import { listAdminUnlockRequests } from '@/services/fiscal-period-service';

export async function GET(req: NextRequest) {
  const auth = await requireAdminSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  const data = await listAdminUnlockRequests();
  return NextResponse.json({ success: true, data });
}
