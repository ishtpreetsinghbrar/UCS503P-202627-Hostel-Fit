import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'apps/api/**/*.test.ts',
      'apps/web/src/**/*.test.ts',
      'packages/**/*.test.ts',
    ],
    clearMocks: true,
    exclude: ['**/node_modules/**', '**/*.db.test.ts'],
    restoreMocks: true,
  },
});
