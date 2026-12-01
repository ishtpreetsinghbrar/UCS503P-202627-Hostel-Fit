/// <reference lib="dom" />
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
function render(mode: 'development' | 'production') {
  return spawnSync(
    process.execPath,
    ['--import', 'tsx', 'apps/api/scripts/mealrank-demo.ts'],
    {
      encoding: 'utf8',
      windowsHide: true,
      env: { ...process.env, NODE_ENV: mode, HOSTELFIT_MEALRANK_DEMO: '1' },
    },
  );
}
test('offline synthetic showcase renders approved ranking, explanations and cold start', async ({
  page,
}) => {
  const result = render('development');
  expect(result.status).toBe(0);
  const dir = resolve('.cache/phase10b');
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, 'mealrank.html');
  writeFileSync(file, result.stdout);
  await page.goto(pathToFileURL(file).href);
  await expect(page.getByText(/72\. Pairwise accuracy: 66.7%/)).toBeVisible();
  await expect(page.getByText(/Food 0 · preference score 1.529/)).toBeVisible();
  await page.getByText('Largest score contributions').first().focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByText(/Earlier simulated choices:/).first(),
  ).toBeVisible();
  await expect(page.getByText(/Insufficient simulated history/)).toBeVisible();
  for (const width of [1440, 768, 360]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: resolve(dir, 'showcase-' + width + '.png'),
      fullPage: true,
    });
  }
});
test('production refuses demonstration generation even with the opt-in flag', async ({
  page,
}) => {
  const result = render('production');
  expect(result.status).not.toBe(0);
  expect(result.stdout).toBe('');
  expect(result.stderr).toContain('Local MealRank demo is disabled');
  expect((await page.goto('/workspace/mealrank'))?.status()).toBe(404);
});
