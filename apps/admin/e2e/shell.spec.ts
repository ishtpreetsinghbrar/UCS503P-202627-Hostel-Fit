import { test, expect } from '@playwright/test';

test('admin shell renders shared packages without exposing privileged features', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole('heading', { name: 'Administrator sign in', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Sign in', exact: true }),
  ).toBeVisible();
  expect(response?.headers()['x-powered-by']).toBeUndefined();
  expect(response?.headers()['x-content-type-options']).toBe('nosniff');
  expect(response?.headers()['content-security-policy']).toContain(
    "frame-ancestors 'none'",
  );
  expect(response?.headers()['permissions-policy']).toContain('camera=()');
  expect(errors).toEqual([]);
});

test('production image optimizer uses only the fixed local glob', async () => {
  const { readFileSync } = await import('node:fs');
  const built = JSON.parse(
    readFileSync('apps/admin/.next/required-server-files.json', 'utf8'),
  );
  expect(built.config.images.localPatterns).toEqual([
    { pathname: '**', search: '' },
    { pathname: '/_next/static/media/**', search: '' },
    { pathname: '/_next/static/immutable/media/**', search: '' },
  ]);
  expect(built.config.images.remotePatterns).toEqual([]);
  expect(built.config.images.domains ?? []).toEqual([]);
});
