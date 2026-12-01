import { WeightService } from '../src/modules/progress/weights.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import {
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
  it,
  expect,
  vi,
} from 'vitest';
import { createDatabase } from '@hostelfit/db';
import { workoutResponseSchema } from '@hostelfit/contracts';
import { verifyTestDatabase } from '../../../packages/db/scripts/local-guard.js';
import { buildApp } from '../src/app.js';
import { parseServerEnv } from '../src/config/env.js';
import { digestCredential } from '../src/modules/auth/service.js';
import { csrfToken } from '../src/modules/auth/guards.js';
import { hashPassword } from '../src/modules/auth/passwords.js';
import { WorkoutService } from '../src/modules/workouts/service.js';

const origin = 'http://127.0.0.1:3002';
let now: Date;
let db: ReturnType<typeof createDatabase>;
let app: Awaited<ReturnType<typeof buildApp>>;
let env: ReturnType<typeof parseServerEnv>;
let hash: string;
let logs: string[];
type Fixture = Awaited<ReturnType<typeof fixture>>;
let admin: Fixture, student: Fixture;

beforeAll(async () => {
  db = createDatabase(await verifyTestDatabase());
  hash = await hashPassword('Synthetic menu testing password');
});
beforeEach(async () => {
  now = new Date('2026-09-09T20:00:00.000Z');
  logs = [];
  env = parseServerEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    CSRF_SECRET: randomBytes(32).toString('hex'),
    CORS_ORIGINS: origin,
  });
  app = await buildApp(env, {
    database: db.client,
    now: () => now,
    logger: {
      level: 'info',
      stream: new Writable({
        write(chunk: Buffer, _encoding, done) {
          logs.push(chunk.toString());
          done();
        },
      }),
    },
  });
  admin = await fixture('ADMIN');
  student = await fixture('STUDENT');
});
// Audits intentionally prevent actor deletion. Every fixture is unique and lives only
// in this run's guarded temporary database, removed by the outer harness.
afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});
afterAll(async () => db.disconnect());
async function fixture(role: 'STUDENT' | 'ADMIN') {
  const id = randomUUID();
  await db.client.user.create({
    data: {
      id,
      email: id + '@example.invalid',
      normalizedEmail: id + '@example.invalid',
      role,
      status: 'ACTIVE',
      passwordHash: hash,
    },
  });
  const raw = randomBytes(32).toString('base64url');
  const session = await db.client.authSession.create({
    data: {
      userId: id,
      credentialHash: digestCredential(raw),
      createdAt: now,
      expiresAt: new Date('2030-01-01'),
    },
  });
  const context = { userId: id, role, sessionId: session.id };
  return {
    id,
    context,
    headers: {
      cookie: 'hostelfit_session=' + raw,
      origin,
      'content-type': 'application/json',
      'x-hostelfit-request': '1',
      'x-csrf-token': csrfToken(context, env.CSRF_SECRET),
    },
  };
}
function request(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  path: string,
  payload?: Record<string, unknown>,
  actor = admin,
  headers: Record<string, string> = {},
) {
  return app.inject({
    method,
    url: '/api/v1/' + path,
    headers: { ...actor.headers, ...headers },
    ...(payload ? { payload } : {}),
  });
}

const date = '2026-09-10',
  occurredAt = '2026-09-09T19:00:00.000Z';
async function setup() {
  await db.client.userProfile.upsert({
    where: { userId: student.id },
    create: {
      userId: student.id,
      weightKg: '90.000',
      timezone: 'Asia/Kolkata',
    },
    update: { weightKg: '90.000', timezone: 'Asia/Kolkata' },
  });
  return db.client.activityDefinition.create({
    data: {
      code: randomUUID(),
      name: 'Synthetic workout fixture',
      active: true,
      met: '3.80',
      source: 'Synthetic test fixture; not externally verified',
      sourceCode: 'test-activity',
    },
  });
}
type Activity = Awaited<ReturnType<typeof setup>>;
function input(activity: Activity) {
  return { activityId: activity.id, durationMinutes: 30, occurredAt };
}
function log(
  body: Record<string, unknown>,
  key: string = randomUUID(),
  actor = student,
  headers: Record<string, string> = {},
) {
  return request('POST', 'workouts', body, actor, {
    'idempotency-key': key,
    ...headers,
  });
}
async function logged(activity: Activity) {
  const r = await log(input(activity));
  expect(r.statusCode, r.body).toBe(201);
  return workoutResponseSchema.parse(r.json());
}
async function daily(actor = student, day = date) {
  const r = await request(
    'GET',
    'workouts/daily-expenditure?date=' + day,
    undefined,
    actor,
  );
  expect(r.statusCode, r.body).toBe(200);
  return r.json();
}
it('lists active activities without coefficient internals', async () => {
  const activity = await setup();
  const r = await request('GET', 'activities?limit=100', undefined, student);
  expect(r.statusCode).toBe(200);
  const item = r
    .json()
    .items.find((row: { id: string }) => row.id === activity.id);
  expect(item).toEqual({
    id: activity.id,
    code: activity.code,
    name: activity.name,
    source: activity.source,
    sourceCode: activity.sourceCode,
  });
});
it('activity catalogue requires authentication', async () =>
  expect(
    (await app.inject({ method: 'GET', url: '/api/v1/activities' })).statusCode,
  ).toBe(401));
