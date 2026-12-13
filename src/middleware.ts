import { NextRequest, NextResponse } from 'next/server';
import { verifySessionToken } from '@/lib/auth';

const PERSONAL_USER_API_PREFIXES = [
  '/api/wallets',
  '/api/transactions',
  '/api/trash',
  '/api/budget',
  '/api/envelopes',
  '/api/transfers',
  '/api/savings-jars',
  '/api/fiscal-periods',
  '/api/recurring-bills',
  '/api/analytics',
];

function matchesRoutePrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Public paths that do not require authentication
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api/auth/login') ||
    pathname === '/api/health' ||
    pathname === '/api/ready' ||
    pathname === '/login' ||
    pathname === '/' ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get('candycash_session')?.value;

  // Protect all API routes under /api/ (except auth/login)
  if (pathname.startsWith('/api/')) {
    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Session token required' },
        { status: 401 }
      );
    }

    const session = await verifySessionToken(token);
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Invalid or expired token' },
        { status: 401 }
      );
    }

    // Role-Based Guard: restrict /api/admin/* to ADMIN only
    if (matchesRoutePrefix(pathname, '/api/admin') && session.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Admin access required' },
        { status: 403 }
      );
    }

    // Bidirectional Role-Based Guard (BR-03): restrict personal financial routes to USER only
    // Uses boundary-safe prefix matching so `/api/budget` does NOT collide with `/api/budget-templates`.
    if (
      PERSONAL_USER_API_PREFIXES.some((prefix) => matchesRoutePrefix(pathname, prefix)) &&
      session.role !== 'USER'
    ) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Personal financial access restricted to USER role' },
        { status: 403 }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
