import { provisionAdmin } from '../src/modules/auth/provision.js';
/// <reference lib="dom" />
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import { checkAccessibility, journeyBrowser } from './browser-checks.js';
import { expect as browserExpect } from '@playwright/test';
import { createDatabase } from '@hostelfit/db';
import { buildApp } from '../src/app.js';
import { parseServerEnv } from '../src/config/env.js';
import { verifyTestDatabase } from '../../../packages/db/scripts/local-guard.js';

it('manages catalogue, immutable publications and private access through the real administrator portal', async () => {
  const db = createDatabase(await verifyTestDatabase());
  const root = new URL('../../../', import.meta.url),
    web = fileURLToPath(new URL('apps/admin/', root));
  const cli = createRequire(new URL('apps/admin/package.json', root)).resolve(
    'next/dist/bin/next',
  );
  const origin = 'http://localhost:3000',
    instant = new Date('2026-09-09T12:30:00.000Z');
  const api = await buildApp(
    parseServerEnv({
      NODE_ENV: 'development',
      HOSTELFIT_MEALRANK_DEMO: '1',
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      CSRF_SECRET: randomBytes(32).toString('hex'),
      CORS_ORIGINS: process.env.CORS_ORIGINS,
    }),
    { database: db.client, now: () => instant, logger: false },
  );
  const browser = await journeyBrowser().launch();
  const server = spawn(
    process.execPath,
    [cli, 'start', '--hostname', 'localhost', '--port', '3000'],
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
        () => fail(Error('Administrator website startup timed out')),
        15000,
      );
      server.once('error', (e) => {
        clearTimeout(timer);
        fail(e);
      });
      server.once('exit', () => {
        clearTimeout(timer);
        fail(Error('Administrator website exited'));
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
    const shots = fileURLToPath(new URL('.cache/phase10b/', root));
    await mkdir(shots, { recursive: true });
    const password = 'Synthetic administrator browser password';
    const email = randomUUID() + '@example.invalid';
    await provisionAdmin(db.client, email, password);
    const endpoint = 'http://localhost:3001/api/v1/';
    const label = (s: string) => page.getByLabel(s, { exact: true });
    const btn = (s: string) =>
      page.getByRole('button', { name: s, exact: true });
    const go = (s: string) =>
      page
        .getByRole('navigation')
        .getByRole('link', { name: s, exact: true })
        .click();
    const shoot = async (name: string) => {
      for (const width of [1440, 768, 390, 360]) {
        await page.setViewportSize({
          width,
          height: width === 768 ? 1024 : width === 390 ? 844 : 900,
        });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path: shots + name + '-' + width + '.png',
          fullPage: true,
        });
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    };
    await page.goto(origin);
    await browserExpect(page).toHaveTitle('HostelFit | Administration');
    await label('Email address').fill(email);
    await label('Password').fill(password);
    const overviewStart = performance.now();
    await btn('Sign in').click();
    await browserExpect(page.getByText('Active hostels')).toBeVisible();
    await browserExpect(
      page.getByText('No audit events match this view.'),
    ).toBeVisible();
    await browserExpect(
      page.locator('.metrics strong').filter({ hasText: /^\d+$/ }),
    ).toHaveCount(3);
    process.stdout.write(
      'Admin sign-in to populated overview ms ' +
        Math.round(performance.now() - overviewStart) +
        '\n',
    );
    await shoot('overview');
    await checkAccessibility(page, 'Admin overview');
    await page.keyboard.press('Control+Home');
    await page.locator('.skip').focus();
    await page.keyboard.press('Enter');
    await browserExpect(page.locator('main')).toBeFocused();
    await go('Hostels');
    await label('Name').fill('Cedar Hall');
    await label('Code').fill('cedar');
    await btn('Create hostel').click();
    await page.getByRole('button', { name: /Cedar Hall/ }).click();
    await shoot('hostels');
    const h = await db.client.hostel.findUniqueOrThrow({
      where: { code: 'cedar' },
    });
    const hostels = await page.request.get(endpoint + 'admin/hostels');
    const token = (await hostels.json()).items.find(
      (r: { id: string }) => r.id === h.id,
    ).editToken;
    const headers = {
      origin,
      'x-hostelfit-request': '1',
      'x-csrf-token': (
        await (await page.request.get(endpoint + 'auth/csrf')).json()
      ).csrfToken,
    };
    const concurrent = await page.request.patch(
      endpoint + 'admin/hostels/' + h.id,
      {
        headers: { ...headers, 'if-match': token },
        data: { name: 'Cedar Hall East' },
      },
    );
    expect(concurrent.status()).toBe(200);
    await label('Display name').fill('Cedar Court');
    await btn('Save catalogue changes').click();
    await browserExpect(page.locator('main').getByRole('alert')).toContainText(
      'Another administrator',
    );
    await btn('Refresh records').click();
    await browserExpect(label('Display name')).toHaveValue('Cedar Hall East');
    await label('Display name').fill('Cedar Court');
    await btn('Save catalogue changes').click();
    await browserExpect(
      page.getByRole('heading', { name: 'Edit Cedar Court' }),
    ).toBeVisible();
    await go('Messes');
    await label('Hostel').selectOption({ label: 'Cedar Court' });
    await label('Name').fill('Cedar Kitchen');
    await label('Code').fill('cedar-kitchen');
    await btn('Create mess').click();
    await browserExpect(
      page.getByRole('button', { name: /Cedar Kitchen/ }),
    ).toBeVisible();
    await shoot('messes');
    const mess = await db.client.mess.findFirstOrThrow({
      where: { hostelId: h.id },
    });
    await go('Food catalogue');
    await label('Name').fill('Fixture lentils');
    await label('Code').fill('fixture-lentils');
    await btn('Create food').click();
    await page.getByRole('button', { name: /Fixture lentils/ }).click();
    await label('Portion description').fill('One test serving');
    await label('Quantity').fill('1');
    await label('Nutrition source').fill('Synthetic browser fixture');
    await shoot('nutrition');
    await btn('Add revision').click();
    await browserExpect(
      page.getByText('Synthetic browser fixture', { exact: false }).first(),
    ).toBeVisible();
    await browserExpect(
      page.getByText(/Nutrition unavailable · One test serving/),
    ).toBeVisible();
    await shoot('foods');
    await go('Menu studio');
    await label('Mess').selectOption({ label: 'Cedar Kitchen · Asia/Kolkata' });
    await label('Menu title').fill('September rotation');
    for (const field of ['Starts on', 'Ends on'])
      await label(field).fill('2026-09-09');
    await btn('Create draft').click();
    await label('Schedule date').fill('2026-09-09');
    await btn('Add scheduled day').click();
    await label('Catalogue food').selectOption({ label: 'Fixture lentils' });
    await label('Nutrition revision').selectOption({ index: 1 });
    await btn('Add item').click();
    await browserExpect(page.locator('.item')).toContainText('Fixture lentils');
    await shoot('menu-editor');
    const keys: string[] = [];
    await page.route('**/menu-versions/*/publish', async (route) => {
      keys.push(route.request().headers()['idempotency-key']!);
      if (keys.length === 1) {
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        await route.abort();
      } else await route.continue();
    });
    await label('I have reviewed this version and its visibility.').check();
    await btn('Publish menu').click();
    await browserExpect(page.locator('main').getByRole('alert')).toContainText(
      'interrupted',
    );
    await btn('Publish menu').click();
    await browserExpect(btn('Archive menu')).toBeVisible();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    const menu = await db.client.menuVersion.findFirstOrThrow({
      where: { messId: mess.id },
    });
    expect(
      await db.client.adminAuditEvent.count({
        where: { targetId: menu.id, action: 'PUBLISH' },
      }),
    ).toBe(1);
    await shoot('publication');
    // Respect the unchanged IP limiter before testing the other role and audit views.
    await new Promise((resolve) => setTimeout(resolve, 61000));
    await go('AI Research Lab');
    const labNav = page.getByRole('navigation', {
      name: 'Research laboratory sections',
    });
    await browserExpect(
      page.getByText('Selected experimental candidate'),
    ).toBeVisible();
    await labNav.getByRole('link', { name: 'Live simulator' }).focus();
    await page.keyboard.press('Enter');
    await btn('Run comparison').click();
    await browserExpect(
      page.getByRole('region', { name: 'Comparison results' }),
    ).toBeVisible();
    await checkAccessibility(page, 'Research simulator');
    await shoot('research-simulator');
    await page.locator('html').evaluate((el) => {
      el.style.zoom = '2';
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.locator('html').evaluate((el) => {
      el.style.zoom = '';
    });
    await labNav
      .getByRole('link', { name: 'Architecture and explainability' })
      .click();
    await label('Inspect architecture').selectOption('neural');
    await browserExpect(page.getByText(/Bias .*activation/)).toBeVisible();
    await labNav.getByRole('link', { name: 'Training analytics' }).click();
    await browserExpect(page.getByText(/Checkpoint epoch/)).toBeVisible();
    await labNav.getByRole('link', { name: 'Benchmark analytics' }).click();
    await browserExpect(
      page.getByText('57.97%', { exact: false }).first(),
    ).toBeVisible();
    await labNav
      .getByRole('link', { name: 'Integrity and reproducibility' })
      .click();
    await browserExpect(page.getByText('41/neural.json')).toBeVisible();
    await labNav.getByRole('link', { name: 'Original v0.1 demo' }).click();
    await browserExpect(
      page.getByText(/Food 0 · preference score 1.529/),
    ).toBeVisible();
    await browserExpect(
      page.getByText('Insufficient simulated history'),
    ).toBeVisible();
    await checkAccessibility(page, 'MealRank demo');
    await shoot('mealrank');
    await go('Menu studio');
    await page
      .getByRole('button', { name: /September rotation.*PUBLISHED/i })
      .click();
    const student = await browser.newContext();
    for (const [path, method] of [
      ['research', 'GET'],
      ['simulate', 'POST'],
    ] as const)
      expect(
        (
          await student.request.fetch(endpoint + 'admin/ai-lab/' + path, {
            method,
          })
        ).status(),
      ).toBe(401);
    expect(
      (await student.request.get(endpoint + 'admin/ai-lab')).status(),
    ).toBe(401);
    const auth = {
      email: randomUUID() + '@example.invalid',
      password: 'Synthetic student browser password',
    };
    const browserHeaders = { origin, 'x-hostelfit-request': '1' };
    for (const op of ['register', 'login'])
      expect(
        (
          await student.request.post(endpoint + 'auth/' + op, {
            headers: browserHeaders,
            data: auth,
          })
        ).ok(),
      ).toBe(true);
    expect(
      (await student.request.get(endpoint + 'admin/ai-lab')).status(),
    ).toBe(403);
    const studentHeaders = {
      ...browserHeaders,
      'x-csrf-token': (
        await (await student.request.get(endpoint + 'auth/csrf')).json()
      ).csrfToken,
    };
    for (const [path, method] of [
      ['research', 'GET'],
      ['simulate', 'POST'],
    ] as const)
      expect(
        (
          await student.request.fetch(endpoint + 'admin/ai-lab/' + path, {
            method,
          })
        ).status(),
      ).toBe(403);
    expect(
      (
        await student.request.put(endpoint + 'mess-selection', {
          headers: studentHeaders,
          data: { messId: mess.id },
        })
      ).ok(),
    ).toBe(true);
    const url = endpoint + 'messes/' + mess.id + '/menu?date=2026-09-09';
    const visible = await student.request.get(url);
    expect(visible.status()).toBe(200);
    const item = (await visible.json()).periods[0].items[0];
    expect(item.caloriesKcal).toBeNull();
    const logged = await student.request.post(endpoint + 'meals', {
      headers: { ...studentHeaders, 'idempotency-key': randomUUID() },
      data: {
        date: '2026-09-09',
        occurredAt: instant.toISOString(),
        mealPeriod: 'BREAKFAST',
        menuItemIds: [item.id],
      },
    });
    expect(logged.status()).toBe(201);
    const original = await logged.json();
    await label('I have reviewed this version and its visibility.').check();
    await btn('Archive menu').click();
    await browserExpect(
      page.getByRole('button', { name: /September rotation.*ARCHIVED/i }),
    ).toBeVisible();
    expect((await student.request.get(url)).status()).toBe(404);
    expect(
      await (
        await student.request.get(endpoint + 'meals/' + original.id)
      ).json(),
    ).toEqual(original);
    for (const path of [
      'profile',
      'meals/' + original.id,
      'workouts',
      'weights',
      'daily-summary?date=2026-09-09',
    ])
      expect((await page.request.get(endpoint + path)).status(), path).toBe(
        403,
      );
    await go('Audit history');
    await browserExpect(page.getByRole('table')).toBeVisible();
    await btn('Next page').click();
    await browserExpect(page.getByText('Page 2')).toBeVisible();
    await label('Target type').selectOption('MENU');
    await label('Target identifier (optional)').fill(menu.id);
    await btn('Apply filters').click();
    await browserExpect(
      page.getByRole('rowheader', { name: 'archive' }),
    ).toBeVisible();
    await shoot('audit');
    await checkAccessibility(page, 'Populated audit history');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.setViewportSize({ width: 360, height: 800 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await btn('Sign out').click();
    await browserExpect(btn('Sign in')).toBeVisible();
    // Restoring a bfcache entry may immediately trigger the portal's session
    // revalidation reload. Wait for its observable result below.
    await page.evaluate(() => history.back());
    await browserExpect(page).toHaveURL(origin + '/workspace/audit');
    await browserExpect(btn('Sign in')).toBeVisible();
    await browserExpect(page.getByRole('table')).toHaveCount(0);
    await page.goto(origin + '/workspace/audit');
    await browserExpect(btn('Sign in')).toBeVisible();
    await student.close();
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
