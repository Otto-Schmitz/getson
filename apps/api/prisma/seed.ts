/**
 * Database seed (CLAUDE.md §5.6 / §11 step 2).
 *
 * Phase 1: STUB. The real seed will bootstrap the GetSon "system platform",
 * the `getson:superadmin` role, and the first admin user from environment
 * variables. That depends on argon2 hashing + the auth domain (Phase 2/3), so
 * it is intentionally deferred here.
 *
 * Run with: pnpm --filter @getson/api db:seed
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  // TODO(phase-2/3): create default org, system platform, getson:superadmin
  // role, and the bootstrap admin user (password via env, hashed with argon2id).
  console.log('[seed] stub — nothing to seed yet (deferred to Phase 2/3).');
}

main()
  .catch((err) => {
    console.error('[seed] failed:', err);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
