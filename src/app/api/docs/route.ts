import { NextRequest, NextResponse } from 'next/server';
import { requireAnySession } from '@/lib/request-auth';
import { buildCandyCashOpenApiSpec } from '@/lib/openapi-spec';

/**
 * GET /api/docs (TD-03)
 * Protected OpenAPI 3.1.0 specification summary accessible to authenticated USER and ADMIN sessions (NFR-01).
 */
export async function GET(req: NextRequest) {
  const auth = await requireAnySession(req);
  if (auth.errorResponse) return auth.errorResponse;

  return NextResponse.json(buildCandyCashOpenApiSpec(), {
    status: 200,
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
