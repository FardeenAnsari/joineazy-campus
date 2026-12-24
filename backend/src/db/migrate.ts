/**
 * Versioned SQL migration runner.
 * Tracks applied files in schema_migrations so repeated runs are safe and idempotent.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, closePool } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations(): Promise<string[]> {
  const client = await pool.connect();
  const applied: string[] = [];
  const LOCK_ID = 8421002;

  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id SERIAL PRIMARY KEY,
        filename VARCHAR(255) UNIQUE NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationsDir = path.join(__dirname, 'migrations');
    const files = (await fs.readdir(migrationsDir))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    const existing = await client.query<{ filename: string }>('SELECT filename FROM schema_migrations');
    const alreadyApplied = new Set(existing.rows.map((r) => r.filename));

    for (const filename of files) {
      if (alreadyApplied.has(filename)) continue;

      const sql = await fs.readFile(path.join(migrationsDir, filename), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
        await client.query('COMMIT');
        applied.push(filename);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => {});
    client.release();
  }

  return applied;
}

// Execute directly when invoked via CLI (`npm run db:migrate`).
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  runMigrations()
    .then((applied) => {
      console.log(
        applied.length > 0
          ? `[migrate] Applied: ${applied.join(', ')}`
          : '[migrate] Schema is already up to date.'
      );
    })
    .catch((err) => {
      console.error('[migrate] Failed:', err);
      process.exitCode = 1;
    })
    .finally(() => closePool());
}