it('inactive activities hidden and rejected', async () => {
  const a = await setup();
  await db.client.activityDefinition.update({
    where: { id: a.id },
    data: { active: false },
  });
  expect(
    (await request('GET', 'activities?limit=100', undefined, student))
      .json()
      .items.some((row: { id: string }) => row.id === a.id),
  ).toBe(false);
  expect((await log(input(a))).json().error.code).toBe('ACTIVITY_INACTIVE');
});
it('activity pagination is bounded and stable', async () => {
  await setup();
  const first = (
    await request('GET', 'activities?limit=1', undefined, student)
  ).json();
  const next = (
    await request(
      'GET',
      'activities?limit=1&cursor=' + first.nextCursor,
      undefined,
      student,
    )
  ).json();
  expect(next.items[0].id > first.items[0].id).toBe(true);
});
it.each(['limit=0', 'limit=101', 'cursor=no', 'met=5'])(
  'rejects activity query %s',
  async (query) =>
    expect(
      (await request('GET', 'activities?' + query, undefined, student))
        .statusCode,
    ).toBe(400),
);
it('valid workout uses trusted weight/MET and stores complete metadata', async () => {
  const a = await setup(),
    r = await logged(a);
  expect(r).toMatchObject({
    estimatedCaloriesBurned: '171.00',
    calculationWeightKg: '90.000',
    met: '3.80',
    durationMinutes: '30.00',
    estimated: true,
    estimatorName: 'Standard MET gross',
    estimatorVersion: '1.0.0',
    assumptionsVersion: 'standard-met-gross-v1',
    localDate: date,
    timezone: 'Asia/Kolkata',
  });
  expect(r.activity).toEqual({ id: a.id, name: a.name, code: a.code });
  expect(r.source).toBe(a.source);
  expect(r).not.toHaveProperty('userId');
});
it('unauthenticated creation denied', async () =>
  expect(
    (await log(input(await setup()), randomUUID(), student, { cookie: '' }))
      .statusCode,
  ).toBe(401));
