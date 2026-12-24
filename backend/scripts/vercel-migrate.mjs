/**
 * Runs idempotent migrations + Round 2 demo seed ONLY during Vercel production builds.
 * Prefers the unpooled Neon connection string so DDL and pg_advisory_lock avoid PgBouncer issues.
 * Skips safely on local builds and preview deployments.
 */
import { execFileSync } from 'node:child_process';

if (process.env.VERCEL_ENV !== 'production') {
  console.log('[vercel-migrate] Skipping (VERCEL_ENV is not production).');
  process.exit(0);
}

const directUrl =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL;

if (!directUrl) {
  console.error('[vercel-migrate] Missing DATABASE_URL in production build environment.');
  process.exit(1);
}

const env = { ...process.env, DATABASE_URL: directUrl };
console.log('[vercel-migrate] Running migrations on production Postgres...');
execFileSync('node', ['dist/db/migrate.js'], { stdio: 'inherit', env });
console.log('[vercel-migrate] Running idempotent seed on production Postgres...');
execFileSync('node', ['dist/db/seed.js'], { stdio: 'inherit', env });
console.log('[vercel-migrate] Done.');
