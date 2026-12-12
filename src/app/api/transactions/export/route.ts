import { NextRequest, NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/request-auth';
import {
  AnalyticsServiceError,
  exportUserTransactionsCsv,
} from '@/services/analytics-service';

export async function GET(req: NextRequest) {
  const auth = await requireUserSession(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const { csv, filename } = await exportUserTransactionsCsv(auth.session.userId, {
      startDate: searchParams.get('startDate'),
      endDate: searchParams.get('endDate'),
      walletId: searchParams.get('walletId'),
      type: searchParams.get('type'),
      includeCancelled: searchParams.get('includeCancelled') === 'true',
    });

    const csvBytes = new TextEncoder().encode(csv);
    return new NextResponse(csvBytes, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    if (err instanceof AnalyticsServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { success: false, error: 'Failed to export transactions CSV', code: 'INTERNAL_ERROR' },
      { status: 500 }
    );
  }
}
