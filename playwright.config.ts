import { defineConfig, devices } from '@playwright/test';

import { portalTestUrls } from './scripts/browser/test-origins';

export default defineConfig({
  globalSetup: './scripts/browser/verify-portals.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'list',
  use: { trace: 'retain-on-failure' },
  projects: [
    ...(process.env.HOSTELFIT_CROSS_BROWSER === '1'
      ? (['firefox', 'webkit'] as const).flatMap((browserName) =>
          (['admin', 'web'] as const).map((app) => ({
            name: app + '-' + browserName,
            testDir: './apps/' + app + '/e2e',
            use: {
              browserName,
              baseURL: portalTestUrls[app],
            },
          })),
        )
      : []),
    {
      name: 'offline-showcase',
      testDir: './scripts/browser',
      use: { browserName: 'chromium', baseURL: portalTestUrls.admin },
    },
    {
      name: 'admin-chromium',
      testDir: './apps/admin/e2e',
      use: { ...devices['Desktop Chrome'], baseURL: portalTestUrls.admin },
    },
    {
      name: 'student-chromium',
      testDir: './apps/web/e2e',
      use: { ...devices['Desktop Chrome'], baseURL: portalTestUrls.web },
    },
  ],
  webServer: [
    {
      command:
        'pnpm --filter @hostelfit/admin exec next start --hostname 127.0.0.1 --port ' +
        new URL(portalTestUrls.admin).port,
      url: portalTestUrls.admin,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command:
        'pnpm --filter @hostelfit/web exec next start --hostname 127.0.0.1 --port ' +
        new URL(portalTestUrls.web).port,
      url: portalTestUrls.web,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
