import { test, expect } from '@playwright/test';
const id = 'a512bfc0-f056-4cb6-aac4-5f4c68581d16';
test('expired sessions and administrator sessions cannot open student features', async ({
  page,
}) => {
  await page.route('**/api/v1/auth/csrf', (r) =>
    r.fulfill({ json: { csrfToken: 'a'.repeat(64) } }),
  );
  await page.route('**/api/v1/auth/session', (r) =>
    r.fulfill({ status: 401, json: {} }),
  );
  await page.goto('/student/weights');
  await expect(
    page.getByRole('heading', { name: 'Sign in to continue' }),
  ).toBeVisible();
  await page.route('**/api/v1/auth/session', (r) =>
    r.fulfill({
      json: { user: { id, email: 'admin@example.invalid', role: 'ADMIN' } },
    }),
  );
  await page.reload();
  await expect(page.getByText('Student access required')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record weight' })).toHaveCount(
    0,
  );
});
for (const partial of [false, true])
  test(
    'dashboard renders ' +
      (partial ? 'partial' : 'complete') +
      ' trusted comparison and safely escapes a profile name',
    async ({ page }) => {
      const name = '<img src=x onerror=alert(1)>';
      await page.route('**/api/v1/**', (r) => {
        const path = new URL(r.request().url()).pathname;
        let json: unknown = {};
        if (path.endsWith('/csrf')) json = { csrfToken: 'a'.repeat(64) };
        if (path.endsWith('/session'))
          json = {
            user: { id, email: 'test@example.invalid', role: 'STUDENT' },
          };
        if (path.endsWith('/profile'))
          json = {
            profile: {
              displayName: name,
              timezone: 'UTC',
              birthYear: null,
              heightCm: null,
              weightKg: null,
              estimatorSex: null,
              activityLevel: null,
            },
          };
        if (path.endsWith('/daily-summary'))
          json = {
            localDate: '2026-09-09',
            target: {
              available: true,
              estimatedTargetKcal: '2400.00',
              estimatedMaintenanceKcal: null,
              goal: 'GENERAL_FITNESS',
              estimatorName: 'fixture',
              estimatorVersion: '1',
              calculatedAt: '2026-09-09T00:00:00.000Z',
              activatedAt: '2026-09-09T00:00:00.000Z',
            },
            intake: {
              hasLogs: true,
              status: partial ? 'PARTIAL' : 'COMPLETE',

              knownCaloriesKcal: '2000.00',
              mealCount: 1,
              loggedItemCount: partial ? 2 : 1,
              missingNutritionItemCount: partial ? 1 : 0,
            },
            workout: {
              hasLogs: true,
              status: 'COMPLETE',
              estimatedExpenditureKcal: '500.00',
              durationMinutes: '60.00',
              workoutCount: 1,
              missingEstimateCount: 0,
            },
            targetComparison: {
              status: partial ? 'PARTIAL' : 'COMPLETE',
              remainingToTargetKcal: '400.00',
            },
            calculationPolicy: {
              workoutTreatment: 'REPORTED_SEPARATELY_NOT_ADDED_TO_TARGET',
            },
          };
        return r.fulfill({ json });
      });
      await page.goto('/student/overview');
      await expect(page.getByText('Welcome back, ' + name + '.')).toBeVisible();
      await expect(
        page
          .locator('.metric')
          .filter({ hasText: 'Remaining to target' })
          .locator('strong'),
      ).toHaveText('400');
      await expect(
        page
          .locator('.metric')
          .filter({ hasText: 'Workout expenditure' })
          .locator('strong'),
      ).toHaveText('500');
      await expect(
        page.locator('.metric').filter({ hasText: 'Known intake' }),
      ).toContainText(partial ? 'Partial' : 'Complete');
      await expect(page.locator('img[src=x]')).toHaveCount(0);
    },
  );

test('invalid kilograms stay local and a retry reuses its receipt and CSRF token', async ({
  page,
}) => {
  const receipts: string[] = [];
  await page.route('**/api/v1/**', async (r) => {
    const url = new URL(r.request().url()),
      path = url.pathname;
    if (path.endsWith('/csrf'))
      return r.fulfill({ json: { csrfToken: 'b'.repeat(64) } });
    if (path.endsWith('/session'))
      return r.fulfill({
        json: {
          user: { id, email: 'fixture@example.invalid', role: 'STUDENT' },
        },
      });
    if (path.endsWith('/profile'))
      return r.fulfill({ json: { profile: null } });
    if (path.endsWith('/weights') && r.request().method() === 'POST') {
      const headers = r.request().headers();
      expect(headers['x-csrf-token']).toBe('b'.repeat(64));
      expect(headers['x-hostelfit-request']).toBe('1');
      receipts.push(headers['idempotency-key']!);
      if (receipts.length === 1) return r.abort('failed');
      const { weightKg, measuredAt } = r.request().postDataJSON();
      return r.fulfill({
        status: 201,
        json: {
          id,
          weightKg,
          measuredAt,
          createdAt: measuredAt,
          updatedAt: measuredAt,
          localDate: measuredAt.slice(0, 10),
          timezone: 'UTC',
        },
      });
    }
    if (path.endsWith('/weights'))
      return r.fulfill({ json: { items: [], nextCursor: null } });
    return r.fulfill({ status: 503, json: {} });
  });
  await page.goto('/student/weights');
  await page.getByLabel('Weight (kg)', { exact: true }).fill('1.2345');
  await page.getByRole('button', { name: 'Record weight' }).click();
  expect(receipts).toEqual([]);
  await page.getByLabel('Weight (kg)', { exact: true }).fill('79.125');
  await page.getByRole('button', { name: 'Record weight' }).click();
  await expect(page.getByText(/Cannot reach HostelFit/)).toBeVisible();
  await page.getByRole('button', { name: 'Record weight' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  expect(receipts).toHaveLength(2);
  expect(receipts[0]).toBe(receipts[1]);
});

test('selected menu day stays literal across midnight in Kolkata', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-11-21T18:31:00Z'));
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let json: unknown = {};
    if (path.endsWith('/csrf')) json = { csrfToken: 'a'.repeat(64) };
    if (path.endsWith('/session'))
      json = { user: { id, role: 'STUDENT', email: 'date@example.invalid' } };
    if (path.endsWith('/profile'))
      json = {
        profile: {
          displayName: 'profile_1',
          timezone: 'Asia/Kolkata',
          birthYear: null,
          heightCm: null,
          weightKg: null,
          estimatorSex: null,
          activityLevel: null,
        },
      };
    if (path.endsWith('/mess-selection'))
      json = {
        available: true,
        mess: {
          id,
          hostelId: id,
          name: 'Test mess',
          code: 'fixture',
          timezone: 'Asia/Kolkata',
        },
      };
    if (path.endsWith('/menu'))
      json = {
        messId: id,
        date: url.searchParams.get('date'),
        timezone: 'Asia/Kolkata',
        periods: ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'].map(
          (mealPeriod) => ({ mealPeriod, items: [] }),
        ),
      };
    return route.fulfill({ json });
  });
  await page.goto('/student/overview');
  await expect(
    page.getByRole('heading', { name: 'Welcome back', exact: true }),
  ).toBeVisible();
  const calendar = page.getByLabel('Calendar date');
  await expect(calendar).toHaveValue('2026-11-22');
  await expect(page.locator('time[datetime="2026-11-22"]')).toBeVisible();
  await calendar.fill('2026-11-21');
  await expect(page.locator('time[datetime="2026-11-21"]')).toBeVisible();
  await expect(page.locator('time[datetime="2026-11-22"]')).toHaveCount(0);
});