it.each([
  'activities',
  'workouts?from=2026-09-10&to=2026-09-10',
  'workouts/daily-expenditure?date=2026-09-10',
])('ADMIN denied %s', async (path) =>
  expect((await request('GET', path, undefined, admin)).statusCode).toBe(403),
);
it.each(['POST', 'GET', 'DELETE'] as const)(
  'ADMIN denied workout %s',
  async (method) => {
    const a = await setup(),
      w = await logged(a);
    expect(
      (
        await request(
          method,
          method === 'POST' ? 'workouts' : 'workouts/' + w.id,
          method === 'GET' ? undefined : method === 'POST' ? input(a) : {},
          admin,
          { 'idempotency-key': randomUUID() },
        )
      ).statusCode,
    ).toBe(403);
  },
);
it.each([
  'userId',
  'ownerId',
  'caloriesBurned',
  'estimatedCaloriesBurned',
  'met',
  'coefficient',
  'calculationWeight',
  'weightKg',
  'estimatorName',
  'estimatorVersion',
  'role',
  'accountStatus',
  'createdAt',
  'updatedAt',
  'permissions',
  'admin',
  'timezone',
  'activityCode',
  'intensity',
])('rejects mass assignment %s', async (field) => {
  const a = await setup();
  expect((await log({ ...input(a), [field]: 'injected' })).statusCode).toBe(
    400,
  );
  expect(
    await db.client.workoutRecord.count({ where: { userId: student.id } }),
  ).toBe(0);
});
it.each(['absent', 'null'] as const)(
  'missing profile weight %s',
  async (mode) => {
    const a = await setup();
    if (mode === 'absent')
      await db.client.userProfile.delete({ where: { userId: student.id } });
    else
      await db.client.userProfile.update({
        where: { userId: student.id },
        data: { weightKg: null },
      });
    const r = await log(input(a));
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toMatchObject({
      code: 'PROFILE_INCOMPLETE',
      missingFields: ['weightKg'],
    });
  },
);
it('nonexistent activity safely rejected', async () => {
  const a = await setup();
  expect(
    (await log({ ...input(a), activityId: randomUUID() })).json().error.code,
  ).toBe('ACTIVITY_NOT_FOUND');
});
it.each([0, -1, 1440.01, 1.001, '30', null, 'Infinity', 1e100])(
  'rejects invalid duration %j',
  async (durationMinutes) =>
    expect(
      (await log({ ...input(await setup()), durationMinutes })).statusCode,
    ).toBe(400),
);
it('maximum duration accepted for completed session', async () => {
  const a = await setup();
  expect(
    (
      await log({
        ...input(a),
        durationMinutes: 1440,
        occurredAt: '2026-09-08T19:00:00.000Z',
      })
    ).statusCode,
  ).toBe(201);
});
it('half-up rounding is preserved in PostgreSQL', async () => {
  const a = await setup();
  await db.client.activityDefinition.update({
    where: { id: a.id },
    data: { met: 1 },
  });
  const r = await log({ ...input(a), durationMinutes: 0.01 });
  expect(r.statusCode, r.body).toBe(201);
  expect(r.json().estimatedCaloriesBurned).toBe('0.02');
});
it('90 to 80 kg does not change history or daily expenditure; future logs use 80', async () => {
  const a = await setup(),
    w = await logged(a);
  await db.client.userProfile.update({
    where: { userId: student.id },
    data: { weightKg: 80 },
  });
  expect(
    (await request('GET', 'workouts/' + w.id, undefined, student)).json(),
  ).toEqual(w);
  expect((await daily()).estimatedCaloriesBurned).toBe('171.00');
  expect(
    (
      await request('GET', 'daily-summary?date=' + date, undefined, student)
    ).json().workout.estimatedExpenditureKcal,
  ).toBe('171.00');
  expect((await logged(a)).estimatedCaloriesBurned).toBe('152.00');
  expect((await daily()).estimatedCaloriesBurned).toBe('323.00');
});
it('coefficient/name/source change preserves old snapshots; future logs use new coefficient', async () => {
  const a = await setup(),
    w = await logged(a);
  await db.client.activityDefinition.update({
    where: { id: a.id },
    data: {
      met: 8,
      name: 'Changed name',
      source: 'Changed reference',
      sourceCode: 'changed',
    },
  });
  expect(
    (await request('GET', 'workouts/' + w.id, undefined, student)).json(),
  ).toEqual(w);
  expect((await daily()).estimatedCaloriesBurned).toBe('171.00');
  expect(
    (
      await request('GET', 'daily-summary?date=' + date, undefined, student)
    ).json().workout.estimatedExpenditureKcal,
  ).toBe('171.00');
  const next = await logged(a);
  expect(next.estimatedCaloriesBurned).toBe('360.00');
  expect(next.activity.name).toBe('Changed name');
  expect(next.met).toBe('8.00');
});
it('exact retry remains original after profile and activity changes', async () => {
  const a = await setup(),
    key = randomUUID(),
    first = await log(input(a), key);
  await db.client.userProfile.update({
    where: { userId: student.id },
    data: { weightKg: 80 },
  });
  await db.client.activityDefinition.update({
    where: { id: a.id },
    data: { active: false },
  });
  const second = await log(input(a), key);
  expect(second.json()).toEqual(first.json());
  expect(
    await db.client.workoutRecord.count({ where: { userId: student.id } }),
  ).toBe(1);
});
it('concurrent same key creates one workout', async () => {
  const a = await setup(),
    key = randomUUID();
  const results = await Promise.all([log(input(a), key), log(input(a), key)]);
  expect(results.map((r) => r.statusCode)).toEqual([201, 201]);
  expect(results[0]!.json()).toEqual(results[1]!.json());
  expect(
    await db.client.workoutRecord.count({ where: { userId: student.id } }),
  ).toBe(1);
});
it('changed input conflicts with original key', async () => {
  const a = await setup(),
    key = randomUUID();
  await log(input(a), key);
  expect(
    (await log({ ...input(a), durationMinutes: 31 }, key)).json().error.code,
  ).toBe('IDEMPOTENCY_CONFLICT');
});
it('expired key remains reserved', async () => {
  const a = await setup(),
    key = randomUUID();
  await log(input(a), key);
  now = new Date(now.getTime() + 86400000);
  expect((await log(input(a), key)).json().error.code).toBe(
    'IDEMPOTENCY_EXPIRED',
  );
});
it('same key under another owner cannot replay first result', async () => {
  const a = await setup(),
    other = await fixture('STUDENT'),
    key = randomUUID();
  await db.client.userProfile.create({
    data: { userId: other.id, weightKg: 80, timezone: 'Asia/Kolkata' },
  });
  const first = await log(input(a), key),
    second = await log(input(a), key, other);
  expect(second.statusCode).toBe(201);
  expect(second.json().id).not.toBe(first.json().id);
  expect(second.json().estimatedCaloriesBurned).toBe('152.00');
});
it('receipt failure rolls back workout', async () => {
  const a = await setup();
  const faulty = db.client.$extends({
    query: {
      idempotencyRecord: {
        async create() {
          throw new Error('private receipt failure');
        },
      },
    },
  });
  await expect(
    new WorkoutService(faulty as unknown as typeof db.client, () => now).create(
      student.context,
      input(a),
      randomUUID(),
    ),
  ).rejects.toThrow();
  expect(
    await db.client.workoutRecord.count({ where: { userId: student.id } }),
  ).toBe(0);
  expect(
    await db.client.idempotencyRecord.count({ where: { actorId: student.id } }),
  ).toBe(0);
});
it.each(['', 'short', 'x'.repeat(129), 'bad!key-value-long'])(
  'rejects key %s',
  async (key) =>
    expect((await log(input(await setup()), key)).statusCode).toBe(400),
);
it('own history works and foreign/nonexistent IDs both 404', async () => {
  const w = await logged(await setup()),
    other = await fixture('STUDENT');
  expect(
    (await request('GET', 'workouts/' + w.id, undefined, student)).statusCode,
  ).toBe(200);
  for (const id of [w.id, randomUUID()])
    expect(
      (await request('GET', 'workouts/' + id, undefined, other)).json().error
        .code,
    ).toBe('WORKOUT_NOT_FOUND');
});
it.each(['disabled', 'revoked', 'expired'] as const)(
  'denies %s session',
  async (mode) => {
    const a = await setup();
    if (mode === 'disabled')
      await db.client.user.update({
        where: { id: student.id },
        data: { status: 'DISABLED' },
      });
    else
      await db.client.authSession.update({
        where: { id: student.context.sessionId },
        data:
          mode === 'revoked'
            ? { revokedAt: now }
            : { expiresAt: new Date(now.getTime() + 1) },
      });
    if (mode === 'expired') now = new Date(now.getTime() + 2);
    expect((await log(input(a))).statusCode).toBe(401);
  },
);
it('history sorts newest first and cursors survive anchor deletion', async () => {
  const a = await setup();
  await log({ ...input(a), occurredAt: '2026-09-09T18:00:00.000Z' });
  await logged(a);
  await logged(a);
  const path = 'workouts?from=2026-09-09&to=2026-09-10&limit=1';
  const first = (await request('GET', path, undefined, student)).json();
  expect(first.items[0].occurredAt).toBe(occurredAt);
  await request('DELETE', 'workouts/' + first.items[0].id, {}, student);
  const second = (
    await request(
      'GET',
      path + '&cursor=' + encodeURIComponent(first.nextCursor),
      undefined,
      student,
    )
  ).json();
  expect(second.items[0].id < first.items[0].id).toBe(true);
  const third = (
    await request(
      'GET',
      path + '&cursor=' + encodeURIComponent(second.nextCursor),
      undefined,
      student,
    )
  ).json();
  expect(third.items[0].occurredAt).toBe('2026-09-09T18:00:00.000Z');
  expect(third.nextCursor).toBeNull();
});
it('history date/activity filters and ownership enforced', async () => {
  const a = await setup();
  await logged(a);
  for (const suffix of [
    'from=2026-09-09&to=2026-09-09',
    'from=' + date + '&to=' + date + '&activityId=' + randomUUID(),
  ])
    expect(
      (await request('GET', 'workouts?' + suffix, undefined, student)).json()
        .items,
    ).toEqual([]);
  expect(
    (
      await request(
        'GET',
        'workouts?from=' + date + '&to=' + date,
        undefined,
        await fixture('STUDENT'),
      )
    ).json().items,
  ).toEqual([]);
});
it.each([
  'limit=0',
  'limit=101',
  'cursor=invalid',
  'cursor=2026-09-09T19:00:00.000Z|------------------------------------',
  'userId=other',
])('rejects history query %s', async (extra) =>
  expect(
    (
      await request(
        'GET',
        'workouts?from=' + date + '&to=' + date + '&' + extra,
        undefined,
        student,
      )
    ).statusCode,
  ).toBe(400),
);
it.each([
  '',
  '?from=2026-01-01&to=2026-09-10',
  '?from=2026-09-11&to=2026-09-10',
])('bounds history dates %s', async (query) =>
  expect(
    (await request('GET', 'workouts' + query, undefined, student)).statusCode,
  ).toBe(400),
);
it('delete is owner-scoped, repeatable and leaves catalogue intact', async () => {
  const a = await setup(),
    w = await logged(a),
    other = await fixture('STUDENT');
  expect(
    (await request('DELETE', 'workouts/' + w.id, {}, other)).statusCode,
  ).toBe(204);
  expect((await daily()).workoutCount).toBe(1);
  for (let n = 0; n < 2; n++)
    expect(
      (await request('DELETE', 'workouts/' + w.id, {}, student)).statusCode,
    ).toBe(204);
  expect(
    (await request('GET', 'workouts/' + w.id, undefined, student)).statusCode,
  ).toBe(404);
  expect(
    await db.client.activityDefinition.findUnique({ where: { id: a.id } }),
  ).toEqual(a);
  expect(await daily()).toMatchObject({
    hasLogs: false,
    workoutCount: 0,
    estimatedCaloriesBurned: null,
  });
});
it('deleted receipt cannot resurrect workout', async () => {
  const a = await setup(),
    key = randomUUID(),
    r = await log(input(a), key);
  await request('DELETE', 'workouts/' + r.json().id, {}, student);
  expect((await log(input(a), key)).json().error.code).toBe(
    'IDEMPOTENCY_RESULT_DELETED',
  );
});
it('multiple workouts aggregate only owner snapshots', async () => {
  const a = await setup();
  await logged(a);
  await logged(a);
  expect(await daily()).toMatchObject({
    workoutCount: 2,
    durationMinutes: '60.00',
    estimatedCaloriesBurned: '342.00',
    hasLogs: true,
  });
  expect((await daily(await fixture('STUDENT'))).hasLogs).toBe(false);
});
it('no logs differs from rounded zero expenditure', async () => {
  expect(await daily()).toMatchObject({
    hasLogs: false,
    estimatedCaloriesBurned: null,
  });
  const a = await setup();
  await db.client.activityDefinition.update({
    where: { id: a.id },
    data: { met: '0.01' },
  });
  await db.client.userProfile.update({
    where: { userId: student.id },
    data: { weightKg: '0.001' },
  });
  const r = await log({ ...input(a), durationMinutes: 0.01 });
  expect(r.statusCode, r.body).toBe(201);
  expect(await daily()).toMatchObject({
    hasLogs: true,
    estimatedCaloriesBurned: '0.00',
  });
});
it('profile timezone changes never rebucket historical workouts', async () => {
  const a = await setup(),
    w = await logged(a);
  await db.client.userProfile.update({
    where: { userId: student.id },
    data: { timezone: 'America/Los_Angeles' },
  });
  expect(
    (await request('GET', 'workouts/' + w.id, undefined, student)).json()
      .localDate,
  ).toBe(date);
  expect((await daily()).estimatedCaloriesBurned).toBe('171.00');
  expect(
    (
      await request('GET', 'daily-summary?date=' + date, undefined, student)
    ).json().workout.estimatedExpenditureKcal,
  ).toBe('171.00');
  expect((await daily(student, '2026-09-09')).hasLogs).toBe(false);
});
it.each([
  ['2026-09-03T06:00:00.000Z', 201],
  ['2026-09-02T06:00:00.000Z', 400],
  ['2026-09-10T06:00:00.000Z', 400],
  ['2026-09-09T19:59:00.000Z', 400],
  ['invalid', 400],
] as const)('date policy %s', async (time, status) =>
  expect(
    (await log({ ...input(await setup()), occurredAt: time })).statusCode,
  ).toBe(status),
);
it.each(['POST', 'DELETE'] as const)('CSRF protects %s', async (method) => {
  const a = await setup(),
    w = await logged(a);
  for (const headers of [
    { 'x-csrf-token': '' },
    { 'x-csrf-token': 'a'.repeat(64) },
    { origin: 'https://evil.invalid' },
    { origin: '' },
    { 'x-hostelfit-request': '' },
  ])
    expect(
      (
        await request(
          method,
          method === 'POST' ? 'workouts' : 'workouts/' + w.id,
          method === 'POST' ? input(a) : {},
          student,
          { 'idempotency-key': randomUUID(), ...headers },
        )
      ).statusCode,
    ).toBe(403);
});
it('exact-origin credentialed CORS preserved', async () => {
  for (const [selected, status] of [
    [origin, 204],
    ['https://evil.invalid', 403],
  ] as const) {
    const r = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/workouts',
      headers: {
        origin: selected,
        'access-control-request-method': 'POST',
        'access-control-request-headers':
          'content-type,x-csrf-token,idempotency-key',
      },
    });
    expect(r.statusCode).toBe(status);
    if (status === 204)
      expect(r.headers['access-control-allow-origin']).toBe(origin);
  }
});
it('malformed and oversized JSON return safe errors', async () => {
  for (const [payload, status] of [
    ['{', 400],
    [JSON.stringify({ data: 'x'.repeat(17000) }), 413],
  ] as const) {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/workouts',
      headers: { ...student.headers, 'idempotency-key': randomUUID() },
      payload,
    });
    expect(r.statusCode).toBe(status);
    expect(r.body).not.toMatch(/Prisma|SELECT|INSERT/);
  }
});
it('private consumption/weight and credentials absent from logs', async () => {
  const a = await setup();
  await logged(a);
  const text = logs.join('');
  for (const value of [
    a.id,
    a.name,
    student.headers.cookie.split('=')[1]!,
    student.headers['x-csrf-token'],
    'weightKg',
    '90.000',
  ])
    expect(text).not.toContain(value);
});
it('no PATCH endpoint edits immutable snapshots', async () => {
  const w = await logged(await setup());
  expect(
    (await request('PATCH', 'workouts/' + w.id, { calories: 1 }, student))
      .statusCode,
  ).toBe(404);
});
async function pausedCreate(activity: Activity) {
  let entered!: () => void, release!: () => void;
  const started = new Promise<void>((resolve) => {
      entered = resolve;
    }),
    gate = new Promise<void>((resolve) => {
      release = resolve;
    });
  const delayed = db.client.$extends({
    query: {
      workoutRecord: {
        async create({ args, query }) {
          entered();
          await gate;
          return query(args);
        },
      },
    },
  });
  const result = new WorkoutService(
    delayed as unknown as typeof db.client,
    () => now,
  ).create(student.context, input(activity), randomUUID());
  await Promise.race([
    started,
    result.then(() => {
      throw new Error('Create did not pause');
    }),
  ]);
  return { release, result };
}
it('profile weight race stores one coherent weight', async () => {
  const a = await setup(),
    p = await pausedCreate(a);
  const update = db.client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${student.id}::uuid FOR UPDATE`;
    await tx.userProfile.update({
      where: { userId: student.id },
      data: { weightKg: 80 },
    });
  });
  p.release();
  const [w] = await Promise.all([p.result, update]);
  expect(w.calculationWeightKg).toBe('90.000');
  expect(w.estimatedCaloriesBurned).toBe('171.00');
  expect((await logged(a)).estimatedCaloriesBurned).toBe('152.00');
});
it('activity update race preserves selected coefficient', async () => {
  const a = await setup(),
    p = await pausedCreate(a);
  const update = db.client.activityDefinition.update({
    where: { id: a.id },
    data: { met: 8 },
  });
  p.release();
  const [w] = await Promise.all([p.result, update]);
  expect(w.met).toBe('3.80');
  expect(w.estimatedCaloriesBurned).toBe('171.00');
  expect((await logged(a)).estimatedCaloriesBurned).toBe('360.00');
});
it('revocation follows user-lock live authorization semantics', async () => {
  const a = await setup(),
    p = await pausedCreate(a);
  const revoke = db.client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${student.id}::uuid FOR UPDATE`;
    await tx.authSession.update({
      where: { id: student.context.sessionId },
      data: { revokedAt: now },
    });
  });
  p.release();
  await Promise.all([p.result, revoke]);
  expect((await log(input(a))).statusCode).toBe(401);
  await expect(
    new WorkoutService(db.client, () => now).create(
      student.context,
      input(a),
      randomUUID(),
    ),
  ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
});
it('simultaneous delete/read has safe outcomes', async () => {
  const w = await logged(await setup());
  const [r, d] = await Promise.all([
    request('GET', 'workouts/' + w.id, undefined, student),
    request('DELETE', 'workouts/' + w.id, {}, student),
  ]);
  expect([200, 404]).toContain(r.statusCode);
  expect(d.statusCode).toBe(204);
  expect((await daily()).hasLogs).toBe(false);
});
it('database blocks snapshot mutation and catalogue deletion with history', async () => {
  const a = await setup(),
    w = await logged(a);
  await expect(
    db.client.workoutRecord.update({
      where: { id: w.id },
      data: { expenditureKcalSnapshot: 1 },
    }),
  ).rejects.toThrow();
  await expect(
    db.client.activityDefinition.delete({ where: { id: a.id } }),
  ).rejects.toThrow();
});
it.each(['negative-met', 'missing-source', 'wrong-result'] as const)(
  'database rejects %s',
  async (mode) => {
    const a = await setup();
    if (mode === 'negative-met')
      await expect(
        db.client.activityDefinition.update({
          where: { id: a.id },
          data: { met: -1 },
        }),
      ).rejects.toThrow();
    else if (mode === 'missing-source')
      await expect(
        db.client.activityDefinition.update({
          where: { id: a.id },
          data: { source: null },
        }),
      ).rejects.toThrow();
    else {
      const w = await logged(a),
        row = await db.client.workoutRecord.findUniqueOrThrow({
          where: { id: w.id },
        });
      await expect(
        db.client.workoutRecord.create({
          data: { ...row, id: randomUUID(), expenditureKcalSnapshot: 1 },
        }),
      ).rejects.toThrow();
    }
  },
);
it('legacy unavailable workout does not become a fabricated zero', async () => {
  const a = await setup();
  await db.client.workoutRecord.create({
    data: {
      userId: student.id,
      activityDefinitionId: a.id,
      activityNameSnapshot: 'Legacy',
      durationMinutes: 30,
      occurredAt: new Date(occurredAt),
      localDate: new Date(date),
      timezone: 'Asia/Kolkata',
    },
  });
  expect(await daily()).toMatchObject({
    hasLogs: true,
    workoutCount: 1,
    estimatedCaloriesBurned: null,
    missingEstimateCount: 1,
    calculationStatus: 'UNAVAILABLE',
  });
  await logged(a);
  expect(await daily()).toMatchObject({
    estimatedCaloriesBurned: '171.00',
    calculationStatus: 'PARTIAL',
    missingEstimateCount: 1,
  });
});
it('unexpected persistence failure is sanitized and leaves no receipt', async () => {
  const a = await setup();
  const faulty = db.client.$extends({
    query: {
      workoutRecord: {
        async create() {
          throw new Error('PRIVATE_SQL_WEIGHT_SECRET');
        },
      },
    },
  });
  const otherApp = await buildApp(env, {
    database: faulty as unknown as typeof db.client,
    now: () => now,
    logger: false,
  });
  try {
    const r = await otherApp.inject({
      method: 'POST',
      url: '/api/v1/workouts',
      headers: { ...student.headers, 'idempotency-key': randomUUID() },
      payload: input(a),
    });
    expect(r.statusCode).toBe(500);
    expect(r.json().error.code).toBe('INTERNAL_ERROR');
    expect(r.body).not.toContain('PRIVATE_SQL');
    expect(
      await db.client.idempotencyRecord.count({
        where: { actorId: student.id },
      }),
    ).toBe(0);
  } finally {
    await otherApp.close();
  }
});

