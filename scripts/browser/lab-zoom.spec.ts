import { chromium, expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  labBenchmark,
  labKinds,
} from '../../packages/contracts/src/laboratory';

// Browser-level zoom is separate from CSS zoom and font scaling. No login or
// private data enters this disposable browser profile.
test('research charts reflow at Chromium native 200% zoom', async ({
  baseURL,
}) => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    viewport: null,
    args: ['--window-size=1440,950'],
  });
  try {
    const root = new URL(
      '../../ml/reference/experimental-v02/',
      import.meta.url,
    );
    const benchmark = labBenchmark.parse(
      JSON.parse(await readFile(new URL('benchmark.json', root), 'utf8')),
    );
    const models = await Promise.all(
      benchmark.runs.flatMap(({ seed }) =>
        labKinds.map(async (kind) => ({
          seed,
          kind,
          model: JSON.parse(
            await readFile(
              new URL('models/' + seed + '/' + kind + '.json', root),
              'utf8',
            ),
          ),
        })),
      ),
    );
    await context.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      const fixtures: Record<string, unknown> = {
        '/api/v1/auth/session': {
          user: {
            id: '114ab73f-fcea-46ed-a771-86cd1340cd62',
            role: 'ADMIN',
            email: 'zoom@example.invalid',
          },
        },
        '/api/v1/auth/csrf': { csrfToken: '0'.repeat(64) },
        '/api/v1/admin/ai-lab/research': { benchmark, models },
      };
      await route.fulfill({
        status: Object.hasOwn(fixtures, path) ? 200 : 404,
        json: fixtures[path] ?? {},
      });
    });
    const page = await context.newPage();
    await page.goto(baseURL + '/workspace/ai-lab#overview');
    await expect(
      page.getByText(/Pilot enrollment and comparison collection are disabled/),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /enroll|export|recruit/i }),
    ).toHaveCount(0);
    await page
      .getByRole('navigation', { name: 'Research laboratory sections' })
      .getByRole('link', { name: 'Benchmark analytics' })
      .click();
    await expect(page.getByRole('table')).toBeVisible();
    const width = await page.evaluate(() => innerWidth);
    const settings = await context.newPage();
    await settings.goto('chrome://settings/appearance');
    await settings.evaluate(() =>
      (
        globalThis as unknown as {
          chrome: { settingsPrivate: { setDefaultZoom: (v: number) => void } };
        }
      ).chrome.settingsPrivate.setDefaultZoom(2),
    );
    await page.bringToFront();
    await expect
      .poll(() => page.evaluate(() => innerWidth))
      .toBeLessThanOrEqual(Math.ceil(width / 2) + 1);
    for (const name of [
      'Benchmark analytics',
      'Training analytics',
      'Architecture and explainability',
    ]) {
      await page
        .getByRole('navigation', { name: 'Research laboratory sections' })
        .getByRole('link', { name })
        .click();
      await expect(
        page.getByRole('heading', { name, exact: true }),
      ).toBeVisible();
      if (name === 'Architecture and explainability') {
        await page.getByLabel('Inspect architecture').selectOption('neural');
        const network = page.getByRole('img', {
          name: /neural network, 9 to 8 to 4 to 1/,
        });
        await expect(network.locator('circle')).toHaveCount(22);
        await expect(network.locator('line')).toHaveCount(108);
      }
      if (name === 'Training analytics') {
        const chart = page.getByRole('img', {
          name: /raw training and validation loss curves/,
        });
        await expect(chart.getByText('Epoch', { exact: true })).toBeVisible();
        await expect(chart.getByText('Loss', { exact: true })).toBeVisible();
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  } finally {
    await context.close();
  }
});
