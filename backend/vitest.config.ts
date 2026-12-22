import { defineConfig } from 'vitest/config';

// Integration tests share a dedicated test PostgreSQL database, so files run sequentially.
export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    testTimeout: 15000,
  },
});
