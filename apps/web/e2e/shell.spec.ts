import { test, expect } from '@playwright/test';

test('student portal loads without browser errors and exposes baseline headers', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Mess Calorie & Workout Tracker',
  );
  await expect(page.getByText('HostelFit', { exact: true })).toBeVisible();
  await expect(
    page.locator('meta[name="hostelfit-api-contract"]'),
  ).toHaveAttribute('content', '1.0.0');
  expect(response?.headers()['x-powered-by']).toBeUndefined();
  expect(response?.headers()['x-content-type-options']).toBe('nosniff');
  expect(response?.headers()['x-frame-options']).toBe('DENY');
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  expect(response?.headers()['permissions-policy']).toContain('camera=()');
  expect(response?.headers()['content-security-policy']).toContain(
    "frame-ancestors 'none'",
  );
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  expect(errors).toEqual([]);
});

for (const width of [360, 768, 1440, 1920]) {
  test(`student layout fits a ${width}px viewport with enlarged text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await expect(page.getByRole('heading', { level: 2 })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
}

test('production image optimizer uses only the fixed local glob', async () => {
  const { readFileSync } = await import('node:fs');
  const built = JSON.parse(
    readFileSync('apps/web/.next/required-server-files.json', 'utf8'),
  );
  expect(built.config.images.localPatterns).toEqual([
    { pathname: '**', search: '' },
    { pathname: '/_next/static/media/**', search: '' },
    { pathname: '/_next/static/immutable/media/**', search: '' },
  ]);
  expect(built.config.images.remotePatterns).toEqual([]);
  expect(built.config.images.domains ?? []).toEqual([]);
});
