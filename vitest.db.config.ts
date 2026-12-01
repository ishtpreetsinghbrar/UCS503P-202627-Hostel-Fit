import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'packages/db/test/**/*.db.test.ts',
      'apps/api/test/**/*.db.test.ts',
    ],
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
