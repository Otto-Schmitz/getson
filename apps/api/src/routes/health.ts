import type { FastifyInstance } from 'fastify';

/**
 * Operational health checks (CLAUDE.md §5.6).
 *  - /healthz : liveness — the process is up and serving.
 *  - /readyz  : readiness — dependencies (DB, Redis) are reachable.
 *
 * Phase 1 ships /healthz as a static OK. /readyz is stubbed and will be wired
 * to real Postgres/Redis pings once those clients exist (Phase 2+).
 */
export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/healthz', async () => ({ status: 'ok' }));

  app.get('/readyz', async () => ({
    status: 'ok',
    checks: {
      // TODO(phase-2): replace with real pings once Prisma/Redis are wired.
      database: 'unknown',
      redis: 'unknown',
    },
  }));
}
