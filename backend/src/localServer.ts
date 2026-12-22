/**
 * HTTP server entrypoint with graceful shutdown.
 */
import { createApp } from './createApp.js';
import { env } from './config/env.js';
import { closePool } from './config/db.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`[api] Joineazy Campus backend listening on http://localhost:${env.PORT}`);
});

function shutdown(signal: string) {
  console.log(`[api] Received ${signal}, shutting down cleanly...`);
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
