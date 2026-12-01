/// <reference lib="dom" />
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import { checkAccessibility, journeyBrowser } from './browser-checks.js';
import { type Request, expect as browserExpect } from '@playwright/test';
import { createDatabase } from '@hostelfit/db';
import { buildApp } from '../src/app.js';
import { parseServerEnv } from '../src/config/env.js';
import { verifyTestDatabase } from '../../../packages/db/scripts/local-guard.js';

it('uses the built student website with real cookie, CSRF, catalogue, logs and progress', async () => {
  const db = createDatabase(await verifyTestDatabase());
  const root = new URL('../../../', import.meta.url),
    web = fileURLToPath(new URL('apps/web/', root));
  const cli = createRequire(new URL('apps/web/package.json', root)).resolve(
    'next/dist/bin/next',
  );
  const origin = 'http://localhost:3002',
    instant = new Date('2026-09-09T12:30:00.000Z');
  const api = await buildApp(
    parseServerEnv({
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      CSRF_SECRET: randomBytes(32).toString('hex'),
      CORS_ORIGINS: process.env.CORS_ORIGINS,
    }),
    { database: db.client, now: () => instant, logger: false },
  );
  const browser = await journeyBrowser().launch();
  const server = spawn(
    process.execPath,
    [cli, 'start', '--hostname', 'localhost', '--port', '3002'],
    {
      cwd: web,
      windowsHide: true,
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  try {
    await new Promise<void>((ok, fail) => {
      const timer = setTimeout(
        () => fail(Error('Student website startup timed out')),
        15000,
      );
      server.once('error', (e) => {
        clearTimeout(timer);
        fail(e);
      });
      server.once('exit', () => {
        clearTimeout(timer);
        fail(Error('Student website exited'));
      });
      server.stdout.on('data', (data) => {
        if (String(data).includes('Ready')) {
          clearTimeout(timer);
          ok();
        }
      });
    });
    await api.listen({ host: 'localhost', port: 3001 });
    const context = await browser.newContext({
      viewport: { width: 1440, height: 950 },
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(instant);
    page.setDefaultTimeout(7000);
    const shots = fileURLToPath(new URL('.cache/phase10a/', root));
    await mkdir(shots, { recursive: true });
    const email = randomUUID() + '@example.invalid',
      password = 'Synthetic student browser password';
    const go = (s: string) => page.goto(origin + '/student/' + s);
    const button = (s: string) =>
      page.getByRole('button', { name: s, exact: true });
    const saved = () =>
      browserExpect(
        page.getByText('Changes saved.', { exact: true }),
      ).toBeVisible();
    await page.goto(origin);
    await browserExpect(page).toHaveTitle('HostelFit | Student Portal');
    await page.screenshot({ path: shots + 'entry-desktop.png' });
    await button('New to HostelFit? Create an account').click();
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await button('Create student account').click();
    await browserExpect(
      page.getByText('Account created. Sign in to continue.'),
    ).toBeVisible();
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await button('Sign in').click();
    await browserExpect(
      page.getByRole('heading', { name: 'Overview', exact: true }),
    ).toBeVisible();
    await page.reload();
    await browserExpect(
      page.getByRole('heading', { name: 'Overview', exact: true }),
    ).toBeVisible();
    const requests: Request[] = [];
    const collect = (request: Request) => {
      requests.push(request);
    };
    page.on('request', collect);
    const profileStart = performance.now();
    await go('profile');
    await browserExpect(page.getByLabel('Display name')).toBeVisible();
    const readyMs = Math.round(performance.now() - profileStart);
    page.off('request', collect);
    const profileReads = requests.filter(
      (r) =>
        r.method() === 'GET' && new URL(r.url()).pathname === '/api/v1/profile',
    ).length;
    expect(profileReads).toBe(1);

    const js = requests.filter(
      (r) => r.resourceType() === 'script' && r.url().startsWith(origin),
    );
    const scripts = await Promise.all(
      js.map(async (r) => (await (await r.response())?.body())?.length ?? 0),
    );
    const elapsed = requests
      .filter((r) => new URL(r.url()).pathname === '/api/v1/profile')
      .map((r) => Math.round(r.timing().responseEnd));
    let usedHeapBytes: number | null = null;
    if (journeyBrowser().name() === 'chromium') {
      const cdp = await page.context().newCDPSession(page);
      usedHeapBytes = (await cdp.send('Runtime.getHeapUsage')).usedSize;
      await cdp.detach();
    }
    process.stdout.write(
      'Profile performance ' +
        JSON.stringify({
          profileReads,
          readyMs,
          observedScriptRequests: scripts.length,
          decodedScriptBytes: scripts.reduce((a, b) => a + b, 0),
          profileRequestMs: elapsed,
          usedHeapBytes,
        }) +
        '\n',
    );
    await checkAccessibility(page, 'Student profile');
    await page.getByLabel('Display name').fill('Sample student');
    await page.getByLabel('Timezone', { exact: true }).fill('Asia/Kolkata');
    await page.getByLabel('Birth year').fill('2000');
    await page.getByLabel('Height (cm)').fill('180');
    await page.getByLabel('Profile weight (kg)').fill('80');
    await page.getByLabel('Activity level').selectOption('MODERATE');
    await page
      .getByLabel('Estimator coefficient')
      .selectOption('MALE_COEFFICIENT');
    await button('Save profile').click();
    await saved();
    await page
      .getByRole('combobox', { name: /^Goal/ })
      .selectOption('GENERAL_FITNESS');
    // Delay only delivery of the real committed goal response. The mess form
    // must remain usable throughout and its selection must survive the refresh.
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let committed!: () => void;
    const pending = new Promise<void>((resolve) => {
      committed = resolve;
    });
    await page.route(
      '**/api/v1/goals',
      async (route) => {
        const response = await route.fetch();
        committed();
        await held;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await button('Save goal').click();
    await pending;
    await page
      .getByLabel('Browse hostels')
      .selectOption({ label: 'Synthetic Hostel 1' });
    await browserExpect(button('Save mess')).toBeVisible();
    release();
    await browserExpect(button('Save goal')).toBeEnabled();
    await button('Save mess').click();
    await browserExpect(
      page.getByText('Synthetic Development Mess · Asia/Kolkata', {
        exact: true,
      }),
    ).toBeVisible();
    await page.reload();
    await browserExpect(
      page.getByRole('combobox', { name: /^Goal/ }),
    ).toHaveValue('GENERAL_FITNESS');
    await browserExpect(
      page.getByText('Synthetic Development Mess · Asia/Kolkata', {
        exact: true,
      }),
    ).toBeVisible();
    await go('meals');
    await browserExpect(
      page.getByText('Nutrition unavailable', { exact: true }),
    ).toBeVisible();
    await page.getByRole('checkbox').first().check();
    await button('Confirm meal · 1 selected').click();
    await saved();
    await go('overview');
    await browserExpect(
      page
        .locator('.metric')
        .filter({ hasText: 'Known intake' })
        .locator('strong'),
    ).toHaveText('100');
    await go('meals');
    await button('View Breakfast').click();
    await button('Delete record').click();
    await button('Confirm deletion').click();
    await browserExpect(
      page.getByText('No meals recorded in this seven-day window.'),
    ).toBeVisible();
    // Exercise two groups of screens within the real API request budget.
    await new Promise((resolve) => setTimeout(resolve, 61000));
    await go('workouts');
    await page
      .getByRole('combobox', { name: /^Activity/ })
      .selectOption({ label: 'Walking on firm level ground, 2.8–3.4 mph' });
    await page.getByLabel('Duration (minutes)').fill('30');
    // Commit through the API, then simulate a lost response to force an actual retry.
    await page.route(
      '**/api/v1/workouts',
      async (route) => {
        const result = await route.fetch();
        expect(result.status()).toBe(201);
        await route.abort('failed');
      },
      { times: 1 },
    );
    await button('Record workout').click();
    await browserExpect(page.getByText(/Cannot reach HostelFit/)).toBeVisible();
    await button('Record workout').click();
    await saved();
    await page.getByRole('button', { name: /View Walking/ }).click();
    await browserExpect(page.getByText(/152 estimated kcal/)).toBeVisible();
    await go('weights');
    await page.getByLabel('Weight (kg)', { exact: true }).fill('79.125');
    await button('Record weight').click();
    await saved();
    await button('View 79.125 kg').click();
    const detail = page.getByRole('region', { name: 'Record detail' });
    await detail.getByLabel('Weight (kg)').fill('78.500');
    const user = await db.client.user.findUniqueOrThrow({
      where: { normalizedEmail: email },
    });
    await db.client.weightEntry.updateMany({
      where: { userId: user.id },
      data: { updatedAt: new Date(+instant + 5000) },
    });
    await button('Save correction').click();
    await browserExpect(
      page.getByText(/This measurement changed/),
    ).toBeVisible();
    await button('Reload measurement').click();
    await detail.getByLabel('Weight (kg)').fill('78.500');
    await button('Save correction').click();
    await browserExpect(button('View 78.5 kg')).toBeVisible();
    expect(
      await db.client.workoutRecord.count({ where: { userId: user.id } }),
    ).toBe(1);
    expect(
      (
        await db.client.workoutRecord.findFirstOrThrow({
          where: { userId: user.id },
        })
      ).expenditureKcalSnapshot?.toFixed(2),
    ).toBe('152.00');
    expect(
      (
        await db.client.userProfile.findUniqueOrThrow({
          where: { userId: user.id },
        })
      ).weightKg?.toFixed(3),
    ).toBe('80.000');
    await go('progress');
    await browserExpect(page.locator('tbody tr')).toHaveCount(7);
    await browserExpect(
      page.getByText('1 measurement ·', { exact: false }),
    ).toBeVisible();
    const chartStart = performance.now();
    await page.getByLabel('Report period').selectOption('monthly');
    await browserExpect(page.locator('tbody tr')).toHaveCount(30);
    process.stdout.write(
      'Monthly report ready ms ' +
        Math.round(performance.now() - chartStart) +
        '\n',
    );
    await checkAccessibility(page, 'Student monthly progress');
    const storedTarget = await db.client.calorieTargetEstimate.findFirstOrThrow(
      { where: { userId: user.id }, orderBy: { calculatedAt: 'desc' } },
    );
    const onDay = page
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: '2026-09-09' }) });
    const beforeGoal = page
      .getByRole('row')
      .filter({ has: page.getByRole('rowheader', { name: '2026-09-08' }) });
    await browserExpect(onDay.getByRole('cell').first()).toHaveText(
      Number(storedTarget.targetKcal).toLocaleString('en', {
        maximumFractionDigits: 2,
      }),
    );
    await browserExpect(beforeGoal.getByRole('cell').first()).toHaveText('—');
    await browserExpect(onDay.getByRole('cell').nth(4)).toHaveText('152');
    await page.screenshot({
      path: shots + 'monthly-progress.png',
      fullPage: true,
    });
    await go('overview');
    await browserExpect(
      page.getByText('Welcome back, Sample student.'),
    ).toBeVisible();
    await browserExpect(page.locator('.metric')).toHaveCount(4);
    await browserExpect(
      page.getByText('Nutrition unavailable', { exact: true }),
    ).toBeVisible();
    for (const width of [1440, 768, 390, 360]) {
      await page.setViewportSize({
        width,
        height: width === 768 ? 1024 : width === 390 ? 844 : 900,
      });
      await page.screenshot({
        path: shots + 'dashboard-' + width + '.png',
        fullPage: true,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    // A second real limiter window covers mutations and credential rotation.
    await new Promise((resolve) => setTimeout(resolve, 61000));
    await go('weights');
    await button('View 78.5 kg').click();
    await button('Delete record').click();
    await button('Keep record').click();
    await browserExpect(button('View 78.5 kg')).toBeVisible();
    await button('Delete record').click();
    await button('Confirm deletion').click();
    await browserExpect(
      page.getByText('No measurements recorded in this seven-day window.'),
    ).toBeVisible();
    await go('workouts');
    await page.getByRole('button', { name: /View Walking/ }).click();
    await browserExpect(page.getByText(/152 estimated kcal/)).toBeVisible();
    await button('Delete record').click();
    await button('Confirm deletion').click();
    await browserExpect(
      page.getByText('No workouts recorded in this seven-day window.'),
    ).toBeVisible();
    await button('Navigation').focus();
    await page.keyboard.press('Enter');
    await page
      .getByRole('navigation')
      .getByRole('link', { name: 'Account', exact: true })
      .click();
    await page.getByLabel('Current password').fill(password);
    const newPassword = password + ' changed';
    await page.getByLabel('New password').fill(newPassword);
    await button('Change password').click();
    await browserExpect(
      page.getByRole('heading', { name: 'Welcome back.' }),
    ).toBeVisible();
    await go('weights');
    await browserExpect(
      page.getByRole('heading', { name: 'Sign in to continue' }),
    ).toBeVisible();
    await page.getByRole('link', { name: /Go to sign in/ }).click();
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(newPassword);
    await button('Sign in').click();
    await browserExpect(
      page.getByRole('heading', { name: 'Overview', exact: true }),
    ).toBeVisible();
    await go('account');
    const personal = page.getByLabel('Use my explicit ratings', {
      exact: false,
    });
    await browserExpect(personal).not.toBeChecked();
    await personal.focus();
    await page.keyboard.press('Space');
    await browserExpect(personal).toBeChecked();
    const bounds = await personal.boundingBox();
    expect(bounds!.width).toBeLessThan(30);
    expect(bounds!.height).toBeLessThan(30);
    await browserExpect(
      page.getByLabel('Contribute new explicit ratings', { exact: false }),
    ).not.toBeChecked();
    await button('Save preference permissions').click();
    await browserExpect(
      page.getByText('Preference permissions saved.'),
    ).toBeVisible();
    await go('meals');
    await button('Optional food feedback').click();
    await page
      .getByRole('combobox', { name: 'Synthetic dish 1', exact: true })
      .selectOption('LIKE');
    await button('Save rating for Synthetic dish 1').click();
    await browserExpect(page.getByText('Feedback saved.')).toBeVisible();
    await go('account');
    await button('Remove rating for Synthetic dish 1').click();
    await browserExpect(page.getByText('Feedback removed.')).toBeVisible();
    await personal.uncheck();
    await button('Save preference permissions').click();
    await browserExpect(
      page.getByText('Preference permissions saved.'),
    ).toBeVisible();
    await button('Sign out everywhere').click();
    await browserExpect(
      page.getByRole('heading', { name: 'Welcome back.' }),
    ).toBeVisible();
    await go('weights');
    await browserExpect(
      page.getByRole('heading', { name: 'Sign in to continue' }),
    ).toBeVisible();
  } finally {
    await browser.close();
    await api.close();
    if (server.exitCode === null && server.signalCode === null)
      await new Promise<void>((ok) => {
        server.once('exit', () => ok());
        server.kill();
      });
    await db.disconnect();
  }
}, 240000);
