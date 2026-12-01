import { test, expect } from '@playwright/test';
test('audit workspace supports narrow screens with enlarged text and keyboard navigation', async ({
  page,
}) => {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith('/csrf')
      ? { csrfToken: 'a'.repeat(64) }
      : path.endsWith('/session')
        ? {
            user: {
              id: '9ddff678-a690-4af2-9ff9-210eec6ed22d',
              role: 'ADMIN',
              email: 'fixture@example.invalid',
            },
          }
        : { items: [], nextCursor: null };
    await route.fulfill({ json: body });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/workspace/audit');
  await expect(
    page.getByText('No audit events match this view.'),
  ).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const widths = await page.evaluate(() => ({
    viewport: innerWidth,
    page: document.documentElement.scrollWidth,
    outside: [
      ...document.querySelectorAll(
        'main,aside,nav,a,button,input,select,label,section,form',
      ),
    ]
      .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
      .map(
        (el) =>
          el.tagName +
          ' ' +
          el.className +
          ' ' +
          Math.round(el.getBoundingClientRect().width),
      ),
  }));
  expect(widths.page, JSON.stringify(widths)).toBeLessThanOrEqual(
    widths.viewport,
  );
  await page.keyboard.press('Tab');
  await expect(page.getByText('Skip navigation')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
});

test('a restored admin history entry rechecks a revoked session', async ({
  page,
}) => {
  let active = true;
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!active)
      return route.fulfill({
        status: 401,
        json: { error: { code: 'UNAUTHENTICATED', message: 'Sign in' } },
      });
    const json = path.endsWith('/csrf')
      ? { csrfToken: 'a'.repeat(64) }
      : path.endsWith('/session')
        ? {
            user: {
              id: '9ddff678-a690-4af2-9ff9-210eec6ed22d',
              role: 'ADMIN',
              email: 'fixture@example.invalid',
            },
          }
        : { items: [], nextCursor: null };
    return route.fulfill({ json });
  });
  await page.goto('/workspace/audit');
  await expect(
    page.getByText('No audit events match this view.'),
  ).toBeVisible();
  active = false;
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    ),
  );
  await expect(
    page.getByRole('heading', { name: 'Administrator sign in' }),
  ).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
});
