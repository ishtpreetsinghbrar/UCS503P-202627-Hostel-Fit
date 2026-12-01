/// <reference lib="dom" />
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { chromium } from '@playwright/test';
import { it, expect } from 'vitest';
import { createDatabase } from '@hostelfit/db';
import { verifyTestDatabase } from '../../../packages/db/scripts/local-guard.js';
import { buildApp } from '../src/app.js';
import { parseServerEnv } from '../src/config/env.js';

it('real browser enforces HttpOnly, credentialed CORS and session-bound CSRF', async () => {
  const db = createDatabase(await verifyTestDatabase());
  const allowed = createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><title>Authentication test harness</title>');
  });
  const evil = createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><title>Disallowed test origin</title>');
  });
  await Promise.all([
    new Promise<void>((resolve) => allowed.listen(0, 'localhost', resolve)),
    new Promise<void>((resolve) => evil.listen(0, 'localhost', resolve)),
  ]);
  const allowedOrigin = `http://localhost:${(allowed.address() as AddressInfo).port}`;
  const evilOrigin = `http://localhost:${(evil.address() as AddressInfo).port}`;
  const env = parseServerEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    CSRF_SECRET: randomBytes(32).toString('hex'),
    CORS_ORIGINS: allowedOrigin,
  });
  const app = await buildApp(env, { database: db.client, logger: false });
  await app.listen({ host: 'localhost', port: 0 });
  const apiOrigin = `http://localhost:${(app.server.address() as AddressInfo).port}`;
  const browser = await chromium.launch({ headless: true });
  const email = `${randomUUID()}@example.invalid`;
  try {
    const page = await browser.newPage();
    await page.goto(allowedOrigin);
    const results = await page.evaluate(
      async ({ apiOrigin, email }) => {
        const send = async (path: string, payload: unknown, token?: string) =>
          fetch(`${apiOrigin}/api/v1/auth/${path}`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-HostelFit-Request': '1',
              ...(token ? { 'X-CSRF-Token': token } : {}),
            },
            body: JSON.stringify(payload),
          });
        const credentials = {
          email,
          password: 'Browser synthetic long password',
        };
        const registration = await send('register', credentials);
        const login = await send('login', credentials);
        const csrf = (await fetch(`${apiOrigin}/api/v1/auth/csrf`, {
          credentials: 'include',
        }).then((response) => response.json())) as { csrfToken: string };
        const missing = await send('logout-all', {});
        const invalid = await send('logout-all', {}, 'invalid');
        return {
          registration: registration.status,
          login: login.status,
          missing: missing.status,
          invalid: invalid.status,
          readableCookies: document.cookie,
          csrf: csrf.csrfToken,
        };
      },
      { apiOrigin, email },
    );
    expect(results).toMatchObject({
      registration: 201,
      login: 200,
      missing: 403,
      invalid: 403,
      readableCookies: '',
    });
    expect(
      (await page.context().cookies()).find(
        (cookie) => cookie.name === 'hostelfit_session',
      ),
    ).toMatchObject({
      httpOnly: true,
      sameSite: 'Strict',
      domain: 'localhost',
    });
    await page.goto(evilOrigin);
    const blocked = await page.evaluate(async (apiOrigin) => {
      try {
        await fetch(`${apiOrigin}/api/v1/auth/logout`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'text/plain' },
          body: '{}',
        });
        return false;
      } catch {
        return true;
      }
    }, apiOrigin);
    expect(blocked).toBe(true);
    await page.goto(allowedOrigin);
    const final = await page.evaluate(
      async ({ apiOrigin, token }) => {
        const before = await fetch(`${apiOrigin}/api/v1/auth/session`, {
          credentials: 'include',
        });
        const logout = await fetch(`${apiOrigin}/api/v1/auth/logout-all`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-HostelFit-Request': '1',
            'X-CSRF-Token': token,
          },
          body: '{}',
        });
        const after = await fetch(`${apiOrigin}/api/v1/auth/session`, {
          credentials: 'include',
        });
        return [before.status, logout.status, after.status];
      },
      { apiOrigin, token: results.csrf },
    );
    expect(final).toEqual([200, 200, 401]);
  } finally {
    await browser.close();
    await app.close();
    await Promise.all([
      new Promise<void>((resolve, reject) =>
        allowed.close((error) => (error ? reject(error) : resolve())),
      ),
      new Promise<void>((resolve, reject) =>
        evil.close((error) => (error ? reject(error) : resolve())),
      ),
    ]);
    await db.client.user.deleteMany({ where: { normalizedEmail: email } });
    await db.disconnect();
  }
}, 30000);
