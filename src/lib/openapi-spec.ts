/**
 * Concise OpenAPI 3.1.0 Specification Summary for CandyCash (TD-03).
 * Covers all Sprint 1-3 REST API endpoints, bidirectional RBAC roles (BR-03),
 * and standard JSON error codes without exposing any secrets or user data.
 */

export function buildCandyCashOpenApiSpec() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'CandyCash REST API (Smart Personal Money & Expense Logging System)',
      version: '3.0.0',
      description:
        'Complete Sprint 1-3 REST API specification for CandyCash (CPE 334, Team maimuu). Enforces HttpOnly HS256 JWT authentication (NFR-01), bidirectional USER/ADMIN privacy isolation (BR-03), atomic overdraft protection (BR-02), 7-day lifecycle cutoffs (BR-05a/05b), PIN-locked spending folders (BR-09), fiscal month-end closing lock (BR-08), recurring bills (F-10), and analytics/CSV export (F-11).',
    },
    servers: [{ url: '/', description: 'Current CandyCash Deployment Origin' }],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'candycash_session',
          description: 'HttpOnly SameSite=Lax HS256 JWT session cookie issued by POST /api/auth/login',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          required: ['success', 'error'],
          properties: {
            success: { type: 'boolean', const: false },
            error: { type: 'string' },
            code: { type: 'string' },
            details: { type: 'object' },
          },
        },
      },
    },
    security: [{ cookieAuth: [] }],
    paths: {
      '/api/health': {
        get: { summary: 'Liveness probe (public)', security: [], responses: { '200': { description: 'Service OK' } } },
      },
      '/api/ready': {
        get: {
          summary: 'Readiness probe verifying PostgreSQL connectivity (public)',
          security: [],
          responses: { '200': { description: 'Database connected' }, '503': { description: 'Database unavailable' } },
        },
      },
      '/api/auth/login': {
        post: { summary: 'Authenticate USER or ADMIN and issue HttpOnly JWT cookie (F-01)', security: [], responses: { '200': { description: 'Authenticated' }, '401': { description: 'Invalid credentials' } } },
      },
      '/api/auth/me': {
        get: { summary: 'Return current authenticated session identity and role (F-01)', responses: { '200': { description: 'Current user' }, '401': { description: 'Unauthenticated' } } },
      },
      '/api/auth/logout': {
        post: { summary: 'Clear session cookie (F-01)', responses: { '200': { description: 'Logged out' } } },
      },
      '/api/categories': {
        get: { summary: 'List system & user categories (USER or ADMIN)', responses: { '200': { description: 'Category list' } } },
        post: { summary: 'Create system category (ADMIN only, 409 on duplicate)', responses: { '201': { description: 'Created' }, '403': { description: 'USER forbidden' }, '409': { description: 'Duplicate category' } } },
      },
      '/api/categories/{id}': {
        delete: { summary: 'Safe-delete custom category (ADMIN only, 409 CORE_CATEGORY_PROTECTED / CATEGORY_IN_USE)', responses: { '200': { description: 'Deleted' }, '409': { description: 'Protected or referenced' } } },
      },
      '/api/budget-templates': {
        get: { summary: 'List starter budget templates (USER or ADMIN)', responses: { '200': { description: 'Template list' } } },
        post: { summary: 'Create custom-ratio budget template (ADMIN only, POL-04)', responses: { '201': { description: 'Created' }, '403': { description: 'USER forbidden' } } },
      },
      '/api/wallets': {
        get: { summary: 'List owned wallets with sanitized PIN metadata (USER only, BR-03/BR-09)', responses: { '200': { description: 'Sanitized wallets' }, '403': { description: 'ADMIN forbidden' } } },
        post: { summary: 'Create wallet with initialBalance >= 0 (F-02, USER only)', responses: { '201': { description: 'Created' } } },
      },
      '/api/wallets/{id}/archive': {
        patch: { summary: 'Double-check archive wallet (confirmed: true, BR-06)', responses: { '200': { description: 'Archived' } } },
      },
      '/api/wallets/{id}/pin': {
        post: { summary: 'Set or update 4-6 digit bcrypt PIN lock (F-09b, BR-09)', responses: { '200': { description: 'Locked without exposing internal PIN hash' } } },
      },
      '/api/wallets/{id}/unlock': {
        post: { summary: 'Verify PIN and unlock spending folder (F-09b, BR-09)', responses: { '200': { description: 'Unlocked' }, '403': { description: 'Invalid PIN' } } },
      },
      '/api/wallets/batch-archive': {
        post: { summary: 'Atomic all-or-nothing multi-select batch archive (F-09b, BR-10)', responses: { '200': { description: 'Batch archived' }, '403': { description: 'Foreign wallet abort' } } },
      },
      '/api/wallets/{id}/unarchive': {
        post: { summary: 'Reversible unarchive preserving isLocked state (F-09b, BR-10)', responses: { '200': { description: 'Restored to active' } } },
      },
      '/api/transactions': {
        get: { summary: 'List filtered user ledger entries across 5 types (F-03, F-06, NFR-04 indexed)', responses: { '200': { description: 'Transaction list' } } },
        post: { summary: 'Create atomic INCOME/EXPENSE with BR-02 overdraft (422), F-07 over-budget (409), BR-08 fiscal lock (422), and BR-09 PIN guard (403)', responses: { '201': { description: 'Created' }, '403': { description: 'PIN required' }, '409': { description: 'Over-budget confirmation required' }, '422': { description: 'Overdraft or closed period' } } },
      },
      '/api/transactions/{id}/move': {
        post: { summary: 'Double-check move transaction between owned wallets (F-04, BR-04, BR-08)', responses: { '200': { description: 'Moved' }, '400': { description: 'Single-leg transfer rejected' }, '422': { description: 'Insufficient balance or closed period' } } },
      },
      '/api/transactions/{id}/cancel': {
        post: { summary: 'Double-check cancel within 7-day window (F-04, BR-05a, BR-06, BR-08)', responses: { '200': { description: 'Cancelled to Trash' }, '422': { description: 'Window expired or period closed' } } },
      },
      '/api/transactions/{id}/restore': {
        post: { summary: 'Double-check restore from Trash within 7-day window (F-05, BR-05b, BR-08, BR-09)', responses: { '200': { description: 'Restored' } } },
      },
      '/api/transactions/export': {
        get: { summary: 'Export user transactions as UTF-8 BOM RFC-4180 CSV with formula injection escape (F-11, BR-03)', responses: { '200': { description: 'text/csv download' }, '403': { description: 'ADMIN forbidden' } } },
      },
      '/api/trash': {
        get: { summary: 'List cancelled transactions with 7-day restore window metadata (F-05)', responses: { '200': { description: 'Trash history' } } },
      },
      '/api/budget': {
        get: { summary: 'Compute Daily Safe-to-Spend excluding transfers & savings allocations (F-06, BR-07)', responses: { '200': { description: 'Budget summary' } } },
        patch: { summary: 'Update monthly budget target (F-06)', responses: { '200': { description: 'Updated' } } },
      },
      '/api/envelopes': {
        get: { summary: 'List category budget envelopes with 3-tier SAFE/WARNING/EXCEEDED status (F-07)', responses: { '200': { description: 'Envelope list' } } },
        post: { summary: 'Create monthly EXPENSE category envelope (F-07)', responses: { '201': { description: 'Created' }, '409': { description: 'Duplicate envelope' } } },
      },
      '/api/envelopes/{id}': {
        patch: { summary: 'Update envelope limit/threshold (F-07)', responses: { '200': { description: 'Updated' } } },
        delete: { summary: 'Delete envelope rule without deleting transactions (F-07)', responses: { '200': { description: 'Deleted' } } },
      },
      '/api/transfers': {
        get: { summary: 'List inter-wallet transfer history (F-08)', responses: { '200': { description: 'Transfers' } } },
        post: { summary: 'Execute atomic dual-leg inter-wallet transfer excluded from expenses (F-08, BR-02, BR-07, BR-08, BR-09)', responses: { '201': { description: 'Transfer committed' }, '422': { description: 'Insufficient balance or closed period' } } },
      },
      '/api/savings-jars': {
        get: { summary: 'List savings jars with deterministic Target Predictor metrics (F-09a)', responses: { '200': { description: 'Savings jars' } } },
        post: { summary: 'Create savings goal jar (F-09a)', responses: { '201': { description: 'Created' } } },
      },
      '/api/savings-jars/{id}/allocate': {
        post: { summary: 'Atomically allocate wallet funds into a savings jar excluded from expenses (F-09a, BR-07, BR-08, BR-09)', responses: { '200': { description: 'Allocated' } } },
      },
      '/api/fiscal-periods': {
        get: { summary: 'List user fiscal month-end lock states (F-12, USER only)', responses: { '200': { description: 'Fiscal periods' } } },
      },
      '/api/fiscal-periods/close': {
        post: { summary: 'Close a fiscal month (BR-08, blocks 6 mutation paths with 422 PERIOD_CLOSED)', responses: { '200': { description: 'Closed' } } },
      },
      '/api/fiscal-periods/{id}/request-unlock': {
        post: { summary: 'Submit unlock reason to Admin queue while period remains locked (F-12, AC-32)', responses: { '200': { description: 'UNLOCK_REQUESTED' } } },
      },
      '/api/admin/fiscal-periods/requests': {
        get: { summary: 'Privacy-safe Admin unlock queue exposing strictly period metadata & reason with zero financial data (F-12, ADMIN only, BR-03)', responses: { '200': { description: 'Metadata-only queue' }, '403': { description: 'USER forbidden' } } },
      },
      '/api/admin/fiscal-periods/{id}/unlock': {
        post: { summary: 'Approve unlock request and reopen fiscal period to OPEN (F-12, ADMIN only)', responses: { '200': { description: 'Reopened' }, '403': { description: 'USER self-unlock forbidden' } } },
      },
      '/api/recurring-bills': {
        get: { summary: 'List recurring bills with due-day clamping (1..31) and status badges (F-10, USER only)', responses: { '200': { description: 'Recurring bill list' }, '403': { description: 'ADMIN forbidden' } } },
        post: { summary: 'Create recurring monthly EXPENSE bill template (F-10, USER only)', responses: { '201': { description: 'Created' } } },
      },
      '/api/recurring-bills/{id}': {
        patch: { summary: 'Update or pause recurring bill (F-10, owner only)', responses: { '200': { description: 'Updated' } } },
        delete: { summary: 'Delete recurring bill template (F-10, owner only)', responses: { '200': { description: 'Deleted' } } },
      },
      '/api/recurring-bills/{id}/pay': {
        post: { summary: 'Double-check atomic bill payment with duplicate-month 409 guard and cross-feature BR-02/06/08/09/F-07 guards (F-10)', responses: { '200': { description: 'Paid & expense recorded' }, '409': { description: 'Already paid or over-budget' }, '422': { description: 'Overdraft or closed period' } } },
      },
      '/api/analytics/summary': {
        get: { summary: 'Monthly cashflow, daily series, category shares, and MoM deltas excluding transfers & savings (F-11, BR-07, NFR-04)', responses: { '200': { description: 'Analytics summary' }, '403': { description: 'ADMIN forbidden' } } },
      },
      '/api/docs': {
        get: { summary: 'OpenAPI 3.1.0 API specification summary (TD-03, authenticated USER or ADMIN)', responses: { '200': { description: 'OpenAPI 3.1.0 JSON' }, '401': { description: 'Unauthenticated' } } },
      },
    },
  };
}
