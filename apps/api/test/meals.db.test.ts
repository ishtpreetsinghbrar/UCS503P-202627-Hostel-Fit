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
import { mealResponseSchema } from '@hostelfit/contracts';
import { verifyTestDatabase } from '../../../packages/db/scripts/local-guard.js';
import { buildApp } from '../src/app.js';
import { parseServerEnv } from '../src/config/env.js';
import { digestCredential } from '../src/modules/auth/service.js';
import { csrfToken } from '../src/modules/auth/guards.js';
import { hashPassword } from '../src/modules/auth/passwords.js';
import { MealService } from '../src/modules/meals/service.js';
import { MenuService } from '../src/modules/menu/service.js';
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

const date = '2026-09-10';
const occurredAt = '2026-09-09T19:00:00.000Z';
async function setup(
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' = 'PUBLISHED',
  day = date,
) {
  const hostel = await db.client.hostel.create({
    data: { code: randomUUID(), name: 'Synthetic hostel' },
  });
  const mess = await db.client.mess.create({
    data: {
      hostelId: hostel.id,
      code: randomUUID(),
      name: 'Synthetic mess',
      timezone: 'Asia/Kolkata',
    },
  });
  await db.client.userProfile.upsert({
    where: { userId: student.id },
    create: { userId: student.id, currentMessId: mess.id },
    update: { currentMessId: mess.id },
  });
  const food = await db.client.foodItem.create({
    data: { code: randomUUID(), name: 'Synthetic catalogue' },
  });
  const revisions = await Promise.all(
    ['125.00', null, '0.00', '280.10'].map((caloriesKcal, index) =>
      db.client.foodNutritionRevision.create({
        data: {
          foodItemId: food.id,
          revision: index + 1,
          name: 'Synthetic name ' + index,
          caloriesKcal,
          portionDescription: 'One synthetic portion',
          portionQuantity: '100.000',
          portionUnit: 'GRAM',
          estimated: true,
          source: 'Development synthetic fixture',
          notes: 'PRIVATE_NUTRITION_NOTE',
        },
      }),
    ),
  );
  let menu = await db.client.menuVersion.create({
    data: {
      messId: mess.id,
      version: 1,
      title: 'Synthetic menu',
      startsOn: new Date(day),
      endsOn: new Date(day),
    },
  });
  const menuDay = await db.client.menuDay.create({
    data: { menuId: menu.id, date: new Date(day) },
  });
  const periods = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const;
  const items = [];
  for (const mealPeriod of periods)
    for (const [position, nutrition] of revisions.entries())
      items.push(
        await db.client.menuItem.create({
          data: {
            menuDayId: menuDay.id,
            mealPeriod,
            position,
            nutritionRevisionId: nutrition.id,
          },
        }),
      );
  if (status !== 'DRAFT')
    menu = await db.client.menuVersion.update({
      where: { id: menu.id },
      data: { status: 'PUBLISHED', publishedAt: now },
    });
  if (status === 'ARCHIVED')
    menu = await db.client.menuVersion.update({
      where: { id: menu.id },
      data: { status: 'ARCHIVED', archivedAt: now },
    });
  return { hostel, mess, food, revisions, menu, menuDay, items };
}
type Setup = Awaited<ReturnType<typeof setup>>;
function input(s: Setup, indexes = [0]) {
  return {
    date,
    occurredAt,
    mealPeriod: 'BREAKFAST' as const,
    menuItemIds: indexes.map((index) => s.items[index]!.id),
  };
}
function log(
  body: Record<string, unknown>,
  key: string = randomUUID(),
  actor = student,
  headers: Record<string, string> = {},
) {
  return request('POST', 'meals', body, actor, {
    'idempotency-key': key,
    ...headers,
  });
}
async function logged(s: Setup, indexes = [0]) {
  const response = await log(input(s, indexes));
  expect(response.statusCode, response.body).toBe(201);
  return mealResponseSchema.parse(response.json());
}
async function daily(actor = student, selectedDate = date) {
  const response = await request(
    'GET',
    'meals/daily-intake?date=' + selectedDate,
    undefined,
    actor,
  );
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}
it.each(['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const)(
  'logs trusted %s',
  async (mealPeriod) => {
    const s = await setup();
    const response = await log({
      ...input(s),
      mealPeriod,
      menuItemIds: [s.items.find((item) => item.mealPeriod === mealPeriod)!.id],
    });
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toMatchObject({
      mealPeriod,
      knownCalories: '125.00',
      calculationStatus: 'COMPLETE',
    });
  },
);
it.each([
  'userId',
  'ownerId',
  'calories',
  'knownCalories',
  'calorieTotal',
  'nutritionRevisionId',
  'nutritionSource',
  'calculationStatus',
  'createdAt',
  'updatedAt',
  'role',
  'accountStatus',
  'admin',
  'isAdmin',
  'items',
  'quantity',
])('rejects mass assignment %s', async (field) => {
  const s = await setup();
  expect((await log({ ...input(s), [field]: 'injected' })).statusCode).toBe(
    400,
  );
  expect(
    await db.client.mealRecord.count({ where: { userId: student.id } }),
  ).toBe(0);
});
it('requires authentication', async () => {
  const s = await setup();
  expect(
    (await log(input(s), randomUUID(), student, { cookie: '' })).statusCode,
  ).toBe(401);
});
it.each(['POST', 'GET', 'DELETE'] as const)(
  'denies ADMIN on %s',
  async (method) => {
    const s = await setup(),
      meal = await logged(s);
    const r = await request(
      method,
      method === 'POST' ? 'meals' : 'meals/' + meal.id,
      method === 'GET' ? undefined : method === 'POST' ? input(s) : {},
      admin,
      { 'idempotency-key': randomUUID() },
    );
    expect(r.statusCode).toBe(403);
  },
);
it('requires selected mess', async () => {
  const s = await setup();
  await db.client.userProfile.update({
    where: { userId: student.id },
    data: { currentMessId: null },
  });
  expect((await log(input(s))).json().error.code).toBe('MESS_NOT_SELECTED');
});
it.each(['DRAFT', 'ARCHIVED'] as const)('rejects %s menu', async (status) =>
  expect((await log(input(await setup(status)))).json().error.code).toBe(
    'MENU_ITEM_MISMATCH',
  ),
);
it.each(['hostel', 'mess'] as const)('rejects inactive %s', async (kind) => {
  const s = await setup();
  if (kind === 'hostel')
    await db.client.hostel.update({
      where: { id: s.hostel.id },
      data: { active: false },
    });
  else
    await db.client.mess.update({
      where: { id: s.mess.id },
      data: { active: false },
    });
  expect((await log(input(s))).json().error.code).toBe('INACTIVE_CATALOGUE');
});
it.each(['foreign', 'mixed', 'missing', 'period'] as const)(
  'rejects %s selection',
  async (mode) => {
    const s = await setup(),
      other = await setup();
    const body = input(other);
    if (mode === 'foreign') body.menuItemIds = [s.items[0]!.id];
    if (mode === 'mixed') body.menuItemIds.push(s.items[0]!.id);
    if (mode === 'missing') body.menuItemIds = [randomUUID()];
    if (mode === 'period') body.menuItemIds = [other.items[4]!.id];
    expect((await log(body)).json().error.code).toBe('MENU_ITEM_MISMATCH');
  },
);
it.each([
  [[0], '125.00', 'COMPLETE', 0],
  [[0, 1], '125.00', 'PARTIAL', 1],
  [[1], null, 'UNAVAILABLE', 1],
  [[2], '0.00', 'COMPLETE', 0],
  [[1, 2], '0.00', 'PARTIAL', 1],
  [[0, 3], '405.10', 'COMPLETE', 0],
] as const)(
  'calculates selection %j from snapshots',
  async (indexes, total, status, missing) => {
    const meal = await logged(await setup(), [...indexes]);
    expect(meal).toMatchObject({
      knownCalories: total,
      calculationStatus: status,
      missingNutritionItemCount: missing,
    });
    expect(await daily()).toMatchObject({
      knownCalories: total,
      calculationStatus: status,
      missingNutritionItemCount: missing,
      hasLogs: true,
    });
  },
);
it('saves name, portion, source, quantity, reference and calorie snapshots', async () => {
  const s = await setup(),
    meal = await logged(s);
  const item = await db.client.mealRecordItem.findFirstOrThrow({
    where: { mealRecordId: meal.id },
  });
  expect(item).toMatchObject({
    itemNameSnapshot: s.revisions[0]!.name,
    portionDescriptionSnapshot: 'One synthetic portion',
    sourceSnapshot: 'Development synthetic fixture',
    nutritionRevisionId: s.revisions[0]!.id,
    menuItemId: s.items[0]!.id,
    estimatedSnapshot: true,
  });
  expect(item.quantity.toFixed(3)).toBe('1.000');
  expect(item.portionQuantitySnapshot.toFixed(3)).toBe('100.000');
  expect(item.caloriesKcalSnapshot?.toFixed(2)).toBe('125.00');
  expect(JSON.stringify(meal)).not.toContain('PRIVATE_NUTRITION_NOTE');
  expect(meal).not.toHaveProperty('userId');
});
it('Revision A 125 remains 125 in history and daily intake after Revision B 250, rename and archive', async () => {
  const s = await setup(),
    meal = await logged(s);
  const menus = new MenuService(db.client, () => now);
  await menus.createNutrition(
    admin.context,
    s.food.id,
    {
      name: 'Revision B',
      caloriesKcal: 250,
      portionDescription: 'One portion',
      portionQuantity: 100,
      portionUnit: 'GRAM',
      estimated: true,
      source: 'Development synthetic fixture',
      sourceUpdatedAt: null,
      notes: null,
    },
    '"' + s.food.updatedAt.toISOString() + '"',
    randomUUID(),
  );
  await db.client.foodItem.update({
    where: { id: s.food.id },
    data: { name: 'Renamed catalogue' },
  });
  await menus.transition(
    admin.context,
    s.menu.id,
    'ARCHIVED',
    '"' + s.menu.updatedAt.toISOString() + '"',
    randomUUID(),
    randomUUID(),
  );
  const history = await request('GET', 'meals/' + meal.id, undefined, student);
  expect(history.json()).toEqual(meal);
  expect((await daily()).knownCalories).toBe('125.00');
  expect(
    (
      await request('GET', 'daily-summary?date=' + date, undefined, student)
    ).json().intake.knownCaloriesKcal,
  ).toBe('125.00');
  expect((await log(input(s))).statusCode).toBe(409);
});
it('same-key replay returns original including after menu archive', async () => {
  const s = await setup(),
    key: string = randomUUID(),
    first = await log(input(s), key);
  await db.client.menuVersion.update({
    where: { id: s.menu.id },
    data: { status: 'ARCHIVED', archivedAt: now },
  });
  const second = await log(input(s), key);
  expect(second.json()).toEqual(first.json());
  expect(
    await db.client.mealRecord.count({ where: { userId: student.id } }),
  ).toBe(1);
});
it('concurrent identical requests create exactly one meal', async () => {
  const s = await setup(),
    key = randomUUID();
  const results = await Promise.all([log(input(s), key), log(input(s), key)]);
  expect(results.map((r) => r.statusCode)).toEqual([201, 201]);
  expect(results[0]!.json()).toEqual(results[1]!.json());
  expect(
    await db.client.mealRecord.count({ where: { userId: student.id } }),
  ).toBe(1);
});
it('canonical item ordering replays one result', async () => {
  const s = await setup(),
    key = randomUUID();
  const a = await log(input(s, [0, 1]), key),
    b = await log(input(s, [1, 0]), key);
  expect(a.json()).toEqual(b.json());
});
it('different payload conflicts', async () => {
  const s = await setup(),
    key = randomUUID();
  await log(input(s), key);
  expect((await log(input(s, [1]), key)).json().error.code).toBe(
    'IDEMPOTENCY_CONFLICT',
  );
});
it('expired receipt cannot create again', async () => {
  const s = await setup(),
    key = randomUUID();
  await log(input(s), key);
  now = new Date(now.getTime() + 86400000);
  expect((await log(input(s), key)).json().error.code).toBe(
    'IDEMPOTENCY_EXPIRED',
  );
});
it('another actor cannot replay receipt but may use same key independently', async () => {
  const s = await setup(),
    other = await fixture('STUDENT'),
    key = randomUUID();
  await db.client.userProfile.create({
    data: { userId: other.id, currentMessId: s.mess.id },
  });
  const a = await log(input(s), key),
    b = await log(input(s), key, other);
  expect(b.statusCode).toBe(201);
  expect(b.json().id).not.toBe(a.json().id);
});
it('new keys allow legitimate repeated consumption', async () => {
  const s = await setup();
  await logged(s);
  await logged(s);
  expect(await daily()).toMatchObject({
    mealCount: 2,
    knownCalories: '250.00',
  });
});
it('receipt failure rolls back meal and all items', async () => {
  const s = await setup();
  const faulty = db.client.$extends({
    query: {
      idempotencyRecord: {
        async create() {
          throw new Error('PRIVATE_SQL_FAILURE');
        },
      },
    },
  });
  await expect(
    new MealService(faulty as unknown as typeof db.client, () => now).create(
      student.context,
      input(s),
      randomUUID(),
    ),
  ).rejects.toThrow();
  expect(
    await db.client.mealRecord.count({ where: { userId: student.id } }),
  ).toBe(0);
  expect(
    await db.client.mealRecordItem.count({ where: { userId: student.id } }),
  ).toBe(0);
  expect(
    await db.client.idempotencyRecord.count({ where: { actorId: student.id } }),
  ).toBe(0);
});
it('own detail works, foreign and absent detail both safely 404', async () => {
  const meal = await logged(await setup()),
    other = await fixture('STUDENT');
  expect(
    (await request('GET', 'meals/' + meal.id, undefined, student)).statusCode,
  ).toBe(200);
  for (const id of [meal.id, randomUUID()])
    expect(
      (await request('GET', 'meals/' + id, undefined, other)).json().error.code,
    ).toBe('MEAL_NOT_FOUND');
});
it.each(['disabled', 'revoked', 'expired'] as const)(
  'rejects %s sessions',
  async (mode) => {
    const s = await setup();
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
    expect((await log(input(s))).statusCode).toBe(401);
  },
);
it('chronological cursor pages preserve ties and survive cursor deletion', async () => {
  const s = await setup();
  await logged(s);
  await logged(s);
  await logged(s);
  const path = 'meals?from=' + date + '&to=' + date + '&limit=1';
  const first = (await request('GET', path, undefined, student)).json();
  await request('DELETE', 'meals/' + first.items[0].id, {}, student);
  const second = (
    await request(
      'GET',
      path + '&cursor=' + encodeURIComponent(first.nextCursor),
      undefined,
      student,
    )
  ).json();
  expect(second.items).toHaveLength(1);
  expect(second.items[0].id < first.items[0].id).toBe(true);
  const third = (
    await request(
      'GET',
      path + '&cursor=' + encodeURIComponent(second.nextCursor),
      undefined,
      student,
    )
  ).json();
  expect(third.items).toHaveLength(1);
  expect(third.nextCursor).toBeNull();
});
it('history filters dates and meal periods and excludes other owners', async () => {
  const s = await setup();
  await logged(s);
  const response = await request(
    'GET',
    'meals?from=' + date + '&to=' + date + '&mealPeriod=LUNCH',
    undefined,
    student,
  );
  expect(response.json().items).toEqual([]);
  expect(
    (
      await request(
        'GET',
        'meals?from=2026-09-09&to=2026-09-09',
        undefined,
        student,
      )
    ).json().items,
  ).toEqual([]);
  const other = await fixture('STUDENT');
  expect(
    (
      await request(
        'GET',
        'meals?from=' + date + '&to=' + date,
        undefined,
        other,
      )
    ).json().items,
  ).toEqual([]);
});
it.each([
  'limit=0',
  'limit=101',
  'limit=1.5',
  'limit=no',
  'cursor=invalid',
  'userId=other',
  'mealPeriod=BRUNCH',
])('rejects history query %s', async (extra) =>
  expect(
    (
      await request(
        'GET',
        'meals?from=' + date + '&to=' + date + '&' + extra,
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
])('requires bounded history range %s', async (query) =>
  expect(
    (await request('GET', 'meals' + query, undefined, student)).statusCode,
  ).toBe(400),
);
it('deletion is safe, repeatable, owner-scoped and leaves menus unchanged', async () => {
  const s = await setup(),
    meal = await logged(s),
    other = await fixture('STUDENT');
  expect(
    (await request('DELETE', 'meals/' + meal.id, {}, other)).statusCode,
  ).toBe(204);
  expect((await daily()).mealCount).toBe(1);
  for (let count = 0; count < 2; count++)
    expect(
      (await request('DELETE', 'meals/' + meal.id, {}, student)).statusCode,
    ).toBe(204);
  expect(await daily()).toMatchObject({
    mealCount: 0,
    hasLogs: false,
    knownCalories: null,
  });
  expect(
    await db.client.mealRecordItem.count({ where: { mealRecordId: meal.id } }),
  ).toBe(0);
  expect(
    await db.client.menuItem.count({ where: { menuDayId: s.menuDay.id } }),
  ).toBe(16);
  expect(
    await db.client.foodNutritionRevision.count({
      where: { foodItemId: s.food.id },
    }),
  ).toBe(4);
});
it('deleted create receipt cannot resurrect a meal', async () => {
  const s = await setup(),
    key: string = randomUUID(),
    response = await log(input(s), key);
  await request('DELETE', 'meals/' + response.json().id, {}, student);
  expect((await log(input(s), key)).json().error.code).toBe(
    'IDEMPOTENCY_RESULT_DELETED',
  );
});
it('daily multiple periods aggregate only stored snapshots', async () => {
  const s = await setup();
  for (const index of [0, 4, 8]) {
    const body = {
      ...input(s, [index]),
      mealPeriod: s.items[index]!.mealPeriod,
    };
    expect((await log(body)).statusCode).toBe(201);
  }
  expect(await daily()).toMatchObject({
    knownCalories: '375.00',
    mealCount: 3,
    loggedItemCount: 3,
    calculationStatus: 'COMPLETE',
  });
  await log({ ...input(s, [13]), mealPeriod: 'SNACK' });
  expect(await daily()).toMatchObject({
    knownCalories: '375.00',
    calculationStatus: 'PARTIAL',
    missingNutritionItemCount: 1,
  });
});
it('no logs differs from real zero and unknown; other owner intake excluded', async () => {
  expect(await daily()).toMatchObject({
    knownCalories: null,
    hasLogs: false,
    mealCount: 0,
  });
  await logged(await setup(), [2]);
  expect(await daily()).toMatchObject({
    knownCalories: '0.00',
    hasLogs: true,
    calculationStatus: 'COMPLETE',
  });
  expect(await daily(await fixture('STUDENT'))).toMatchObject({
    knownCalories: null,
    hasLogs: false,
  });
});
it('mess timezone fixes local day despite profile changes', async () => {
  const meal = await logged(await setup());
  expect(meal.localDate).toBe(date);
  expect(meal.timezone).toBe('Asia/Kolkata');
  await db.client.userProfile.update({
    where: { userId: student.id },
    data: { timezone: 'America/Los_Angeles' },
  });
  expect((await daily()).knownCalories).toBe('125.00');
  expect(
    (
      await request('GET', 'daily-summary?date=' + date, undefined, student)
    ).json().intake.knownCaloriesKcal,
  ).toBe('125.00');
  expect((await daily(student, '2026-09-09')).hasLogs).toBe(false);
});
it.each([
  { date: '2026-09-09' },
  { date: '2026-02-30' },
  { occurredAt: '2026-09-09T20:01:00.000Z' },
  { occurredAt: '2026-09-09T18:00:00.000Z' },
  { occurredAt: 'invalid' },
  { mealPeriod: 'BRUNCH' },
  { menuItemIds: [] },
])('rejects invalid date/selection %j', async (changes) =>
  expect((await log({ ...input(await setup()), ...changes })).statusCode).toBe(
    400,
  ),
);
it.each([
  ['2026-09-03', 201],
  ['2026-09-02', 400],
] as const)('backdate %s is bounded', async (day, status) => {
  const s = await setup('PUBLISHED', day);
  expect(
    (await log({ ...input(s), date: day, occurredAt: day + 'T06:00:00.000Z' }))
      .statusCode,
  ).toBe(status);
});
it('rejects duplicate and excessive item lists', async () => {
  const s = await setup();
  for (const ids of [
    [s.items[0]!.id, s.items[0]!.id],
    Array.from({ length: 101 }, () => randomUUID()),
  ])
    expect((await log({ ...input(s), menuItemIds: ids })).statusCode).toBe(400);
});
it.each(['', 'short', 'x'.repeat(129), 'invalid!key-value'])(
  'bounds idempotency key %s',
  async (key) =>
    expect((await log(input(await setup()), key)).statusCode).toBe(400),
);
it.each(['POST', 'DELETE'] as const)(
  'protects %s mutations against CSRF and origins',
  async (method) => {
    const s = await setup(),
      meal = await logged(s);
    for (const headers of [
      { 'x-csrf-token': '' },
      { 'x-csrf-token': 'a'.repeat(64) },
      { origin: 'https://evil.invalid' },
      { origin: '' },
      { 'x-hostelfit-request': '' },
    ]) {
      const response = await request(
        method,
        method === 'POST' ? 'meals' : 'meals/' + meal.id,
        method === 'POST' ? input(s) : {},
        student,
        { 'idempotency-key': randomUUID(), ...headers },
      );
      expect(response.statusCode).toBe(403);
    }
  },
);
it('CORS permits protected DELETE only for exact origin', async () => {
  for (const [selectedOrigin, status] of [
    [origin, 204],
    ['https://evil.invalid', 403],
  ] as const) {
    const r = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/meals/' + randomUUID(),
      headers: {
        origin: selectedOrigin,
        'access-control-request-method': 'DELETE',
        'access-control-request-headers':
          'content-type,x-csrf-token,x-hostelfit-request',
      },
    });
    expect(r.statusCode).toBe(status);
    if (status === 204)
      expect(r.headers['access-control-allow-methods']).toContain('DELETE');
  }
});
it('malformed and oversized JSON are safe', async () => {
  for (const [payload, status] of [
    ['{', 400],
    [JSON.stringify({ injected: 'x'.repeat(17000) }), 413],
  ] as const) {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/meals',
      headers: { ...student.headers, 'idempotency-key': randomUUID() },
      payload,
    });
    expect(r.statusCode).toBe(status);
    expect(r.body).not.toMatch(/Prisma|SELECT|INSERT/);
  }
});
it('logs exclude credentials, CSRF and consumption payloads', async () => {
  const s = await setup();
  await logged(s);
  const text = logs.join('');
  for (const secret of [
    student.headers.cookie.split('=')[1]!,
    student.headers['x-csrf-token'],
    s.items[0]!.id,
    'Synthetic name 0',
    'PRIVATE_NUTRITION_NOTE',
  ])
    expect(text).not.toContain(secret);
});
it('no arbitrary PATCH mutates snapshots', async () => {
  const meal = await logged(await setup());
  expect(
    (await request('PATCH', 'meals/' + meal.id, {}, student)).statusCode,
  ).toBe(404);
});
async function pausedCreate(s: Setup) {
  let entered!: () => void, release!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const delayed = db.client.$extends({
    query: {
      mealRecord: {
        async create({ args, query }) {
          entered();
          await gate;
          return query(args);
        },
      },
    },
  });
  const result = new MealService(
    delayed as unknown as typeof db.client,
    () => now,
  ).create(student.context, input(s), randomUUID());
  await Promise.race([
    started,
    result.then(() => {
      throw new Error('Create did not pause');
    }),
  ]);
  return { result, release };
}
it('archive racing creation preserves a coherent logged snapshot', async () => {
  const s = await setup(),
    paused = await pausedCreate(s);
  const archive = new MenuService(db.client, () => now).transition(
    admin.context,
    s.menu.id,
    'ARCHIVED',
    '"' + s.menu.updatedAt.toISOString() + '"',
    randomUUID(),
    randomUUID(),
  );
  paused.release();
  const [meal] = await Promise.all([paused.result, archive]);
  expect(meal.knownCalories).toBe('125.00');
  expect((await daily()).knownCalories).toBe('125.00');
  expect(
    (
      await request('GET', 'daily-summary?date=' + date, undefined, student)
    ).json().intake.knownCaloriesKcal,
  ).toBe('125.00');
  expect((await log(input(s))).statusCode).toBe(409);
});
it('selected mess race serializes with trusted selection lookup', async () => {
  const other = await setup(),
    s = await setup(),
    paused = await pausedCreate(s);
  const change = new MenuService(db.client, () => now).selectMess(
    student.context,
    other.mess.id,
  );
  paused.release();
  await Promise.all([paused.result, change]);
  expect((await daily()).knownCalories).toBe('125.00');
  expect(
    (
      await request('GET', 'daily-summary?date=' + date, undefined, student)
    ).json().intake.knownCaloriesKcal,
  ).toBe('125.00');
  expect((await log(input(s))).statusCode).toBe(409);
});
it('concurrent revision B cannot change revision A snapshot', async () => {
  const s = await setup(),
    paused = await pausedCreate(s);
  try {
    await new MenuService(db.client, () => now).createNutrition(
      admin.context,
      s.food.id,
      {
        name: 'Concurrent B',
        caloriesKcal: 250,
        portionDescription: 'One portion',
        portionQuantity: 1,
        portionUnit: 'SERVING',
        estimated: true,
        source: 'Development synthetic fixture',
        sourceUpdatedAt: null,
        notes: null,
      },
      '"' + s.food.updatedAt.toISOString() + '"',
      randomUUID(),
    );
  } finally {
    paused.release();
  }
  expect((await paused.result).knownCalories).toBe('125.00');
});
it('revocation uses same user lock: in-flight commit completes then future mutation fails', async () => {
  const s = await setup(),
    paused = await pausedCreate(s);
  const revoke = db.client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${student.id}::uuid FOR UPDATE`;
    await tx.authSession.update({
      where: { id: student.context.sessionId },
      data: { revokedAt: now },
    });
  });
  paused.release();
  await Promise.all([paused.result, revoke]);
  expect((await log(input(s))).statusCode).toBe(401);
  await expect(
    new MealService(db.client, () => now).create(
      student.context,
      input(s),
      randomUUID(),
    ),
  ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
});
it('unexpected database failures are sanitized', async () => {
  const s = await setup();
  const faulty = db.client.$extends({
    query: {
      mealRecord: {
        async create() {
          throw new Error('PRIVATE_SQL_FAILURE passwordHash SECRET');
        },
      },
    },
  });
  const failedApp = await buildApp(env, {
    database: faulty as unknown as typeof db.client,
    now: () => now,
    logger: false,
  });
  try {
    const response = await failedApp.inject({
      method: 'POST',
      url: '/api/v1/meals',
      headers: { ...student.headers, 'idempotency-key': randomUUID() },
      payload: input(s),
    });
    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe('INTERNAL_ERROR');
    expect(response.body).not.toMatch(/PRIVATE_SQL|passwordHash|SECRET/);
  } finally {
    await failedApp.close();
  }
});
