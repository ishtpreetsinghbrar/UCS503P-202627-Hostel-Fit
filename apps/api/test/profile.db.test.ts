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
import {
  profileResponseSchema,
  calorieTargetResponseSchema,
  apiErrorSchema,
} from '@hostelfit/contracts';
import { verifyTestDatabase } from '../../../packages/db/scripts/local-guard.js';
import { buildApp } from '../src/app.js';
import { parseServerEnv } from '../src/config/env.js';
import { digestCredential } from '../src/modules/auth/service.js';
import { csrfToken } from '../src/modules/auth/guards.js';
import { hashPassword } from '../src/modules/auth/passwords.js';
import { ProfileGoalService } from '../src/modules/profile/service.js';
const origin = 'http://127.0.0.1:3002';
const initialTime = '2026-09-09T20:00:00.000Z';
let now: Date;
let db: ReturnType<typeof createDatabase>;
let app: Awaited<ReturnType<typeof buildApp>>;
let env: ReturnType<typeof parseServerEnv>;
let ids: string[];
let logs: string[];
let hash: string;
type Fixture = Awaited<ReturnType<typeof fixture>>;
let student: Fixture;
const complete = {
  displayName: 'Private synthetic student',
  birthYear: 2000,
  heightCm: 180,
  weightKg: 80,
  estimatorSex: 'MALE_COEFFICIENT' as const,
  activityLevel: 'SEDENTARY_LIGHT' as const,
  timezone: 'Asia/Kolkata',
};
beforeAll(async () => {
  db = createDatabase(await verifyTestDatabase());
  hash = await hashPassword('Synthetic profile testing password');
});
beforeEach(async () => {
  now = new Date(initialTime);
  ids = [];
  logs = [];
  env = parseServerEnv({
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    CSRF_SECRET: randomBytes(32).toString('hex'),
    CORS_ORIGINS: origin,
  });
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      logs.push(chunk.toString());
      done();
    },
  });
  app = await buildApp(env, {
    database: db.client,
    now: () => now,
    logger: { level: 'info', stream },
  });
  student = await fixture();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
  await db.client.user.deleteMany({ where: { id: { in: ids } } });
});
afterAll(async () => db.disconnect());
async function fixture(role: 'STUDENT' | 'ADMIN' = 'STUDENT') {
  const id = randomUUID();
  ids.push(id);
  await db.client.user.create({
    data: {
      id,
      email: `${id}@example.invalid`,
      normalizedEmail: `${id}@example.invalid`,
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
  const context = { userId: id, sessionId: session.id, role };
  return {
    id,
    context,
    headers: {
      cookie: `hostelfit_session=${raw}`,
      origin,
      'x-hostelfit-request': '1',
      'content-type': 'application/json',
      'x-csrf-token': csrfToken(context, env.CSRF_SECRET),
    },
  };
}
function get(path: string, user = student) {
  return app.inject({ url: `/api/v1/${path}`, headers: user.headers });
}
function patch(
  payload: Record<string, unknown> = complete,
  headers = student.headers,
) {
  return app.inject({
    method: 'PATCH',
    url: '/api/v1/profile',
    payload,
    headers,
  });
}
function goal(kind = 'GENERAL_FITNESS', headers = student.headers) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/goals',
    payload: { kind },
    headers,
  });
}
function recalc() {
  return app.inject({
    method: 'POST',
    url: '/api/v1/calorie-target/recalculate',
    payload: {},
    headers: student.headers,
  });
}
async function ready() {
  expect((await patch()).statusCode).toBe(200);
  expect((await goal()).statusCode).toBe(201);
}
async function countTargets() {
  return db.client.calorieTargetEstimate.count({
    where: { userId: student.id },
  });
}
describe('real PostgreSQL student profile and target workflows', () => {
  it('paginates legacy target records sharing an instant without skipping one', async () => {
    await ready();
    const existing = await db.client.calorieTargetEstimate.findFirstOrThrow({
      where: { userId: student.id },
    });
    await db.client.calorieTargetEstimate.create({
      data: {
        ...existing,
        id: randomUUID(),
        inputFingerprint: null,
        assumptionsVersion: 'legacy-fixture',
        estimatorVersion: '0.0.0',
      },
    });
    const first = (await get('calorie-target/history?limit=1')).json();
    expect(first.nextCursor).not.toBeNull();
    const second = (
      await get(`calorie-target/history?limit=1&cursor=${first.nextCursor}`)
    ).json();
    expect(second.estimates).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(second.estimates[0].estimator.version).not.toBe(
      first.estimates[0].estimator.version,
    );
  });
  it('does not accept another owner’s goal or target cursor', async () => {
    await ready();
    const other = await fixture();
    const goalId = (await get('goals/current')).json().goal.id;
    const target = await db.client.calorieTargetEstimate.findFirstOrThrow({
      where: { userId: student.id },
    });
    expect((await get(`goals?cursor=${goalId}`, other)).statusCode).toBe(400);
    expect(
      (await get(`calorie-target/history?cursor=${target.id}`, other))
        .statusCode,
    ).toBe(400);
  });
  it('does not reuse an old algorithm’s snapshot as the current target', async () => {
    await patch();
    const historical = await db.client.fitnessGoal.create({
      data: { userId: student.id, kind: 'GENERAL_FITNESS', effectiveAt: now },
    });
    await db.client.calorieTargetEstimate.create({
      data: {
        userId: student.id,
        goalId: historical.id,
        targetKcal: 2000,
        estimatorName: 'Old synthetic fixture',
        estimatorVersion: '0.0.0',
        assumptionsVersion: 'legacy',
        calculatedAt: now,
        localDate: new Date('2026-09-09'),
        timezone: 'UTC',
      },
    });
    expect((await get('calorie-target')).json().error.code).toBe(
      'TARGET_RECALCULATION_REQUIRED',
    );
    expect((await recalc()).statusCode).toBe(200);
    const history = (await get('calorie-target/history')).json().estimates;
    expect(history).toHaveLength(2);
    expect(history[1].estimator.version).toBe('0.0.0');
    expect(history[1].estimatedMaintenanceKcal).toBeNull();
  });
  it('recalculates for sex, activity, height and birth-year changes', async () => {
    await ready();
    for (const update of [
      { estimatorSex: 'FEMALE_COEFFICIENT' },
      { activityLevel: 'MODERATE' },
      { heightCm: 181 },
      { birthYear: 2001 },
    ])
      expect((await patch(update)).statusCode).toBe(200);
    expect(await countTargets()).toBe(5);
  });
  it('rolls back a valid profile change on unexpected target insertion failure without leaking SQL', async () => {
    await ready();
    const original = db.client.$transaction.bind(db.client);
    vi.spyOn(db.client, '$transaction').mockImplementation(((
      work: (tx: unknown) => Promise<unknown>,
    ) =>
      original(async (tx) => {
        const delegate = new Proxy(tx.calorieTargetEstimate, {
          get(target, key) {
            if (key === 'create')
              return () => {
                throw new Error('SECRET SQL synthetic failure');
              };
            return Reflect.get(target, key);
          },
        });
        return work(
          new Proxy(tx, {
            get(target, key) {
              return key === 'calorieTargetEstimate'
                ? delegate
                : Reflect.get(target, key);
            },
          }),
        );
      })) as typeof db.client.$transaction);
    const response = await patch({ weightKg: 81 });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('SECRET');
    expect(logs.join('')).not.toContain('SECRET');
    vi.restoreAllMocks();
    expect((await get('profile')).json().profile.weightKg).toBe(80);
    expect(await countTargets()).toBe(1);
  });
  it('returns null before profile creation and a safe allowlisted DTO after creation', async () => {
    expect((await get('profile')).json()).toEqual({ profile: null });
    const result = await patch();
    expect(result.statusCode).toBe(200);
    expect(profileResponseSchema.parse(result.json())).toEqual({
      profile: complete,
    });
    expect(result.body).not.toContain(student.id);
    expect((await get('profile')).json()).toEqual(result.json());
  });
  it.each([
    'profile',
    'goals',
    'goals/current',
    'calorie-target',
    'calorie-target/history',
  ])('denies unauthenticated %s', async (path) =>
    expect((await app.inject({ url: `/api/v1/${path}` })).statusCode).toBe(401),
  );
  it('denies unauthenticated mutation', async () =>
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: '/api/v1/profile',
          payload: complete,
          headers: { origin },
        })
      ).statusCode,
    ).toBe(401));
  it.each([
    'profile',
    'goals',
    'goals/current',
    'calorie-target',
    'calorie-target/history',
  ])('denies ADMIN access to %s', async (path) =>
    expect((await get(path, await fixture('ADMIN'))).statusCode).toBe(403),
  );
  it('denies ADMIN profile and goal writes', async () => {
    const admin = await fixture('ADMIN');
    expect((await patch(complete, admin.headers)).statusCode).toBe(403);
    expect((await goal('MUSCLE_GAIN', admin.headers)).statusCode).toBe(403);
  });
  it.each([
    'userId',
    'ownerId',
    'role',
    'accountStatus',
    'passwordHash',
    'createdAt',
    'updatedAt',
    'admin',
    'isAdmin',
    'permissions',
    'currentMessId',
    'activityMultiplier',
    'targetKcal',
    'weightLb',
    'unknown',
  ])('rejects mass assignment of %s', async (key) => {
    const result = await patch({ ...complete, [key]: 'injected' });
    expect(result.statusCode).toBe(400);
    expect(
      await db.client.userProfile.count({ where: { userId: student.id } }),
    ).toBe(0);
  });
  it.each([
    { heightCm: 0 },
    { heightCm: -1 },
    { weightKg: 0 },
    { weightKg: -1 },
    { heightCm: 1e100 },
    { weightKg: 1e100 },
    { heightCm: 180.001 },
    { weightKg: 80.0001 },
    { weightKg: '80' },
    { birthYear: 2010 },
    { birthYear: 1947 },
    { activityLevel: 'EXTREME' },
    { estimatorSex: 'unknown' },
    { timezone: null },
    { displayName: 'x'.repeat(81) },
    {},
  ])('rejects invalid profile %j', async (payload) =>
    expect((await patch(payload)).statusCode).toBe(400),
  );
  it.each(['Asia/Kolkata', 'Europe/London', 'America/New_York', 'UTC'])(
    'accepts IANA timezone %s',
    async (timezone) =>
      expect((await patch({ timezone })).statusCode).toBe(200),
  );
  it.each(['Mars/City', '+05:30', 'GMT+5', 'not-a-zone'])(
    'rejects invalid timezone %s safely',
    async (timezone) => {
      const response = await patch({ timezone });
      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe('INVALID_TIMEZONE');
    },
  );
  it('preserves canonical decimal measurements', async () => {
    await patch({ ...complete, heightCm: 180.01, weightKg: 70.123 });
    const p = (await get('profile')).json().profile;
    expect(p.heightCm).toBe(180.01);
    expect(p.weightKg).toBe(70.123);
  });
  it('updates only the authenticated owner and isolates all private histories', async () => {
    const other = await fixture();
    await ready();
    expect((await get('profile', other)).json()).toEqual({ profile: null });
    expect((await get('goals', other)).json().goals).toEqual([]);
    expect(
      (await get('calorie-target/history', other)).json().estimates,
    ).toEqual([]);
    expect((await get(`profile?userId=${student.id}`, other)).statusCode).toBe(
      400,
    );
  });
  it('serializes concurrent disjoint profile updates without lost fields', async () => {
    await ready();
    const results = await Promise.all([
      patch({ heightCm: 181 }),
      patch({ weightKg: 81 }),
    ]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
    expect((await get('profile')).json().profile).toMatchObject({
      heightCm: 181,
      weightKg: 81,
    });
    expect(await countTargets()).toBe(3);
  });
  it.each(['WEIGHT_LOSS', 'MUSCLE_GAIN', 'GENERAL_FITNESS'])(
    'creates %s with incomplete profile without fabricated target',
    async (kind) => {
      expect((await goal(kind)).statusCode).toBe(201);
      expect((await get('goals/current')).json().goal.kind).toBe(kind);
      expect(await countTargets()).toBe(0);
    },
  );
  it('rejects invalid goal and ownership payloads', async () => {
    expect((await goal('EXTREME')).statusCode).toBe(400);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/goals',
          headers: student.headers,
          payload: { kind: 'WEIGHT_LOSS', userId: student.id },
        })
      ).statusCode,
    ).toBe(400);
  });
  it('preserves goal history, closes intervals and keeps exactly one current goal', async () => {
    await ready();
    await goal('MUSCLE_GAIN');
    await goal('WEIGHT_LOSS');
    const history = (await get('goals')).json().goals;
    expect(history).toHaveLength(3);
    expect(
      history.filter((g: { endedAt: string | null }) => !g.endedAt),
    ).toHaveLength(1);
    expect(history[1].endedAt).toBe(history[0].effectiveAt);
    expect(await countTargets()).toBe(3);
  });
  it('reuses the same goal selection and target on retries', async () => {
    await ready();
    await goal();
    await goal();
    expect((await get('goals')).json().goals).toHaveLength(1);
    expect(await countTargets()).toBe(1);
  });
  it('serializes simultaneous goal changes', async () => {
    await ready();
    const results = await Promise.all([
      goal('MUSCLE_GAIN'),
      goal('WEIGHT_LOSS'),
    ]);
    expect(results.map((r) => r.statusCode)).toEqual([201, 201]);
    expect(
      await db.client.fitnessGoal.count({
        where: { userId: student.id, endedAt: null },
      }),
    ).toBe(1);
    expect(await countTargets()).toBe(3);
  });
  it('paginates goal and target history', async () => {
    await ready();
    await goal('MUSCLE_GAIN');
    const first = (await get('goals?limit=1')).json();
    expect(first.goals).toHaveLength(1);
    const second = (
      await get(`goals?limit=1&cursor=${first.nextCursor}`)
    ).json();
    expect(second.goals[0].kind).toBe('GENERAL_FITNESS');
    const targetPage = (await get('calorie-target/history?limit=1')).json();
    expect(
      (
        await get(
          `calorie-target/history?limit=1&cursor=${targetPage.nextCursor}`,
        )
      ).json().estimates,
    ).toHaveLength(1);
  });
  it.each([
    'limit=101',
    'limit=0',
    'limit=abc',
    'userId=anything',
    'cursor=invalid',
  ])('rejects unbounded or unsafe history query %s', async (query) =>
    expect((await get(`goals?${query}`)).statusCode).toBe(400),
  );
  it('returns stable missing field names with no defaults', async () => {
    const result = await get('calorie-target');
    expect(result.statusCode).toBe(409);
    const error = apiErrorSchema.parse(result.json()).error;
    expect(error.code).toBe('PROFILE_INCOMPLETE');
    expect(error.missingFields).toEqual([
      'birthYear',
      'heightCm',
      'weightKg',
      'estimatorSex',
      'activityLevel',
    ]);
  });
  it('returns only actually missing fields', async () => {
    await patch({ birthYear: 2000, heightCm: 180 });
    expect((await get('calorie-target')).json().error.missingFields).toEqual([
      'weightKg',
      'estimatorSex',
      'activityLevel',
    ]);
  });
  it('returns GOAL_NOT_SET for complete profile with no goal', async () => {
    await patch();
    expect((await get('calorie-target')).json().error.code).toBe(
      'GOAL_NOT_SET',
    );
  });
  it('returns numeric estimated DTO with correct reference value and stable local day', async () => {
    await ready();
    const result = await get('calorie-target');
    expect(result.statusCode).toBe(200);
    expect(calorieTargetResponseSchema.parse(result.json())).toMatchObject({
      estimated: true,
      unit: 'KCAL',
      estimatedTargetKcal: 2798,
      estimatedMaintenanceKcal: 2798,
      goalAdjustmentKcal: 0,
      localDate: '2026-09-10',
      timezone: 'Asia/Kolkata',
    });
    expect(result.body).not.toContain('inputFingerprint');
    expect(result.body).not.toContain(student.id);
  });
  it('does not persist duplicates on repeated GET or explicit recalculate', async () => {
    await ready();
    await Promise.all([
      get('calorie-target'),
      get('calorie-target'),
      recalc(),
      recalc(),
    ]);
    expect(await countTargets()).toBe(1);
  });
  it('recalculates after weight change and retains immutable historical inputs', async () => {
    await ready();
    const previous = await db.client.calorieTargetEstimate.findFirstOrThrow({
      where: { userId: student.id },
    });
    await patch({ weightKg: 81 });
    expect(await countTargets()).toBe(2);
    expect(
      (
        await db.client.calorieTargetEstimate.findUniqueOrThrow({
          where: { id: previous.id },
        })
      ).weightKg?.toNumber(),
    ).toBe(80);
    expect((await get('calorie-target')).json().estimatedTargetKcal).not.toBe(
      previous.targetKcal.toNumber(),
    );
  });
  it('does not recalculate for display name alone', async () => {
    await ready();
    await patch({ displayName: 'Another private name' });
    expect(await countTargets()).toBe(1);
  });
  it('reuses a prior exact input snapshot when inputs return to that state', async () => {
    await ready();
    await patch({ weightKg: 81 });
    await patch({ weightKg: 80 });
    expect(await countTargets()).toBe(2);
    expect((await get('calorie-target')).json().estimatedTargetKcal).toBe(2798);
  });
  it('clearing an input makes current target unavailable while preserving history', async () => {
    await ready();
    await patch({ weightKg: null });
    expect((await get('calorie-target')).json().error.code).toBe(
      'PROFILE_INCOMPLETE',
    );
    expect(await countTargets()).toBe(1);
  });
  it('requires a protected refresh after year-based age changes; GET stays read-only', async () => {
    await ready();
    now = new Date('2027-01-01T01:00:00Z');
    expect((await get('calorie-target')).json().error.code).toBe(
      'TARGET_RECALCULATION_REQUIRED',
    );
    expect(await countTargets()).toBe(1);
    expect((await recalc()).statusCode).toBe(200);
    expect(await countTargets()).toBe(2);
  });
  it('changes timezone only for new snapshots', async () => {
    await ready();
    const previous = (await get('calorie-target/history')).json().estimates[0];
    await patch({ timezone: 'America/New_York' });
    const history = (await get('calorie-target/history')).json().estimates;
    expect(history[1]).toEqual(previous);
    expect(history[0].localDate).toBe('2026-09-09');
  });
  it('rolls back profile changes when calculation is unsupported', async () => {
    await ready();
    expect((await patch({ heightCm: 1, weightKg: 1 })).statusCode).toBe(422);
    expect((await get('profile')).json().profile).toEqual(complete);
    expect(await countTargets()).toBe(1);
  });
  it('rolls back goal closure and creation if target persistence fails', async () => {
    await ready();
    await db.client.userProfile.update({
      where: { userId: student.id },
      data: { heightCm: 1, weightKg: 1 },
    });
    expect((await goal('WEIGHT_LOSS')).statusCode).toBe(422);
    expect((await get('goals')).json().goals).toHaveLength(1);
    expect((await get('goals/current')).json().goal.kind).toBe(
      'GENERAL_FITNESS',
    );
  });
  it('keeps a target request concurrent with a goal mutation internally coherent', async () => {
    await ready();
    const [read, write] = await Promise.all([
      get('calorie-target'),
      goal('WEIGHT_LOSS'),
    ]);
    expect(read.statusCode).toBe(200);
    expect(write.statusCode).toBe(201);
    const target = read.json();
    expect(target.estimatedTargetKcal).toBe(
      target.estimatedMaintenanceKcal + target.goalAdjustmentKcal,
    );
    expect((await get('calorie-target')).json().goal).toBe('WEIGHT_LOSS');
  });
  it.each(['origin', 'x-csrf-token', 'x-hostelfit-request'])(
    'requires mutation header %s',
    async (header) => {
      const headers: Record<string, string> = { ...student.headers };
      delete headers[header];
      const result = await app.inject({
        method: 'PATCH',
        url: '/api/v1/profile',
        payload: complete,
        headers,
      });
      expect(result.statusCode).toBe(403);
    },
  );
  it('rejects hostile Origin and forged CSRF', async () => {
    expect(
      (
        await patch(complete, {
          ...student.headers,
          origin: 'https://evil.invalid',
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await patch(complete, {
          ...student.headers,
          'x-csrf-token': '0'.repeat(64),
        })
      ).statusCode,
    ).toBe(403);
  });
  it('protects goal and recalculation mutations with CSRF', async () => {
    const headers = { ...student.headers, 'x-csrf-token': '0'.repeat(64) };
    expect((await goal('GENERAL_FITNESS', headers)).statusCode).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/calorie-target/recalculate',
          headers,
          payload: {},
        })
      ).statusCode,
    ).toBe(403);
  });
  it('allows a credentialed PATCH preflight only for the allowed browser', async () => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/profile',
      headers: {
        origin,
        'access-control-request-method': 'PATCH',
        'access-control-request-headers':
          'content-type,x-csrf-token,x-hostelfit-request',
      },
    });
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-methods']).toContain('PATCH');
  });
  it('revalidates a revoked session inside the application transaction', async () => {
    await db.client.authSession.update({
      where: { id: student.context.sessionId },
      data: { revokedAt: now },
    });
    await expect(
      new ProfileGoalService(db.client, () => now).updateProfile(
        student.context,
        complete,
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(
      await db.client.userProfile.count({ where: { userId: student.id } }),
    ).toBe(0);
  });
  it('denies disabled accounts and forged ADMIN service contexts', async () => {
    await db.client.user.update({
      where: { id: student.id },
      data: { status: 'DISABLED' },
    });
    expect((await get('profile')).statusCode).toBe(401);
    await expect(
      new ProfileGoalService(db.client, () => now).getProfile({
        ...student.context,
        role: 'ADMIN',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
  it('logs neither private measurements nor full payloads or session credentials', async () => {
    await patch({ ...complete, heightCm: 187.43, weightKg: 73.217 });
    await goal();
    const output = logs.join('');
    for (const value of [
      '187.43',
      '73.217',
      complete.displayName,
      student.headers.cookie,
      'passwordHash',
      'birthYear',
    ])
      expect(output).not.toContain(value);
    expect(output).toContain('request_completed');
  });
  it('rejects negative and NaN profile weight at PostgreSQL boundary', async () => {
    await patch();
    for (const value of ['-1', 'NaN'])
      await expect(
        db.client
          .$executeRaw`UPDATE "UserProfile" SET "weightKg" = ${value}::numeric WHERE "userId" = ${student.id}::uuid`,
      ).rejects.toBeDefined();
  });
  it('enforces unique server fingerprint and immutable target snapshots in PostgreSQL', async () => {
    await ready();
    const existing = await db.client.calorieTargetEstimate.findFirstOrThrow({
      where: { userId: student.id },
    });
    await expect(
      db.client.calorieTargetEstimate.create({
        data: { ...existing, id: randomUUID() },
      }),
    ).rejects.toBeDefined();
    await expect(
      db.client.calorieTargetEstimate.update({
        where: { id: existing.id },
        data: { targetKcal: 9999 },
      }),
    ).rejects.toBeDefined();
  });
  it('rejects incomplete or inconsistent v1 snapshots at the SQL boundary', async () => {
    await ready();
    const existing = await db.client.calorieTargetEstimate.findFirstOrThrow({
      where: { userId: student.id },
    });
    await expect(
      db.client.calorieTargetEstimate.create({
        data: {
          ...existing,
          id: randomUUID(),
          inputFingerprint: randomBytes(32).toString('hex'),
          maintenanceKcal: null,
        },
      }),
    ).rejects.toBeDefined();
    await expect(
      db.client.calorieTargetEstimate.create({
        data: {
          ...existing,
          id: randomUUID(),
          inputFingerprint: randomBytes(32).toString('hex'),
          targetKcal: 999,
        },
      }),
    ).rejects.toBeDefined();
  });
});

it('resolves T1, T2, reused T1 and deactivation by effective day', async () => {
  await ready();
  const read = async (date: string) =>
    (await get('daily-summary?date=' + date)).json().target;
  const first = await read('2026-09-10');
  expect(first.estimatedTargetKcal).toBe('2798.00');
  now = new Date('2026-09-11T12:00Z');
  await patch({ weightKg: 81 });
  const second = await read('2026-09-11');
  expect(second.estimatedTargetKcal).not.toBe(first.estimatedTargetKcal);
  now = new Date('2026-09-12T12:00Z');
  await patch({ weightKg: 80 });
  expect(await read('2026-09-09')).toEqual({ available: false });
  expect(await read('2026-09-10')).toEqual(first);
  expect(await read('2026-09-11')).toEqual(second);
  const week = (await get('progress/weekly?date=2026-09-10')).json();
  expect(week.days[3].target).toEqual(first);
  expect(week.days[4].target).toEqual(second);
  expect(await read('2026-09-12')).toMatchObject({
    ...first,
    activatedAt: now.toISOString(),
  });
  await patch({ weightKg: null });
  expect(await read('2026-09-12')).toEqual({ available: false });
});
it.each(['', 'date=2026-02-30', 'date=bad', 'date=2026-01-01&userId=bad'])(
  'rejects summary query %s',
  async (q) => expect((await get('daily-summary?' + q)).statusCode).toBe(400),
);
it.each(['from=2026-09-02&to=2026-09-01', 'from=2026-09-01&to=2026-10-02'])(
  'rejects range %s',
  async (q) => expect((await get('daily-summaries?' + q)).statusCode).toBe(400),
);
it('requires a live student for private summaries', async () => {
  const path = 'daily-summary?date=2026-09-10';
  expect((await get(path, await fixture('ADMIN'))).statusCode).toBe(403);
  expect((await get(path)).headers['cache-control']).toContain('no-store');
  await db.client.authSession.update({
    where: { id: student.context.sessionId },
    data: { revokedAt: now },
  });
  expect((await get(path)).statusCode).toBe(401);
});
it('compares 2400 with 2000 and reports 500 separately, preserving missing, partial and deleted logs', async () => {
  const userId = student.id,
    localDate = new Date('2026-09-09'),
    common = { userId, localDate, timezone: 'UTC', occurredAt: now };
  const g = await db.client.fitnessGoal.create({
    data: { userId, kind: 'GENERAL_FITNESS', effectiveAt: now },
  });
  const t = await db.client.calorieTargetEstimate.create({
    data: {
      userId,
      goalId: g.id,
      targetKcal: 2400,
      calculatedAt: now,
      localDate,
      timezone: 'UTC',
      estimatorName: 'fixture',
      estimatorVersion: '1',
      assumptionsVersion: '1',
    },
  });
  const day = async () => (await get('daily-summary?date=2026-09-09')).json();
  expect((await day()).target.available).toBe(false);
  await db.client.targetActivation.create({
    data: {
      userId,
      targetId: t.id,
      localDate,
      timezone: 'UTC',
      activatedAt: now,
    },
  });
  expect((await day()).targetComparison.status).toBe('NO_INTAKE_LOGS');
  const meal = await db.client.mealRecord.create({
    data: { ...common, mealPeriod: 'LUNCH' },
  });
  const item = (calories: number | null) =>
    db.client.mealRecordItem.create({
      data: {
        userId,
        mealRecordId: meal.id,
        itemNameSnapshot: 'Fixture',
        portionDescriptionSnapshot: 'One serving',
        portionUnitSnapshot: 'SERVING',
        portionQuantitySnapshot: 1,
        quantity: 1,
        estimatedSnapshot: true,
        sourceSnapshot: 'Fixture',
        caloriesPerPortionSnapshot: calories,
        caloriesKcalSnapshot: calories,
      },
    });
  const unknown = await item(null);
  expect((await day()).targetComparison.status).toBe('INTAKE_UNAVAILABLE');
  expect(
    (await get('progress/monthly?date=2026-09-09')).json().intake,
  ).toMatchObject({ knownLoggedKcal: null, status: 'UNAVAILABLE' });
  await item(0);
  expect((await day()).intake.knownCaloriesKcal).toBe('0.00');
  await item(2000);
  expect((await day()).targetComparison).toEqual({
    status: 'PARTIAL',
    remainingToTargetKcal: '400.00',
  });
  expect(
    (await get('progress/weekly?date=2026-09-09')).json().intake,
  ).toMatchObject({
    knownLoggedKcal: '2000.00',
    status: 'PARTIAL',
    missingNutritionItemCount: 1,
  });
  await db.client.mealRecordItem.delete({ where: { id: unknown.id } });
  const activity = await db.client.activityDefinition.findFirstOrThrow();
  const w = await db.client.workoutRecord.create({
    data: {
      ...common,
      activityDefinitionId: activity.id,
      activityNameSnapshot: 'Fixture',
      durationMinutes: 60,
      expenditureKcalSnapshot: 500,
      estimatorName: 'fixture',
      estimatorVersion: '1',
      assumptionsVersion: '1',
    },
  });
  const result = await day();
  expect(result.targetComparison).toEqual({
    status: 'COMPLETE',
    remainingToTargetKcal: '400.00',
  });
  expect(result.workout.estimatedExpenditureKcal).toBe('500.00');
  const progress = (await get('progress/monthly?date=2026-09-09')).json();
  expect(progress.days[8].targetComparison).toEqual(result.targetComparison);
  expect(progress.workout).toMatchObject({
    estimatedExpenditureKcal: '500.00',
    workoutCount: 1,
    status: 'COMPLETE',
  });
  expect(progress.goals).toMatchObject([
    { kind: 'GENERAL_FITNESS', effectiveAt: now.toISOString() },
  ]);
  expect(
    (await get('daily-summaries?from=2026-09-08&to=2026-09-09')).json().days[1],
  ).toEqual(result);
  expect(
    (await get('daily-summary?date=2026-09-09', await fixture())).json(),
  ).toMatchObject({
    intake: { hasLogs: false },
    workout: { hasLogs: false },
    target: { available: false },
  });
  await db.client.workoutRecord.create({
    data: {
      ...common,
      activityDefinitionId: activity.id,
      activityNameSnapshot: 'Legacy fixture',
      durationMinutes: 15,
    },
  });
  expect(
    (await get('progress/weekly?date=2026-09-09')).json().workout,
  ).toMatchObject({
    status: 'PARTIAL',
    missingEstimateCount: 1,
    estimatedExpenditureKcal: '500.00',
    workoutCount: 2,
  });
  await db.client.mealRecord.delete({ where: { id: meal.id } });
  await db.client.workoutRecord.delete({ where: { id: w.id } });
  expect(await day()).toMatchObject({
    intake: { knownCaloriesKcal: null },
    workout: { estimatedExpenditureKcal: null },
  });
});

it('sanitizes summary persistence failures and omits private values from operational logs', async () => {
  await ready();
  const success = await get('daily-summary?date=2026-09-10');
  expect(success.statusCode).toBe(200);
  vi.spyOn(db.client, '$transaction').mockRejectedValueOnce(
    new Error('private-summary-database-marker'),
  );
  const failure = await get('daily-summary?date=2026-09-10');
  expect(failure.statusCode).toBe(500);
  expect(failure.body + logs.join('')).not.toContain(
    'private-summary-database-marker',
  );
  expect(logs.join('')).not.toContain('2798.00');
});
