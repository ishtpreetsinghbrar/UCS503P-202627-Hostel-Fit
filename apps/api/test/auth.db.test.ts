import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import {
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from 'vitest';
import { createDatabase } from '@hostelfit/db';
import { verifyTestDatabase } from '../../../packages/db/scripts/local-guard.js';
import { buildApp } from '../src/app.js';
import { parseServerEnv } from '../src/config/env.js';
import { AuthService, digestCredential } from '../src/modules/auth/service.js';
import {
  requireAdmin,
  requireAuthenticatedUser,
  requireStudentOwner,
} from '../src/modules/auth/guards.js';
import { hashPassword } from '../src/modules/auth/passwords.js';
import { provisionAdmin } from '../src/modules/auth/provision.js';
import * as passwordModule from '../src/modules/auth/passwords.js';

const password = 'A long synthetic test password 🔒';
const newPassword = 'A different synthetic password 🔑';
const origin = 'http://localhost:3002';
const browser = {
  origin,
  'content-type': 'application/json',
  'x-hostelfit-request': '1',
};
let db: ReturnType<typeof createDatabase>;
let app: Awaited<ReturnType<typeof buildApp>>;
let env: ReturnType<typeof parseServerEnv>;
let users: string[];
let logs: string[];
let fixtureHash: string;
beforeAll(async () => {
  db = createDatabase(await verifyTestDatabase());
  fixtureHash = await hashPassword(password);
});
beforeEach(async () => {
  users = [];
  logs = [];
  env = parseServerEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    CSRF_SECRET: randomBytes(32).toString('hex'),
    CORS_ORIGINS: `${origin},http://localhost:3000`,
  });
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      logs.push(chunk.toString());
      done();
    },
  });
  app = await buildApp(env, {
    database: db.client,
    logger: { level: 'info', stream },
  });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
  await db.client.user.deleteMany({ where: { id: { in: users } } });
});
afterAll(async () => {
  await db.disconnect();
});
async function fixture(role: 'STUDENT' | 'ADMIN' = 'STUDENT') {
  const id = randomUUID();
  users.push(id);
  return db.client.user.create({
    data: {
      id,
      email: `${id}@example.invalid`,
      normalizedEmail: `${id}@example.invalid`,
      role,
      status: 'ACTIVE',
      passwordHash: fixtureHash,
    },
  });
}
async function post(
  path: string,
  payload: unknown = {},
  headers: Record<string, string> = {},
) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/auth/${path}`,
    headers: { ...browser, ...headers },
    payload: payload as Record<string, unknown>,
  });
}
async function login(user: { email: string }, suppliedPassword = password) {
  const result = await post('login', {
    email: user.email,
    password: suppliedPassword,
  });
  expect(result.statusCode).toBe(200);
  const cookie = String(result.headers['set-cookie']).split(';')[0]!;
  const raw = cookie.slice(cookie.indexOf('=') + 1);
  const csrf = await app.inject({
    url: '/api/v1/auth/csrf',
    headers: { cookie },
  });
  expect(csrf.statusCode).toBe(200);
  return {
    cookie,
    raw,
    token: csrf.json<{ csrfToken: string }>().csrfToken,
    result,
  };
}
const session = (cookie?: string) =>
  app.inject({
    url: '/api/v1/auth/session',
    headers: cookie ? { cookie } : {},
  });

describe('PostgreSQL authentication and security', () => {
  it('cannot create a session from a password verified before a concurrent password update', async () => {
    const user = await fixture();
    const nextHash = await hashPassword(newPassword);
    const verify = passwordModule.verifyPassword;
    let verified!: () => void;
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      verified = resolve;
    });
    const resume = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(passwordModule, 'verifyPassword').mockImplementation(
      async (hash, value) => {
        const result = await verify(hash, value);
        verified();
        await resume;
        return result;
      },
    );
    const pending = post('login', { email: user.email, password });
    try {
      await ready;
      await db.client.user.update({
        where: { id: user.id },
        data: { passwordHash: nextHash },
      });
    } finally {
      release();
    }
    expect((await pending).statusCode).toBe(401);
    expect(
      await db.client.authSession.count({ where: { userId: user.id } }),
    ).toBe(0);
  });
  it('revalidates a previously authenticated context inside a sensitive mutation transaction', async () => {
    const user = await fixture();
    const auth = await login(user);
    const service = new AuthService(db.client, env.SESSION_TTL_SECONDS);
    const context = await service.authenticate(auth.raw);
    await service.logout(context);
    await expect(service.logoutAll(context)).rejects.toThrow(
      'Authentication required',
    );
  });
  it('does not permit a role transition to turn student fitness history into admin-owned data', async () => {
    const user = await fixture();
    await db.client.userProfile.create({ data: { userId: user.id } });
    await expect(
      db.client.user.update({
        where: { id: user.id },
        data: { role: 'ADMIN' },
      }),
    ).rejects.toMatchObject({ code: 'P2039' });
    expect(
      (await db.client.user.findUniqueOrThrow({ where: { id: user.id } })).role,
    ).toBe('STUDENT');
  });
  it('registers a normalized ACTIVE student with Argon2id and a safe DTO but no session', async () => {
    const email = `${randomUUID()}@example.invalid`;
    const response = await post('register', {
      email: ` ${email.toUpperCase()} `,
      password,
    });
    expect(response.statusCode).toBe(201);
    const dto = response.json<{ user: { id: string; role: string } }>();
    users.push(dto.user.id);
    const user = await db.client.user.findUniqueOrThrow({
      where: { id: dto.user.id },
    });
    expect(user.normalizedEmail).toBe(email);
    expect(user.role).toBe('STUDENT');
    expect(user.status).toBe('ACTIVE');
    expect(user.passwordHash).toMatch(/^\$argon2id\$v=19\$/);
    expect(user.passwordHash!.split('$')[3]!.split(',').sort()).toEqual([
      'm=65536',
      'p=1',
      't=3',
    ]);
    expect(JSON.stringify(user)).not.toContain(password);
    expect(Object.keys(dto.user).sort()).toEqual(['email', 'id', 'role']);
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(
      await db.client.authSession.count({ where: { userId: user.id } }),
    ).toBe(0);
  });
  it.each([
    'role',
    'accountStatus',
    'passwordHash',
    'id',
    'userId',
    'sessionId',
    'createdAt',
    'updatedAt',
    'admin',
    'isAdmin',
    'permissions',
  ])('rejects registration mass assignment: %s', async (field) => {
    const response = await post('register', {
      email: `${randomUUID()}@example.invalid`,
      password,
      [field]: 'ADMIN',
    });
    expect(response.statusCode).toBe(400);
    expect(response.body).not.toContain('Prisma');
  });
  it('handles concurrent normalized registration with one winner and a safe duplicate error', async () => {
    const email = `${randomUUID()}@example.invalid`;
    const responses = await Promise.all([
      post('register', { email, password }),
      post('register', { email: email.toUpperCase(), password }),
    ]);
    for (const result of responses)
      if (result.statusCode === 201)
        users.push(result.json<{ user: { id: string } }>().user.id);
    expect(responses.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    expect(responses.find((r) => r.statusCode === 409)!.json().error.code).toBe(
      'REGISTRATION_REJECTED',
    );
    expect(
      await db.client.user.count({ where: { normalizedEmail: email } }),
    ).toBe(1);
  });
  it('uses the same generic failure for wrong password, unknown user and disabled account', async () => {
    const user = await fixture();
    const wrong = await post('login', {
      email: user.email,
      password: newPassword,
    });
    const absent = await post('login', {
      email: `${randomUUID()}@example.invalid`,
      password,
    });
    await db.client.user.update({
      where: { id: user.id },
      data: { status: 'DISABLED' },
    });
    const disabled = await post('login', { email: user.email, password });
    for (const response of [wrong, absent, disabled]) {
      expect(response.statusCode).toBe(401);
      expect(response.json().error).toMatchObject({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }
  });
  it('creates fresh fixation-resistant HttpOnly sessions and stores only digests', async () => {
    const user = await fixture();
    const first = await login({ email: user.email.toUpperCase() });
    const second = await post(
      'login',
      { email: user.email, password },
      { cookie: first.cookie },
    );
    const secondCookie = String(second.headers['set-cookie']);
    expect(second.statusCode).toBe(200);
    expect(secondCookie).not.toContain(first.raw);
    expect(first.result.headers['set-cookie']).toContain('HttpOnly');
    expect(first.result.headers['set-cookie']).toContain('SameSite=Strict');
    expect(first.result.headers['set-cookie']).toContain('Path=/');
    expect(first.result.headers['set-cookie']).not.toContain('Domain=');
    const rows = await db.client.authSession.findMany({
      where: { userId: user.id },
    });
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain(first.raw);
    expect(
      rows.some((row) => row.credentialHash === digestCredential(first.raw)),
    ).toBe(true);
    const response = await session(first.cookie);
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(Object.keys(response.json().user).sort()).toEqual([
      'email',
      'id',
      'role',
    ]);
  });
  it('sets Secure and the host-only prefix in production and caps admin lifetime', async () => {
    await app.close();
    const production = parseServerEnv({
      NODE_ENV: 'production',
      DATABASE_URL: process.env.TEST_DATABASE_URL,
      CSRF_SECRET: env.CSRF_SECRET,
      CORS_ORIGINS: 'https://student.example.test',
    });
    app = await buildApp(production, { database: db.client, logger: false });
    const user = await fixture('ADMIN');
    const result = await post(
      'login',
      { email: user.email, password },
      { origin: 'https://student.example.test' },
    );
    expect(result.statusCode).toBe(200);
    expect(result.headers['set-cookie']).toContain('__Host-hostelfit_session=');
    expect(result.headers['set-cookie']).toContain('Secure');
    expect(result.headers['set-cookie']).toContain('Max-Age=28800');
  });
  it.each([
    undefined,
    'hostelfit_session=bad',
    `hostelfit_session=${'a'.repeat(43)}`,
    'hostelfit_session=%E0%A4%A',
  ])('rejects absent/malformed/nonexistent credentials %s', async (cookie) => {
    expect((await session(cookie)).statusCode).toBe(401);
  });
  it('rejects revoked and expired sessions', async () => {
    const user = await fixture();
    const auth = await login(user);
    await db.client.authSession.updateMany({
      where: { userId: user.id },
      data: {
        createdAt: new Date('2025-01-01'),
        expiresAt: new Date('2025-01-02'),
      },
    });
    expect((await session(auth.cookie)).statusCode).toBe(401);
    const fresh = await login(user);
    await db.client.authSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    expect((await session(fresh.cookie)).statusCode).toBe(401);
  });
  it('logout revokes the server credential and safely clears an absent/replayed cookie', async () => {
    const user = await fixture();
    const auth = await login(user);
    const result = await post(
      'logout',
      {},
      { cookie: auth.cookie, 'x-csrf-token': auth.token },
    );
    expect(result.statusCode).toBe(200);
    expect(result.headers['set-cookie']).toContain('Expires=Thu, 01 Jan 1970');
    expect((await session(auth.cookie)).statusCode).toBe(401);
    expect((await post('logout', {}, { cookie: auth.cookie })).statusCode).toBe(
      200,
    );
    expect((await post('logout')).statusCode).toBe(200);
  });
  it('logout-all revokes all own sessions while leaving another student intact', async () => {
    const user = await fixture();
    const other = await fixture();
    const first = await login(user);
    const second = await login(user);
    const theirs = await login(other);
    expect(
      (
        await post(
          'logout-all',
          { userId: other.id },
          { cookie: first.cookie, 'x-csrf-token': first.token },
        )
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await post(
          'logout-all',
          {},
          { cookie: first.cookie, 'x-csrf-token': first.token },
        )
      ).statusCode,
    ).toBe(200);
    expect((await session(first.cookie)).statusCode).toBe(401);
    expect((await session(second.cookie)).statusCode).toBe(401);
    expect((await session(theirs.cookie)).statusCode).toBe(200);
  });
  it('password change requires the current password, changes the hash and revokes every session', async () => {
    const user = await fixture();
    const first = await login(user);
    const second = await login(user);
    const headers = { cookie: first.cookie, 'x-csrf-token': first.token };
    expect(
      (await post('change-password', { newPassword }, headers)).statusCode,
    ).toBe(400);
    expect(
      (
        await post(
          'change-password',
          { currentPassword: newPassword, newPassword },
          headers,
        )
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await post(
          'change-password',
          { currentPassword: password, newPassword, userId: randomUUID() },
          headers,
        )
      ).statusCode,
    ).toBe(400);
    const result = await post(
      'change-password',
      { currentPassword: password, newPassword },
      headers,
    );
    expect(result.statusCode).toBe(200);
    expect(result.headers['set-cookie']).toContain('Expires=Thu, 01 Jan 1970');
    expect((await session(first.cookie)).statusCode).toBe(401);
    expect((await session(second.cookie)).statusCode).toBe(401);
    expect(
      (await post('login', { email: user.email, password })).statusCode,
    ).toBe(401);
    await login(user, newPassword);
  });
  it('serializes competing password changes so only one succeeds', async () => {
    const user = await fixture();
    const first = await login(user);
    const second = await login(user);
    const result = await Promise.all([
      post(
        'change-password',
        { currentPassword: password, newPassword },
        { cookie: first.cookie, 'x-csrf-token': first.token },
      ),
      post(
        'change-password',
        { currentPassword: password, newPassword: `${newPassword} two` },
        { cookie: second.cookie, 'x-csrf-token': second.token },
      ),
    ]);
    expect(result.map((r) => r.statusCode).sort()).toEqual([200, 401]);
    expect(
      await db.client.authSession.count({
        where: { userId: user.id, revokedAt: null },
      }),
    ).toBe(0);
  });
  it('rejects missing, invalid and another session’s CSRF token', async () => {
    const user = await fixture();
    const first = await login(user);
    const second = await login(user);
    for (const token of ['', 'bad', second.token])
      expect(
        (
          await post(
            'logout-all',
            {},
            { cookie: first.cookie, 'x-csrf-token': token },
          )
        ).statusCode,
      ).toBe(403);
    expect((await session(first.cookie)).statusCode).toBe(200);
    expect(
      (
        await post(
          'logout-all',
          {},
          { cookie: first.cookie, 'x-csrf-token': first.token },
        )
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          url: '/api/v1/auth/csrf',
          headers: { cookie: first.cookie },
        })
      ).statusCode,
    ).toBe(401);
  });
  it.each(['https://evil.invalid', 'null', ''])(
    'rejects unsafe origin %s even before login',
    async (unsafeOrigin) => {
      expect(
        (
          await post(
            'login',
            { email: 'absent@example.invalid', password },
            { origin: unsafeOrigin },
          )
        ).statusCode,
      ).toBe(403);
    },
  );
  it('refuses missing Origin, simple form content and missing preflight header', async () => {
    for (const headers of [
      { 'content-type': 'application/json', 'x-hostelfit-request': '1' },
      { origin, 'content-type': 'text/plain', 'x-hostelfit-request': '1' },
      { origin, 'content-type': 'application/json' },
    ]) {
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/auth/login',
            headers,
            payload: '{}',
          })
        ).statusCode,
      ).toBe(403);
    }
  });
  it.each([origin, 'http://localhost:3000'])(
    'permits explicit credentialed CORS origin %s',
    async (allowed) => {
      const response = await app.inject({
        method: 'OPTIONS',
        url: '/api/v1/auth/login',
        headers: {
          origin: allowed,
          'access-control-request-method': 'POST',
          'access-control-request-headers':
            'content-type,x-hostelfit-request,x-csrf-token',
        },
      });
      expect(response.statusCode).toBe(204);
      expect(response.headers['access-control-allow-origin']).toBe(allowed);
      expect(response.headers['access-control-allow-credentials']).toBe('true');
      expect(
        String(response.headers['access-control-allow-methods']).split(/,\s*/),
      ).toContain('POST');
      expect(
        String(response.headers['access-control-allow-headers'])
          .toLowerCase()
          .split(/,\s*/),
      ).toEqual(
        expect.arrayContaining([
          'content-type',
          'x-hostelfit-request',
          'x-csrf-token',
        ]),
      );
    },
  );
  it.each([
    'http://localhost:3003',
    'http://127.0.0.1:3002',
    'https://evil.invalid',
  ])('refuses login preflight from %s', async (origin) => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/auth/login',
      headers: {
        origin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,x-hostelfit-request',
      },
    });
    expect(response.statusCode).toBe(403);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(
      response.headers['access-control-allow-credentials'],
    ).toBeUndefined();
  });
  it('denies previously authenticated accounts immediately on disable, including after reactivation', async () => {
    const user = await fixture();
    const auth = await login(user);
    await db.client.user.update({
      where: { id: user.id },
      data: { status: 'DISABLED' },
    });
    expect((await session(auth.cookie)).statusCode).toBe(401);
    await db.client.user.update({
      where: { id: user.id },
      data: { status: 'ACTIVE' },
    });
    expect((await session(auth.cookie)).statusCode).toBe(401);
  });
  it('enforces the ADMIN guard and revokes sessions when trusted role changes occur', async () => {
    const service = new AuthService(db.client, env.SESSION_TTL_SECONDS);
    app.get(
      '/test-admin',
      { preHandler: [requireAuthenticatedUser(service, env), requireAdmin] },
      () => ({ ok: true }),
    );
    const student = await fixture();
    const auth = await login(student);
    expect((await app.inject('/test-admin')).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          url: '/test-admin',
          headers: { cookie: auth.cookie },
        })
      ).statusCode,
    ).toBe(403);
    await db.client.user.update({
      where: { id: student.id },
      data: { role: 'ADMIN' },
    });
    expect((await session(auth.cookie)).statusCode).toBe(401);
    const admin = await login(student);
    expect(admin.result.json().user.role).toBe('ADMIN');
    expect(
      (
        await app.inject({
          url: '/test-admin',
          headers: { cookie: admin.cookie },
        })
      ).statusCode,
    ).toBe(200);
    expect(() =>
      requireStudentOwner(
        { userId: student.id, role: 'ADMIN', sessionId: randomUUID() },
        student.id,
      ),
    ).toThrow('Access denied');
    await db.client.user.update({
      where: { id: student.id },
      data: { status: 'DISABLED' },
    });
    expect(
      (
        await app.inject({
          url: '/test-admin',
          headers: { cookie: admin.cookie },
        })
      ).statusCode,
    ).toBe(401);
  });
  it('provisions a new admin only through trusted code and never overwrites an existing user', async () => {
    const email = `${randomUUID()}@example.invalid`;
    await provisionAdmin(db.client, email, password);
    const user = await db.client.user.findUniqueOrThrow({
      where: { normalizedEmail: email },
    });
    users.push(user.id);
    expect(user.role).toBe('ADMIN');
    await login(user);
    await expect(
      provisionAdmin(db.client, email, newPassword),
    ).rejects.toThrow();
    expect(
      (await db.client.user.findUniqueOrThrow({ where: { id: user.id } }))
        .passwordHash,
    ).toBe(user.passwordHash);
    expect((await post('register-admin', { email, password })).statusCode).toBe(
      404,
    );
  });
  it('limits login attempts', async () => {
    for (let i = 0; i < 10; i++)
      expect(
        (await post('login', { email: 'absent@example.invalid', password }))
          .statusCode,
      ).toBe(401);
    expect(
      (await post('login', { email: 'absent@example.invalid', password }))
        .statusCode,
    ).toBe(429);
  });
  it('limits registration attempts', async () => {
    const existing = await fixture();
    for (let i = 0; i < 5; i++)
      expect(
        (await post('register', { email: existing.email, password }))
          .statusCode,
      ).toBe(409);
    expect(
      (await post('register', { email: existing.email, password })).statusCode,
    ).toBe(429);
  });
  it('limits password-change attempts', async () => {
    const user = await fixture();
    const auth = await login(user);
    for (let i = 0; i < 5; i++)
      expect(
        (
          await post(
            'change-password',
            { currentPassword: newPassword, newPassword },
            { cookie: auth.cookie, 'x-csrf-token': auth.token },
          )
        ).statusCode,
      ).toBe(401);
    expect(
      (
        await post(
          'change-password',
          { currentPassword: newPassword, newPassword },
          { cookie: auth.cookie, 'x-csrf-token': auth.token },
        )
      ).statusCode,
    ).toBe(429);
  });
  it('does not leak passwords, cookies, hashes or CSRF material into logs', async () => {
    const user = await fixture();
    const auth = await login(user);
    await post(
      'change-password',
      { currentPassword: newPassword, newPassword: password },
      {
        cookie: auth.cookie,
        'x-csrf-token': auth.token,
        authorization: 'Bearer synthetic-secret',
      },
    );
    const output = logs.join('');
    expect(output).toContain('request_completed');
    for (const value of [
      password,
      newPassword,
      user.email,
      fixtureHash,
      auth.raw,
      auth.token,
      env.CSRF_SECRET,
      'synthetic-secret',
      digestCredential(auth.raw),
    ])
      expect(output).not.toContain(value);
  });
  it('hides internal failures behind the centralized error DTO', async () => {
    app.get('/test-failure', () => {
      throw new Error('Prisma passwordHash filesystem C:/secret');
    });
    const result = await app.inject('/test-failure');
    expect(result.statusCode).toBe(500);
    expect(result.json().error.code).toBe('INTERNAL_ERROR');
    expect(result.body + logs.join('')).not.toMatch(
      /Prisma|passwordHash|filesystem|C:\/secret/,
    );
  });
  it.each([
    { email: 'a'.repeat(400), password },
    { email: 'a@example.invalid', password: 'x'.repeat(1024) },
    { email: 'a@example.invalid', password: 'short' },
    { email: '\uD800@example.invalid', password },
  ])('rejects oversized or malformed credential fields', async (input) => {
    expect((await post('register', input)).statusCode).toBe(400);
  });
  it('returns safe malformed-JSON and oversized-body errors', async () => {
    const malformed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: browser,
      payload: '{"password":',
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.body).not.toContain('password');
    expect(
      (
        await post('login', {
          email: 'test@example.invalid',
          password: 'x'.repeat(17000),
        })
      ).statusCode,
    ).toBe(413);
  });
});
