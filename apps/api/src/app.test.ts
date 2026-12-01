import { Writable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { apiErrorSchema, healthResponseSchema } from '@hostelfit/contracts';
import { buildApp } from './app.js';
import { parseServerEnv } from './config/env.js';

const env = parseServerEnv({
  NODE_ENV: 'test',
  CSRF_SECRET: '0123456789abcdef'.repeat(4),
  SESSION_COOKIE_SECURE: 'true',
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
  CORS_ORIGINS: 'https://admin.example.test',
});
const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
async function create(options: Parameters<typeof buildApp>[1] = {}) {
  const app = await buildApp(env, { logger: false, ...options });
  apps.push(app);
  return app;
}
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('public API foundation and security', () => {
  it('does not register pilot enrollment, comparison collection or pilot export', async () => {
    const app = await create();
    for (const path of [
      '/api/v1/research/pilot/enroll',
      '/api/v1/research/pilot/comparisons',
      '/api/v1/admin/research/pilot/export',
    ]) {
      expect((await app.inject({ method: 'POST', url: path })).statusCode).toBe(
        404,
      );
    }
  });
  it('returns only the health contract with an injected UTC clock', async () => {
    const app = await create({
      now: () => new Date('2026-09-08T12:00:00.000Z'),
    });
    const result = await app.inject('/api/v1/health');
    expect(result.statusCode).toBe(200);
    expect(healthResponseSchema.parse(result.json())).toEqual({
      status: 'ok',
      version: '1.0.0',
      timestamp: '2026-09-08T12:00:00.000Z',
    });
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.headers['x-content-type-options']).toBe('nosniff');
  });
  it('generates its own unique correlation IDs instead of trusting headers', async () => {
    const app = await create();
    const first = await app.inject({
      url: '/api/v1/health',
      headers: { 'x-request-id': 'attacker-input' },
    });
    const second = await app.inject('/api/v1/health');
    expect(first.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(first.headers['x-request-id']).not.toBe(
      second.headers['x-request-id'],
    );
  });
  it('rejects untrusted origins and enables credentials only for explicit origins', async () => {
    const app = await create();
    const blocked = await app.inject({
      url: '/api/v1/health',
      headers: { origin: 'https://evil.test' },
    });
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    const allowed = await app.inject({
      url: '/api/v1/health',
      headers: { origin: 'https://admin.example.test' },
    });
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'https://admin.example.test',
    );
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    expect(blocked.statusCode).toBe(403);
  });
  it('hides internal exceptions and private request information from responses and logs', async () => {
    const logs: string[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _encoding, done) {
        logs.push(chunk.toString());
        done();
      },
    });
    const app = await create({ logger: { level: 'info', stream } });
    app.get('/failure', () => {
      throw new Error('secret-database-password C:/private/path');
    });
    const result = await app.inject({
      url: '/failure?weight=private-weight',
      headers: {
        authorization: 'Bearer private-token',
        cookie: 'session=private-cookie',
      },
    });
    expect(result.statusCode).toBe(500);
    expect(apiErrorSchema.parse(result.json()).error.code).toBe(
      'INTERNAL_ERROR',
    );
    const output = result.body + logs.join('');
    for (const secret of [
      'secret-database-password',
      'C:/private/path',
      'private-weight',
      'private-token',
      'private-cookie',
    ])
      expect(output).not.toContain(secret);
    expect(logs.join('')).toContain('request_failed');
  });
  it('rejects oversized and malformed bodies with safe errors', async () => {
    const app = await create();
    app.post('/body-test', () => ({ accepted: true }));
    const oversized = await app.inject({
      method: 'POST',
      url: '/body-test',
      payload: { value: 'a'.repeat(17 * 1024) },
    });
    expect(oversized.statusCode).toBe(413);
    expect(apiErrorSchema.parse(oversized.json()).error.code).toBe(
      'PAYLOAD_TOO_LARGE',
    );
    const malformed = await app.inject({
      method: 'POST',
      url: '/body-test',
      headers: { 'content-type': 'application/json' },
      payload: '{"secret":',
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.body).not.toContain('secret');
  });
  it('rate limits repeated requests', async () => {
    const app = await create();
    for (let i = 0; i < 100; i++) await app.inject('/api/v1/health');
    const result = await app.inject('/api/v1/health');
    expect(result.statusCode).toBe(429);
    expect(apiErrorSchema.parse(result.json()).error.code).toBe('RATE_LIMITED');
  });
  it('does not expose future feature or administrative endpoints', async () => {
    const app = await create();
    for (const url of ['/api/v1/me', '/api/v1/admin', '/api/v1/auth/login']) {
      const result = await app.inject(url);
      expect(result.statusCode).toBe(404);
      expect(apiErrorSchema.parse(result.json()).error.code).toBe('NOT_FOUND');
    }
  });
});

it('keeps synthetic demo, model updates and uploads outside the production API', async () => {
  const app = await buildApp(
    { ...env, NODE_ENV: 'production', HOSTELFIT_MEALRANK_DEMO: '1' },
    { logger: false },
  );
  apps.push(app);
  expect((await app.inject('/api/v1/admin/ai-lab')).statusCode).toBe(404);
  expect((await app.inject('/api/v1/admin/ai-lab/research')).statusCode).toBe(
    404,
  );
  expect(
    (await app.inject({ url: '/api/v1/admin/ai-lab/simulate', method: 'POST' }))
      .statusCode,
  ).toBe(404);
  for (const method of ['GET', 'POST', 'PUT'] as const) {
    const response = await app.inject({ method, url: '/api/v1/mealrank/demo' });
    expect(response.statusCode).toBe(404);
    expect(apiErrorSchema.parse(response.json()).error.code).toBe('NOT_FOUND');
  }
});
