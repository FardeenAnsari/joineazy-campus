/**
 * Shared PostgreSQL connection pool.
 * Uses a single Pool instance across modules so connections are reused safely.
 */
import pg from 'pg';
import { env } from './env.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 15,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

// Log unexpected idle-client errors instead of crashing silently.
pool.on('error', (err) => {
  console.error('[db] Unexpected idle client error:', err.message);
});

/** Run a callback inside a PostgreSQL transaction with automatic commit/rollback. */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
