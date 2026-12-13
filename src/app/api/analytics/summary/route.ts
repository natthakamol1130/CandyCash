import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  AnalyticsServiceError,
  getUserAnalyticsSummary,
} from '@/services/analytics-service';

export async function GET(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const month = searchParams.get('month');
    const summary = await getUserAnalyticsSummary(auth.session.userId, month);
    return NextResponse.json({ success: true, data: summary });
  } catch (err) {
    if (err instanceof AnalyticsServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Failed to load analytics summary', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