const weightBody = { weightKg: '80.125', measuredAt: occurredAt };
const createWeight = (
  body: Record<string, unknown> = weightBody,
  key: string = randomUUID(),
) => request('POST', 'weights', body, student, { 'idempotency-key': key });
const historyPath = 'weights?from=2026-09-01&to=2026-09-30';
const weeklyPath = 'progress/weekly?date=2026-09-10';
it('creates once on concurrent retries and detects changed payloads or duplicate instants', async () => {
  await setup();
  const key = randomUUID();
  const [a, b] = await Promise.all([
    createWeight(weightBody, key),
    createWeight(weightBody, key),
  ]);
  expect(a.statusCode, a.body).toBe(201);
  expect(b.json()).toEqual(a.json());
  expect(a.json()).toMatchObject({
    localDate: date,
    timezone: 'Asia/Kolkata',
    weightKg: '80.125',
  });
  expect(
    (await createWeight({ ...weightBody, weightKg: '81' }, key)).statusCode,
  ).toBe(409);
  expect((await createWeight()).statusCode).toBe(409);
  expect(
    (await request('GET', historyPath, undefined, student)).json().items,
  ).toHaveLength(1);
});
it.each([
  { weightKg: '0' },
  { weightKg: '-1' },
  { weightKg: '10000' },
  { weightKg: '1.0001' },
  { weightKg: 80 },
  { unit: 'lb' },
  { ownerId: randomUUID() },
  { role: 'ADMIN' },
  { measuredAt: '2026-02-30T00:00:00.000Z' },
  { measuredAt: '2026-09-10T00:00:00.000Z' },
  { measuredAt: '2026-09-09' },
])('rejects invalid weight input %#', async (invalid) => {
  await setup();
  expect((await createWeight({ ...weightBody, ...invalid })).statusCode).toBe(
    400,
  );
});
it('keeps history private even for admin or revoked sessions', async () => {
  await setup();
  const record = (await createWeight()).json(),
    other = await fixture('STUDENT');
  for (const path of [
    'weights/' + record.id,
    historyPath,
    weeklyPath,
    'progress/monthly?date=' + date,
  ]) {
    expect((await request('GET', path, undefined, admin)).statusCode).toBe(403);
    expect(
      (await request('GET', path, undefined, student)).headers['cache-control'],
    ).toBe('private, no-store');
  }
  const foreign = await request(
    'GET',
    'weights/' + record.id,
    undefined,
    other,
  );
  const absent = await request(
    'GET',
    'weights/' + randomUUID(),
    undefined,
    other,
  );
  expect(foreign.statusCode).toBe(404);
  expect(absent.json().error.code).toBe(foreign.json().error.code);
  for (const method of ['PATCH', 'DELETE'] as const)
    expect(
      (
        await request(
          method,
          'weights/' + record.id,
          method === 'PATCH' ? { weightKg: '50' } : {},
          other,
          { 'if-match': '"' + record.updatedAt + '"' },
        )
      ).statusCode,
    ).toBe(404);
  expect(
    (await request('GET', historyPath, undefined, other)).json().items,
  ).toEqual([]);
  expect(
    (await request('GET', weeklyPath, undefined, other)).json().weight.count,
  ).toBe(0);
  await db.client.authSession.update({
    where: { id: student.context.sessionId },
    data: { revokedAt: now },
  });
  expect(
    (await request('GET', weeklyPath, undefined, student)).statusCode,
  ).toBe(401);
});
it('preserves original timezone, profile and workout snapshots through contested corrections and deletion', async () => {
  const a = await setup(),
    workout = await logged(a),
    key = randomUUID();
  const initial = (await createWeight(weightBody, key)).json(),
    path = 'weights/' + initial.id;
  await db.client.userProfile.update({
    where: { userId: student.id },
    data: { timezone: 'UTC' },
  });
  const headers = { 'if-match': '"' + initial.updatedAt + '"' };
  const pair = await Promise.all(
    ['75', '76'].map((weightKg) =>
      request(
        'PATCH',
        path,
        { weightKg, measuredAt: '2026-09-09T19:30:00.000Z' },
        student,
        headers,
      ),
    ),
  );
  expect(pair.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  const edited = pair.find((r) => r.statusCode === 200)!.json();
  expect(edited.localDate).toBe(date);
  expect(edited.timezone).toBe('Asia/Kolkata');
  expect((await request('DELETE', path, {}, student, headers)).statusCode).toBe(
    409,
  );
  expect(
    (
      await request('DELETE', path, {}, student, {
        'if-match': '"' + edited.updatedAt + '"',
      })
    ).statusCode,
  ).toBe(204);
  expect((await createWeight(weightBody, key)).statusCode).toBe(409);
  expect(
    (await request('GET', 'workouts/' + workout.id, undefined, student)).json(),
  ).toEqual(workout);
  expect(
    (
      await db.client.userProfile.findUniqueOrThrow({
        where: { userId: student.id },
      })
    ).weightKg?.toString(),
  ).toBe('90');
});
it('orders pages and measures only the recorded changes, including intermediate extrema', async () => {
  await setup();
  const read = async () => {
    const r = await request('GET', weeklyPath, undefined, student);
    expect(r.statusCode, r.body).toBe(200);
    return r.json();
  };
  expect((await read()).weight).toMatchObject({
    count: 0,
    changeKg: null,
    first: null,
    latest: null,
    changeStatus: 'UNAVAILABLE',
  });
  const make = async (kg: string, hour: string) => {
    const r = await createWeight({
      weightKg: kg,
      measuredAt: '2026-09-09T' + hour + ':00:00.000Z',
    });
    expect(r.statusCode, r.body).toBe(201);
    return r.json();
  };
  const first = await make('80', '10');
  expect((await read()).weight).toMatchObject({ count: 1, changeKg: null });
  const last = await make('78', '12');
  await make('70', '11');
  const report = await read();
  expect(report.weight).toMatchObject({
    count: 3,
    first: { id: first.id },
    latest: { id: last.id },
    minimumKg: '70.000',
    maximumKg: '80.000',
    changeKg: '-2.000',
    absoluteChangeKg: '2.000',
    percentageChange: '-2.50',
  });
  expect(report.days).toHaveLength(7);
  expect(report.days[2].weights.count).toBe(3);
  const page = (
    await request('GET', historyPath + '&limit=2', undefined, student)
  ).json();
  expect(page.items[0].id).toBe(first.id);
  expect(page.items).toHaveLength(2);
  const tail = (
    await request(
      'GET',
      historyPath + '&limit=2&cursor=' + encodeURIComponent(page.nextCursor),
      undefined,
      student,
    )
  ).json();
  expect(tail.items.map((item: { id: string }) => item.id)).toEqual([last.id]);
  expect(tail.nextCursor).toBeNull();
  const month = (
    await request('GET', 'progress/monthly?date=2024-02-29', undefined, student)
  ).json();
  expect(month.days).toHaveLength(29);
  expect(month.weight.count).toBe(0);
});
it('rolls back a weight when writing the receipt fails', async () => {
  await setup();
  const faulty = db.client.$extends({
    query: {
      idempotencyRecord: {
        async create() {
          throw Error('test receipt failure');
        },
      },
    },
  });
  await expect(
    new WeightService(faulty as unknown as typeof db.client, () => now).create(
      student.context,
      weightBody,
      randomUUID(),
    ),
  ).rejects.toThrow('test receipt failure');
  expect(
    await db.client.weightEntry.count({ where: { userId: student.id } }),
  ).toBe(0);
});
it('rejects missing CSRF, malformed version and unbounded or injected queries', async () => {
  await setup();
  expect(
    (
      await request('POST', 'weights', weightBody, student, {
        'x-csrf-token': '',
        'idempotency-key': randomUUID(),
      })
    ).statusCode,
  ).toBe(403);
  const id = (await createWeight()).json().id;
  expect(
    (await request('PATCH', 'weights/' + id, { weightKg: '10' }, student))
      .statusCode,
  ).toBe(400);
  for (const path of [
    historyPath + '&limit=101',
    historyPath + '&cursor=x',
    'weights?from=2026-01-01&to=2026-12-31',
    weeklyPath + '&userId=x',
    'progress/monthly?date=2026-02-29',
  ])
    expect((await request('GET', path, undefined, student)).statusCode).toBe(
      400,
    );
});

it('selects exact historical goal intervals even without any target snapshot', async () => {
  const dates = ['2026-08-01', '2026-09-07', '2026-09-10', '2026-09-14'];
  const kinds = [
    'GENERAL_FITNESS',
    'WEIGHT_LOSS',
    'MUSCLE_GAIN',
    'GENERAL_FITNESS',
  ] as const;
  for (const [i, date] of dates.entries()) {
    await db.client.fitnessGoal.create({
      data: {
        userId: student.id,
        kind: kinds[i]!,
        effectiveAt: new Date(date),
        endedAt: dates[i + 1] ? new Date(dates[i + 1]!) : null,
      },
    });
  }
  const report = (await request('GET', weeklyPath, undefined, student)).json();
  expect(report.goals.map((g: { kind: string }) => g.kind)).toEqual([
    'WEIGHT_LOSS',
    'MUSCLE_GAIN',
  ]);
  expect(
    report.days.every(
      (d: { target: { available: boolean } }) => !d.target.available,
    ),
  ).toBe(true);
});
