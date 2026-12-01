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
import { publishedMenuResponseSchema } from '@hostelfit/contracts';
import { verifyTestDatabase } from '../../../packages/db/scripts/local-guard.js';
import { buildApp } from '../src/app.js';
import { parseServerEnv } from '../src/config/env.js';
import { digestCredential } from '../src/modules/auth/service.js';
import { csrfToken } from '../src/modules/auth/guards.js';
import { hashPassword } from '../src/modules/auth/passwords.js';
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
type Row = { id: string; editToken: string; [key: string]: unknown };
const nutritionInput = {
  name: 'Synthetic dish',
  caloriesKcal: 125,
  portionDescription: 'One synthetic serving',
  portionQuantity: 1,
  portionUnit: 'SERVING',
  estimated: true,
  source: 'Development synthetic fixture',
  sourceUpdatedAt: null,
  notes: 'PRIVATE_ADMIN_NOTE',
};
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
async function create(path: string, payload: Record<string, unknown>) {
  const result = await request('POST', 'admin/' + path, payload);
  expect(result.statusCode, result.body).toBe(201);
  return result.json<Row>();
}
async function hostel() {
  return create('hostels', {
    code: 'test-' + randomUUID(),
    name: 'Synthetic hostel',
  });
}
async function mess(hostelId: string) {
  return create('messes', {
    hostelId,
    code: 'test-' + randomUUID(),
    name: 'Synthetic mess',
    timezone: 'Asia/Kolkata',
  });
}
async function food() {
  return create('foods', {
    code: 'test-' + randomUUID(),
    name: 'Synthetic food',
  });
}
async function revision(f: Row, changes: Record<string, unknown> = {}) {
  const r = await request(
    'POST',
    'admin/foods/' + f.id + '/nutrition-revisions',
    { ...nutritionInput, ...changes },
    admin,
    { 'if-match': f.editToken },
  );
  expect(r.statusCode, r.body).toBe(201);
  const body = r.json();
  f.editToken = body.foodEditToken;
  return body.nutrition as {
    id: string;
    revision: number;
    caloriesKcal: number | null;
  };
}
async function setup(items = true) {
  const h = await hostel(),
    m = await mess(h.id),
    f = await food(),
    n = await revision(f);
  const menu = await create('menu-versions', {
    messId: m.id,
    title: 'Synthetic menu',
    startsOn: '2026-09-10',
    endsOn: '2026-09-24',
  });
  const d = await request(
    'POST',
    'admin/menu-versions/' + menu.id + '/days',
    { date: '2026-09-10' },
    admin,
    { 'if-match': menu.editToken },
  );
  expect(d.statusCode, d.body).toBe(201);
  const day = d.json();
  menu.editToken = day.editToken;
  const itemIds: string[] = [];
  if (items)
    for (const mealPeriod of ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK']) {
      const result = await request(
        'POST',
        'admin/menu-days/' + day.id + '/items',
        { mealPeriod, nutritionRevisionId: n.id, position: 0 },
        admin,
        { 'if-match': menu.editToken },
      );
      expect(result.statusCode, result.body).toBe(201);
      menu.editToken = result.json().editToken;
      itemIds.push(result.json().id);
    }
  return { h, m, f, n, menu, day, itemIds };
}
async function refresh(menu: Row) {
  const r = await request('GET', 'admin/menu-versions/' + menu.id);
  expect(r.statusCode).toBe(200);
  menu.editToken = r.json().editToken;
  return r.json();
}
function publish(menu: Row, key = randomUUID(), actor = admin) {
  return request(
    'POST',
    'admin/menu-versions/' + menu.id + '/publish',
    {},
    actor,
    { 'if-match': menu.editToken, 'idempotency-key': key },
  );
}
function archive(menu: Row, key = randomUUID()) {
  return request(
    'POST',
    'admin/menu-versions/' + menu.id + '/archive',
    {},
    admin,
    { 'if-match': menu.editToken, 'idempotency-key': key },
  );
}
function read(m: Row, date = '2026-09-10') {
  return request(
    'GET',
    'messes/' + m.id + '/menu?date=' + date,
    undefined,
    student,
  );
}
async function auditCount(targetId: string) {
  return db.client.adminAuditEvent.count({ where: { targetId } });
}

it('student discovers safe bounded hostels and messes', async () => {
  const h = await hostel(),
    m = await mess(h.id);
  const hostels = await request('GET', 'hostels?limit=100', undefined, student);
  expect(hostels.statusCode).toBe(200);
  expect(hostels.body).not.toContain('editToken');
  expect(hostels.body).not.toContain('actorId');
  const r = await request(
    'GET',
    'hostels/' + h.id + '/messes',
    undefined,
    student,
  );
  expect(r.json().items).toEqual([
    {
      id: m.id,
      code: m.code,
      name: m.name,
      hostelId: h.id,
      timezone: 'Asia/Kolkata',
    },
  ]);
});
it.each(['hostels', 'mess-selection', 'admin/hostels', 'admin/audit-events'])(
  'denies unauthenticated %s',
  async (path) =>
    expect((await app.inject({ url: '/api/v1/' + path })).statusCode).toBe(401),
);
it('returns safe not found for missing hostel', async () =>
  expect(
    (
      await request(
        'GET',
        'hostels/' + randomUUID() + '/messes',
        undefined,
        student,
      )
    ).statusCode,
  ).toBe(404));
it('selects and changes only the current student mess while preserving profile fields', async () => {
  const h = await hostel(),
    m = await mess(h.id),
    m2 = await mess(h.id),
    other = await fixture('STUDENT');
  await db.client.userProfile.create({
    data: { userId: student.id, displayName: 'PRIVATE_PROFILE', heightCm: 180 },
  });
  expect(
    (await request('PUT', 'mess-selection', { messId: m.id }, student))
      .statusCode,
  ).toBe(200);
  expect(
    (await request('PUT', 'mess-selection', { messId: m2.id }, student))
      .statusCode,
  ).toBe(200);
  expect(
    (await request('GET', 'mess-selection', undefined, student)).json().mess.id,
  ).toBe(m2.id);
  expect(
    (await request('GET', 'mess-selection', undefined, other)).json().mess,
  ).toBeNull();
  expect(
    (
      await db.client.userProfile.findUniqueOrThrow({
        where: { userId: student.id },
      })
    ).displayName,
  ).toBe('PRIVATE_PROFILE');
});
it.each(['userId', 'ownerId', 'role', 'accountStatus', 'heightCm'])(
  'rejects selection injection %s',
  async (field) =>
    expect(
      (
        await request(
          'PUT',
          'mess-selection',
          { messId: randomUUID(), [field]: student.id },
          student,
        )
      ).statusCode,
    ).toBe(400),
);
it('rejects missing mess and ADMIN selection access', async () => {
  expect(
    (await request('PUT', 'mess-selection', { messId: randomUUID() }, student))
      .statusCode,
  ).toBe(404);
  expect(
    (await request('PUT', 'mess-selection', { messId: randomUUID() }))
      .statusCode,
  ).toBe(403);
  expect((await request('GET', 'mess-selection')).statusCode).toBe(403);
});
it('serializes selection races and leaves one valid current choice', async () => {
  const h = await hostel(),
    m1 = await mess(h.id),
    m2 = await mess(h.id);
  const results = await Promise.all([
    request('PUT', 'mess-selection', { messId: m1.id }, student),
    request('PUT', 'mess-selection', { messId: m2.id }, student),
  ]);
  expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
  expect([m1.id, m2.id]).toContain(
    (await request('GET', 'mess-selection', undefined, student)).json().mess.id,
  );
});
it('deactivation prevents discovery/selection while retaining the existing selection', async () => {
  const h = await hostel(),
    m = await mess(h.id);
  await request('PUT', 'mess-selection', { messId: m.id }, student);
  expect(
    (
      await request(
        'PATCH',
        'admin/hostels/' + h.id,
        { active: false },
        admin,
        { 'if-match': h.editToken },
      )
    ).statusCode,
  ).toBe(200);
  expect(
    (await request('GET', 'hostels/' + h.id + '/messes', undefined, student))
      .statusCode,
  ).toBe(404);
  expect(
    (await request('PUT', 'mess-selection', { messId: m.id }, student))
      .statusCode,
  ).toBe(409);
  expect(
    (await request('GET', 'mess-selection', undefined, student)).json(),
  ).toMatchObject({ available: false, mess: { id: m.id } });
});
it('draft stays invisible; publishing exposes all four ordered periods without admin metadata', async () => {
  const s = await setup();
  expect((await read(s.m)).statusCode).toBe(404);
  expect((await publish(s.menu)).statusCode).toBe(200);
  const r = await read(s.m);
  expect(r.statusCode, r.body).toBe(200);
  const dto = publishedMenuResponseSchema.parse(r.json());
  expect(dto.periods.map((p) => p.mealPeriod)).toEqual([
    'BREAKFAST',
    'LUNCH',
    'DINNER',
    'SNACK',
  ]);
  expect(dto.periods[0]!.items[0]).toMatchObject({
    caloriesKcal: 125,
    nutritionStatus: 'AVAILABLE',
    source: 'Development synthetic fixture',
  });
  for (const secret of [
    'PRIVATE_ADMIN_NOTE',
    admin.id,
    'editToken',
    'revision',
    'publishedAt',
  ])
    expect(r.body).not.toContain(secret);
});
it('missing calories remain null and real zero remains available with position ordering', async () => {
  const s = await setup(false),
    f2 = await food(),
    zero = await revision(s.f, { caloriesKcal: 0 }),
    unknown = await revision(f2, { caloriesKcal: null });
  for (const [n, position] of [
    [zero, 5],
    [unknown, 1],
  ] as const) {
    const r = await request(
      'POST',
      'admin/menu-days/' + s.day.id + '/items',
      { mealPeriod: 'BREAKFAST', nutritionRevisionId: n.id, position },
      admin,
      { 'if-match': s.menu.editToken },
    );
    expect(r.statusCode).toBe(201);
    s.menu.editToken = r.json().editToken;
  }
  expect((await publish(s.menu)).statusCode).toBe(200);
  const items = (await read(s.m)).json().periods[0].items;
  expect(items.map((i: { position: number }) => i.position)).toEqual([1, 5]);
  expect(items[0]).toMatchObject({
    caloriesKcal: null,
    nutritionStatus: 'UNAVAILABLE',
  });
  expect(items[1]).toMatchObject({
    caloriesKcal: 0,
    nutritionStatus: 'AVAILABLE',
  });
});
it('uses mess local today and explicit dates independently of student timezone', async () => {
  const s = await setup();
  await publish(s.menu);
  await db.client.userProfile.create({
    data: { userId: student.id, timezone: 'America/Los_Angeles' },
  });
  const today = await request(
    'GET',
    'messes/' + s.m.id + '/menu',
    undefined,
    student,
  );
  expect(today.statusCode).toBe(200);
  expect(today.json().date).toBe('2026-09-10');
  expect((await read(s.m, '2026-09-09')).statusCode).toBe(404);
});
it('does not leak menu across messes or unsupported dates', async () => {
  const s = await setup();
  await publish(s.menu);
  const other = await mess(s.h.id);
  expect((await read(other)).statusCode).toBe(404);
  expect((await read(s.m, '2026-09-11')).statusCode).toBe(404);
});
it.each(['2026-02-30', '2026-13-01', '2026-9-10', '2026-09-10T00:00:00Z'])(
  'rejects malformed menu date %s',
  async (date) =>
    expect(
      (
        await request(
          'GET',
          'messes/' + randomUUID() + '/menu?date=' + date,
          undefined,
          student,
        )
      ).statusCode,
    ).toBe(400),
);
it.each([
  'hostels',
  'messes',
  'foods',
  'menu-versions',
  'menu-versions/' + randomUUID() + '/publish',
])('denies student admin mutation %s', async (path) =>
  expect((await request('POST', 'admin/' + path, {}, student)).statusCode).toBe(
    403,
  ),
);
it('updates hostel, mess and food safely with new edit tokens', async () => {
  const h = await hostel(),
    m = await mess(h.id),
    f = await food();
  for (const [path, row] of [
    ['hostels', h],
    ['messes', m],
    ['foods', f],
  ] as const) {
    const r = await request(
      'PATCH',
      'admin/' + path + '/' + row.id,
      { name: 'New synthetic name' },
      admin,
      { 'if-match': row.editToken },
    );
    expect(r.statusCode).toBe(200);
    expect(r.json().editToken).not.toBe(row.editToken);
    expect(await auditCount(row.id)).toBe(2);
  }
});
it.each([
  'id',
  'userId',
  'role',
  'createdAt',
  'updatedAt',
  'publishedAt',
  'audit',
  'permissions',
  'active',
])('rejects protected create field %s', async (field) =>
  expect(
    (
      await request('POST', 'admin/hostels', {
        code: 'test-' + randomUUID(),
        name: 'Synthetic',
        [field]: 'injected',
      })
    ).statusCode,
  ).toBe(400),
);
it.each(['hostelId', 'timezone', 'code'])(
  'rejects mess historical identity reassignment %s',
  async (field) => {
    const h = await hostel(),
      m = await mess(h.id);
    expect(
      (
        await request(
          'PATCH',
          'admin/messes/' + m.id,
          { [field]: 'changed' },
          admin,
          { 'if-match': m.editToken },
        )
      ).statusCode,
    ).toBe(400);
  },
);
it('rejects duplicate catalogue codes and unknown parent safely', async () => {
  const h = await hostel();
  const r = await request('POST', 'admin/hostels', {
    code: h.code,
    name: 'Duplicate',
  });
  expect(r.statusCode).toBe(409);
  expect(r.body).not.toContain('Prisma');
  expect(
    (
      await request('POST', 'admin/messes', {
        hostelId: randomUUID(),
        code: 'valid',
        name: 'Synthetic',
        timezone: 'UTC',
      })
    ).statusCode,
  ).toBe(404);
});
it('rejects invalid mess timezone', async () => {
  const h = await hostel();
  expect(
    (
      await request('POST', 'admin/messes', {
        hostelId: h.id,
        code: 'valid',
        name: 'Synthetic',
        timezone: 'Mars/City',
      })
    ).json().error.code,
  ).toBe('INVALID_TIMEZONE');
});
it.each([
  { caloriesKcal: -1 },
  { caloriesKcal: 1e100 },
  { caloriesKcal: 1.001 },
  { source: '' },
  { portionQuantity: 0 },
  { portionUnit: 'SPOON' },
  { estimated: 'false' },
  { notes: 'x'.repeat(501) },
  { revision: 1 },
  { foodItemId: randomUUID() },
])('rejects invalid nutrition %j', async (change) => {
  const f = await food();
  expect(
    (
      await request(
        'POST',
        'admin/foods/' + f.id + '/nutrition-revisions',
        { ...nutritionInput, ...change },
        admin,
        { 'if-match': f.editToken },
      )
    ).statusCode,
  ).toBe(400);
});
it('serializes concurrent nutrition revisions using the food token', async () => {
  const f = await food();
  const results = await Promise.all([
    request(
      'POST',
      'admin/foods/' + f.id + '/nutrition-revisions',
      nutritionInput,
      admin,
      { 'if-match': f.editToken },
    ),
    request(
      'POST',
      'admin/foods/' + f.id + '/nutrition-revisions',
      nutritionInput,
      admin,
      { 'if-match': f.editToken },
    ),
  ]);
  expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  expect(
    await db.client.foodNutritionRevision.count({
      where: { foodItemId: f.id },
    }),
  ).toBe(1);
});
it('preserves published Revision A and a test-only historical meal snapshot after Revision B', async () => {
  const s = await setup();
  await publish(s.menu);
  const meal = await db.client.mealRecord.create({
    data: {
      userId: student.id,
      mealPeriod: 'BREAKFAST',
      occurredAt: now,
      localDate: new Date('2026-09-10'),
      timezone: 'Asia/Kolkata',
    },
  });
  const snapshot = await db.client.mealRecordItem.create({
    data: {
      mealRecordId: meal.id,
      userId: student.id,
      menuItemId: s.itemIds[0]!,
      nutritionRevisionId: s.n.id,
      itemNameSnapshot: 'Synthetic dish',
      portionDescriptionSnapshot: 'One synthetic serving',
      portionUnitSnapshot: 'SERVING',
      portionQuantitySnapshot: 1,
      quantity: 1,
      caloriesPerPortionSnapshot: 125,
      caloriesKcalSnapshot: 125,
      estimatedSnapshot: true,
      sourceSnapshot: 'Development synthetic fixture',
    },
  });
  const b = await revision(s.f, { caloriesKcal: 250 });
  expect(b.revision).toBe(2);
  expect((await read(s.m)).json().periods[0].items[0].caloriesKcal).toBe(125);
  expect(
    (
      await db.client.mealRecordItem.findUniqueOrThrow({
        where: { id: snapshot.id },
      })
    ).caloriesKcalSnapshot?.toNumber(),
  ).toBe(125);
  await expect(
    db.client.foodNutritionRevision.update({
      where: { id: s.n.id },
      data: { caloriesKcal: 300 },
    }),
  ).rejects.toBeDefined();
  await refresh(s.menu);
  expect((await archive(s.menu)).statusCode).toBe(200);
  await expect(
    db.client.menuVersion.delete({ where: { id: s.menu.id } }),
  ).rejects.toBeDefined();
  await expect(
    db.client.foodItem.delete({ where: { id: s.f.id } }),
  ).rejects.toBeDefined();
  expect(
    await db.client.mealRecordItem.count({ where: { id: snapshot.id } }),
  ).toBe(1);
});
it('creates arbitrary date ranges without hardcoding fourteen days', async () => {
  const h = await hostel(),
    m = await mess(h.id);
  const row = await create('menu-versions', {
    messId: m.id,
    title: 'Long schedule',
    startsOn: '2026-01-01',
    endsOn: '2026-12-31',
  });
  expect(row.endsOn).toBe('2026-12-31');
});
it('rejects reversed dates and days outside menu interval', async () => {
  const s = await setup(false);
  expect(
    (
      await request('POST', 'admin/menu-versions', {
        messId: s.m.id,
        title: 'Invalid',
        startsOn: '2026-10-01',
        endsOn: '2026-09-01',
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await request(
        'POST',
        'admin/menu-versions/' + s.menu.id + '/days',
        { date: '2026-10-01' },
        admin,
        { 'if-match': s.menu.editToken },
      )
    ).statusCode,
  ).toBe(400);
});
it.each(['BRUNCH', 'breakfast', '', 5])(
  'rejects unsupported meal period %s',
  async (mealPeriod) => {
    const s = await setup(false);
    expect(
      (
        await request(
          'POST',
          'admin/menu-days/' + s.day.id + '/items',
          { mealPeriod, nutritionRevisionId: s.n.id, position: 0 },
          admin,
          { 'if-match': s.menu.editToken },
        )
      ).statusCode,
    ).toBe(400);
  },
);
it('rejects conflicting positions and duplicate nutrition without partial audit', async () => {
  const s = await setup();
  const before = await auditCount(s.menu.id);
  const result = await request(
    'POST',
    'admin/menu-days/' + s.day.id + '/items',
    { mealPeriod: 'BREAKFAST', nutritionRevisionId: s.n.id, position: 0 },
    admin,
    { 'if-match': s.menu.editToken },
  );
  expect(result.statusCode).toBe(409);
  expect(await auditCount(s.menu.id)).toBe(before);
});
it('rejects nonexistent nutrition and parent reassignment', async () => {
  const s = await setup();
  expect(
    (
      await request(
        'POST',
        'admin/menu-days/' + s.day.id + '/items',
        {
          mealPeriod: 'BREAKFAST',
          nutritionRevisionId: randomUUID(),
          position: 1,
        },
        admin,
        { 'if-match': s.menu.editToken },
      )
    ).statusCode,
  ).toBe(404);
  expect(
    (
      await request(
        'PATCH',
        'admin/menu-items/' + s.itemIds[0],
        { menuDayId: randomUUID() },
        admin,
        { 'if-match': s.menu.editToken },
      )
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await request(
        'PATCH',
        'admin/menu-versions/' + s.menu.id,
        { messId: randomUUID() },
        admin,
        { 'if-match': s.menu.editToken },
      )
    ).statusCode,
  ).toBe(400);
});
it('fresh item edit succeeds and invalidates the entire menu token', async () => {
  const s = await setup();
  const old = s.menu.editToken;
  const result = await request(
    'PATCH',
    'admin/menu-items/' + s.itemIds[0],
    { position: 5 },
    admin,
    { 'if-match': old },
  );
  expect(result.statusCode).toBe(200);
  expect(result.json().editToken).not.toBe(old);
  expect((await publish(s.menu)).json().error.code).toBe('STALE_UPDATE');
});
it('prevents a second admin from overwriting a changed draft', async () => {
  const s = await setup(),
    other = await fixture('ADMIN');
  const results = await Promise.all([
    request(
      'PATCH',
      'admin/menu-versions/' + s.menu.id,
      { title: 'A' },
      admin,
      { 'if-match': s.menu.editToken },
    ),
    request(
      'PATCH',
      'admin/menu-versions/' + s.menu.id,
      { title: 'B' },
      other,
      { 'if-match': s.menu.editToken },
    ),
  ]);
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
});
it('incomplete menu publication fails atomically', async () => {
  const s = await setup(false),
    before = await auditCount(s.menu.id);
  const r = await publish(s.menu);
  expect(r.json().error.code).toBe('INCOMPLETE_MENU');
  expect((await refresh(s.menu)).status).toBe('DRAFT');
  expect(await auditCount(s.menu.id)).toBe(before);
  expect(
    await db.client.idempotencyRecord.count({ where: { actorId: admin.id } }),
  ).toBe(0);
});
it('overlapping publication is rejected safely', async () => {
  const s = await setup();
  await publish(s.menu);
  const menu = await create('menu-versions', {
    messId: s.m.id,
    title: 'Overlap',
    startsOn: '2026-09-10',
    endsOn: '2026-09-24',
  });
  const d = await request(
    'POST',
    'admin/menu-versions/' + menu.id + '/days',
    { date: '2026-09-10' },
    admin,
    { 'if-match': menu.editToken },
  );
  menu.editToken = d.json().editToken;
  const i = await request(
    'POST',
    'admin/menu-days/' + d.json().id + '/items',
    { mealPeriod: 'LUNCH', position: 0, nutritionRevisionId: s.n.id },
    admin,
    { 'if-match': menu.editToken },
  );
  menu.editToken = i.json().editToken;
  expect((await publish(menu)).json().error.code).toBe('MENU_CONFLICT');
});
it('published menu metadata and items cannot be changed', async () => {
  const s = await setup();
  await publish(s.menu);
  await refresh(s.menu);
  expect(
    (
      await request(
        'PATCH',
        'admin/menu-versions/' + s.menu.id,
        { title: 'Tampered' },
        admin,
        { 'if-match': s.menu.editToken },
      )
    ).json().error.code,
  ).toBe('MENU_IMMUTABLE');
  expect(
    (
      await request(
        'PATCH',
        'admin/menu-items/' + s.itemIds[0],
        { position: 9 },
        admin,
        { 'if-match': s.menu.editToken },
      )
    ).json().error.code,
  ).toBe('MENU_IMMUTABLE');
});
it('replays identical publication without duplicate audit or state change', async () => {
  const s = await setup(),
    key = randomUUID(),
    before = await auditCount(s.menu.id);
  const first = await publish(s.menu, key),
    second = await publish(s.menu, key);
  expect(first.statusCode).toBe(200);
  expect(second.json()).toEqual(first.json());
  expect(await auditCount(s.menu.id)).toBe(before + 1);
  expect(
    await db.client.idempotencyRecord.count({ where: { actorId: admin.id } }),
  ).toBe(1);
});
it('detects idempotency key reuse for different context', async () => {
  const s = await setup(),
    key = randomUUID();
  await publish(s.menu, key);
  await refresh(s.menu);
  expect((await publish(s.menu, key)).json().error.code).toBe(
    'IDEMPOTENCY_CONFLICT',
  );
});
it('concurrent identical publication retries produce one audit event', async () => {
  const s = await setup(),
    key = randomUUID();
  const results = await Promise.all([
    publish(s.menu, key),
    publish(s.menu, key),
  ]);
  expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
  expect(
    await db.client.adminAuditEvent.count({
      where: { targetId: s.menu.id, action: 'PUBLISH' },
    }),
  ).toBe(1);
});
it('concurrent different admins cannot publish twice or share an actor receipt', async () => {
  const s = await setup(),
    other = await fixture('ADMIN'),
    key = randomUUID();
  const results = await Promise.all([
    publish(s.menu, key),
    publish(s.menu, key, other),
  ]);
  expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  expect(
    await db.client.adminAuditEvent.count({
      where: { targetId: s.menu.id, action: 'PUBLISH' },
    }),
  ).toBe(1);
});
it('expired idempotency keys are refused instead of silently reused', async () => {
  const s = await setup(),
    key = randomUUID();
  await publish(s.menu, key);
  now = new Date(now.getTime() + 86400001);
  expect((await publish(s.menu, key)).json().error.code).toBe(
    'IDEMPOTENCY_EXPIRED',
  );
});
it('archives once, hides archived menus from students, retains ADMIN history and replays receipt', async () => {
  const s = await setup();
  await publish(s.menu);
  await refresh(s.menu);
  const key = randomUUID();
  expect((await archive(s.menu, key)).statusCode).toBe(200);
  expect((await archive(s.menu, key)).statusCode).toBe(200);
  expect((await read(s.m)).statusCode).toBe(404);
  expect((await refresh(s.menu)).status).toBe('ARCHIVED');
  expect(
    await db.client.menuItem.count({ where: { day: { menuId: s.menu.id } } }),
  ).toBe(4);
  expect(
    await db.client.adminAuditEvent.count({
      where: { targetId: s.menu.id, action: 'ARCHIVE' },
    }),
  ).toBe(1);
});
it('rejects archive-before-publish and republishing archived history', async () => {
  const s = await setup();
  expect((await archive(s.menu)).json().error.code).toBe(
    'INVALID_LIFECYCLE_TRANSITION',
  );
  await publish(s.menu);
  await refresh(s.menu);
  await archive(s.menu);
  await refresh(s.menu);
  expect((await publish(s.menu)).json().error.code).toBe(
    'INVALID_LIFECYCLE_TRANSITION',
  );
});
it('audits important writes, paginates safely and omits credentials and student fields', async () => {
  const s = await setup();
  await publish(s.menu);
  const first = await request(
    'GET',
    'admin/audit-events?targetId=' + s.menu.id + '&limit=1',
  );
  expect(first.statusCode).toBe(200);
  expect(first.json().nextCursor).not.toBeNull();
  const second = await request(
    'GET',
    'admin/audit-events?targetId=' +
      s.menu.id +
      '&limit=1&cursor=' +
      first.json().nextCursor,
  );
  expect(second.json().items[0].id).not.toBe(first.json().items[0].id);
  for (const word of [
    'password',
    'cookie',
    'csrf',
    'weightKg',
    'birthYear',
    'PRIVATE_ADMIN_NOTE',
  ])
    expect(first.body).not.toContain(word);
  expect(
    (await request('GET', 'admin/audit-events', undefined, student)).statusCode,
  ).toBe(403);
  expect(
    await db.client.adminAuditEvent.count({
      where: { targetId: s.n.id, action: 'NUTRITION_REVISION' },
    }),
  ).toBe(1);
});
it('rolls back catalogue mutation when its audit insert fails without logging raw errors', async () => {
  const original = db.client.$transaction.bind(db.client);
  vi.spyOn(db.client, '$transaction').mockImplementation(((
    work: (tx: unknown) => Promise<unknown>,
  ) =>
    original(async (tx) => {
      const audit = new Proxy(tx.adminAuditEvent, {
        get(target, key) {
          if (key === 'create')
            return () => {
              throw new Error('SECRET SQL audit failure');
            };
          return Reflect.get(target, key);
        },
      });
      return work(
        new Proxy(tx, {
          get(target, key) {
            return key === 'adminAuditEvent' ? audit : Reflect.get(target, key);
          },
        }),
      );
    })) as typeof db.client.$transaction);
  const code = 'test-' + randomUUID();
  const result = await request('POST', 'admin/hostels', {
    code,
    name: 'Synthetic',
  });
  expect(result.statusCode).toBe(500);
  expect(result.body).not.toContain('SECRET');
  expect(logs.join('')).not.toContain('SECRET');
  vi.restoreAllMocks();
  expect(await db.client.hostel.count({ where: { code } })).toBe(0);
});
it.each(['origin', 'x-csrf-token', 'x-hostelfit-request'])(
  'requires admin mutation header %s',
  async (header) => {
    const headers: Record<string, string> = { ...admin.headers };
    delete headers[header];
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/admin/hostels',
          headers,
          payload: { code: 'test-' + randomUUID(), name: 'Synthetic' },
        })
      ).statusCode,
    ).toBe(403);
  },
);
it('rejects wrong Origin and CSRF token', async () => {
  expect(
    (
      await request('POST', 'admin/hostels', {}, admin, {
        origin: 'https://evil.invalid',
      })
    ).statusCode,
  ).toBe(403);
  expect(
    (
      await request('POST', 'admin/hostels', {}, admin, {
        'x-csrf-token': '0'.repeat(64),
      })
    ).statusCode,
  ).toBe(403);
});
it('requires edit token and idempotency key', async () => {
  const s = await setup();
  expect(
    (
      await request('PATCH', 'admin/menu-versions/' + s.menu.id, {
        title: 'New',
      })
    ).statusCode,
  ).toBe(428);
  expect(
    (
      await request(
        'POST',
        'admin/menu-versions/' + s.menu.id + '/publish',
        {},
        admin,
        { 'if-match': s.menu.editToken },
      )
    ).json().error.code,
  ).toBe('IDEMPOTENCY_KEY_REQUIRED');
});
it('rejects malformed JSON and oversized fields safely', async () => {
  expect(
    (
      await app.inject({
        method: 'POST',
        url: '/api/v1/admin/hostels',
        headers: admin.headers,
        payload: '{broken',
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await request('POST', 'admin/hostels', {
        code: 'valid',
        name: 'x'.repeat(161),
      })
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await request('POST', 'admin/hostels', {
        code: 'valid',
        name: 'x'.repeat(20000),
      })
    ).statusCode,
  ).toBe(413);
});
it.each([
  'limit=101',
  'limit=-1',
  'limit=oops',
  'cursor=invalid',
  'userId=' + randomUUID(),
])('rejects invalid bounded query %s', async (query) =>
  expect(
    (await request('GET', 'admin/menu-versions?' + query)).statusCode,
  ).toBe(400),
);
it.each(['profile', 'goals', 'calorie-target', 'mess-selection'])(
  'ADMIN still denied private student route %s',
  async (path) => expect((await request('GET', path)).statusCode).toBe(403),
);
it('disabled and revoked ADMIN sessions cannot mutate', async () => {
  await db.client.user.update({
    where: { id: admin.id },
    data: { status: 'DISABLED' },
  });
  expect(
    (
      await request('POST', 'admin/hostels', {
        code: 'valid',
        name: 'Synthetic',
      })
    ).statusCode,
  ).toBe(401);
  await expect(
    new MenuService(db.client, () => now).createHostel(
      admin.context,
      { code: 'valid', name: 'Synthetic' },
      randomUUID(),
    ),
  ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
});
it('rejects stale revoked context inside service and student service role bypass', async () => {
  await db.client.authSession.update({
    where: { id: admin.context.sessionId },
    data: { revokedAt: now },
  });
  await expect(
    new MenuService(db.client, () => now).createHostel(
      admin.context,
      { code: 'valid', name: 'Synthetic' },
      randomUUID(),
    ),
  ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  await expect(
    new MenuService(db.client, () => now).createHostel(
      student.context,
      { code: 'valid', name: 'Synthetic' },
      randomUUID(),
    ),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
});
it('logs safe operation metadata without session or admin note payloads', async () => {
  const s = await setup();
  await publish(s.menu);
  const output = logs.join('');
  for (const value of [
    admin.headers.cookie,
    admin.headers['x-csrf-token'],
    'PRIVATE_ADMIN_NOTE',
    nutritionInput.source,
  ])
    expect(output).not.toContain(value);
  expect(output).toContain('request_completed');
});
it('has no destructive menu or food DELETE endpoint', async () => {
  const s = await setup();
  expect(
    (await request('DELETE', 'admin/menu-versions/' + s.menu.id, {}))
      .statusCode,
  ).toBe(404);
  expect(
    (await request('DELETE', 'admin/foods/' + s.f.id, {})).statusCode,
  ).toBe(404);
});

it('rolls back publication and its receipt when auditing fails', async () => {
  const s = await setup();
  const original = db.client.$transaction.bind(db.client);
  vi.spyOn(db.client, '$transaction').mockImplementation(((
    work: (tx: unknown) => Promise<unknown>,
  ) =>
    original(async (tx) => {
      const audit = new Proxy(tx.adminAuditEvent, {
        get(target, key) {
          if (key === 'create')
            return () => {
              throw new Error('Synthetic audit failure');
            };
          return Reflect.get(target, key);
        },
      });
      return work(
        new Proxy(tx, {
          get(target, key) {
            return key === 'adminAuditEvent' ? audit : Reflect.get(target, key);
          },
        }),
      );
    })) as typeof db.client.$transaction);
  expect((await publish(s.menu)).statusCode).toBe(500);
  vi.restoreAllMocks();
  expect((await refresh(s.menu)).status).toBe('DRAFT');
  expect(
    await db.client.idempotencyRecord.count({ where: { actorId: admin.id } }),
  ).toBe(0);
  expect(
    await db.client.adminAuditEvent.count({
      where: { targetId: s.menu.id, action: 'PUBLISH' },
    }),
  ).toBe(0);
});
it('inactive mess blocks publishing but can still archive a previously published menu', async () => {
  const s = await setup();
  await request('PATCH', 'admin/messes/' + s.m.id, { active: false }, admin, {
    'if-match': s.m.editToken,
  });
  expect((await publish(s.menu)).json().error.code).toBe('INACTIVE_CATALOGUE');
  const m = await db.client.mess.findUniqueOrThrow({ where: { id: s.m.id } });
  await request('PATCH', 'admin/messes/' + s.m.id, { active: true }, admin, {
    'if-match': '"' + m.updatedAt.toISOString() + '"',
  });
  expect((await publish(s.menu)).statusCode).toBe(200);
  const active = await db.client.mess.findUniqueOrThrow({
    where: { id: s.m.id },
  });
  await request('PATCH', 'admin/messes/' + s.m.id, { active: false }, admin, {
    'if-match': '"' + active.updatedAt.toISOString() + '"',
  });
  await refresh(s.menu);
  expect((await archive(s.menu)).statusCode).toBe(200);
});
it('inactive food cannot receive a new revision or be added to a draft', async () => {
  const s = await setup(false);
  const result = await request(
    'PATCH',
    'admin/foods/' + s.f.id,
    { active: false },
    admin,
    { 'if-match': s.f.editToken },
  );
  expect(
    (
      await request(
        'POST',
        'admin/foods/' + s.f.id + '/nutrition-revisions',
        nutritionInput,
        admin,
        { 'if-match': result.json().editToken },
      )
    ).statusCode,
  ).toBe(409);
  expect(
    (
      await request(
        'POST',
        'admin/menu-days/' + s.day.id + '/items',
        { mealPeriod: 'LUNCH', nutritionRevisionId: s.n.id, position: 0 },
        admin,
        { 'if-match': s.menu.editToken },
      )
    ).statusCode,
  ).toBe(409);
});
it('rejects cross-menu edit token and protected lifecycle assignment', async () => {
  const s = await setup();
  expect(
    (
      await request(
        'PATCH',
        'admin/menu-versions/' + s.menu.id,
        { status: 'PUBLISHED' },
        admin,
        { 'if-match': s.menu.editToken },
      )
    ).statusCode,
  ).toBe(400);
  expect(
    (
      await request(
        'POST',
        'admin/menu-days/' + s.day.id + '/items',
        { mealPeriod: 'LUNCH', nutritionRevisionId: s.n.id, position: 1 },
        admin,
        { 'if-match': '"2000-01-01T00:00:00.000Z"' },
      )
    ).json().error.code,
  ).toBe('STALE_UPDATE');
});
it('supports corrected new version publication after archival without changing old items', async () => {
  const s = await setup();
  await publish(s.menu);
  const b = await revision(s.f, { caloriesKcal: 250 });
  await refresh(s.menu);
  await archive(s.menu);
  const corrected = await create('menu-versions', {
    messId: s.m.id,
    title: 'Corrected synthetic menu',
    startsOn: '2026-09-10',
    endsOn: '2026-09-24',
  });
  const day = await request(
    'POST',
    'admin/menu-versions/' + corrected.id + '/days',
    { date: '2026-09-10' },
    admin,
    { 'if-match': corrected.editToken },
  );
  corrected.editToken = day.json().editToken;
  const item = await request(
    'POST',
    'admin/menu-days/' + day.json().id + '/items',
    { mealPeriod: 'LUNCH', nutritionRevisionId: b.id, position: 0 },
    admin,
    { 'if-match': corrected.editToken },
  );
  corrected.editToken = item.json().editToken;
  expect((await publish(corrected)).statusCode).toBe(200);
  expect((await read(s.m)).json().periods[1].items[0].caloriesKcal).toBe(250);
  expect(
    (
      await db.client.menuItem.findUniqueOrThrow({
        where: { id: s.itemIds[0]! },
      })
    ).nutritionRevisionId,
  ).toBe(s.n.id);
});

it('orders audit pages by newest timestamp with a stable UUID tie break', async () => {
  const targetId = randomUUID(),
    ids = [
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000003',
    ];
  for (const [i, id] of ids.entries())
    await db.client.adminAuditEvent.create({
      data: {
        id,
        actorId: admin.id,
        action: 'UPDATE',
        targetType: 'MENU',
        targetId,
        createdAt: new Date(i === 1 ? '2026-01-01' : '2026-01-02'),
      },
    });
  const url = 'admin/audit-events?targetId=' + targetId + '&limit=2';
  const first = (await request('GET', url)).json();
  expect(first.items.map((r: { id: string }) => r.id)).toEqual([
    ids[2],
    ids[0],
  ]);
  const last = (
    await request('GET', url + '&cursor=' + first.nextCursor)
  ).json();
  expect(last.items.map((r: { id: string }) => r.id)).toEqual([ids[1]]);
  expect(last.nextCursor).toBeNull();
});
import { dataset, writeDataset } from '../scripts/preference-dataset.js';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { researchObservation } from '@hostelfit/contracts';

it('separates consent purposes, excludes past ratings on grant and removes research eligibility on withdrawal', async () => {
  const p = 'preferences/consent';
  const get = async () => (await request('GET', p, undefined, student)).json();
  const change = async (
    personal: boolean,
    research: boolean,
    revision: number,
  ) => request('PUT', p, { version: 1, personal, research, revision }, student);
  const key = randomBytes(32);
  const exportRows = () =>
    db.client.$transaction((tx) => dataset(tx, key, 'SYNTHETIC_TEST', now));
  expect(await get()).toMatchObject({
    personal: false,
    research: false,
    revision: 0,
  });
  const s = await setup();
  await publish(s.menu);
  await request('PUT', 'mess-selection', { messId: s.m.id }, student);
  const itemPath = 'preferences/items/' + s.itemIds[0];
  const rate = (
    revision: number,
    rating: string | null,
    previous: string | null,
  ) =>
    request(
      'PUT',
      itemPath,
      { date: '2026-09-10', revision, rating, previous },
      student,
    );
  expect((await rate(0, 'LIKE', null)).statusCode).toBe(403);
  expect((await change(true, false, 0)).statusCode).toBe(200);
  expect((await rate(1, 'LIKE', null)).statusCode).toBe(200);
  expect((await rate(1, 'LIKE', null)).statusCode).toBe(200);
  expect((await change(true, true, 1)).statusCode).toBe(200);
  expect((await exportRows()).jsonl).toBe('');
  expect((await rate(1, 'NEUTRAL', 'LIKE')).statusCode).toBe(409);
  expect((await rate(2, 'NEUTRAL', 'LIKE')).statusCode).toBe(200);
  const result = await exportRows();
  const observation = researchObservation.parse(JSON.parse(result.jsonl));
  expect(observation).toMatchObject({
    foodId: s.f.id,
    revisionId: s.n.id,
    rating: 'NEUTRAL',
    date: '2026-09-10',
  });
  expect(result.jsonl).not.toContain(student.id);
  expect(result.jsonl).not.toContain('@');
  expect((await exportRows()).jsonl).toBe(result.jsonl);
  expect(result.manifest).toMatchObject({
    eligibleRecords: 1,
    source: 'SYNTHETIC_TEST',
    sha256: createHash('sha256').update(result.jsonl).digest('hex'),
  });
  const folder = await mkdtemp(join(tmpdir(), 'hostelfit-synthetic-export-'));
  try {
    await writeDataset(folder, result);
    const [child] = await readdir(folder);
    expect(
      await readFile(join(folder, child!, 'observations.jsonl'), 'utf8'),
    ).toBe(result.jsonl);
    expect(
      JSON.parse(await readFile(join(folder, child!, 'manifest.json'), 'utf8')),
    ).toEqual(result.manifest);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
  expect((await change(true, false, 2)).statusCode).toBe(200);
  expect((await exportRows()).jsonl).toBe('');
  expect((await change(false, false, 3)).statusCode).toBe(200);
  expect(
    await db.client.foodPreference.count({ where: { userId: student.id } }),
  ).toBe(0);
  expect((await change(false, true, 4)).statusCode).toBe(200);
  expect((await rate(5, 'DISLIKE', null)).statusCode).toBe(200);
  expect((await exportRows()).manifest.eligibleRecords).toBe(1);
  expect((await change(false, false, 5)).statusCode).toBe(200);
});

it('limits explicit feedback to the owner and selected active published menu on the exact mess date', async () => {
  const s = await setup(),
    second = await fixture('STUDENT');
  const cand = 'preferences/candidates?date=2026-09-10&period=BREAKFAST';
  expect((await app.inject('/api/v1/preferences/consent')).statusCode).toBe(
    401,
  );
  expect((await request('GET', cand)).statusCode).toBe(403);
  expect(
    (await request('GET', 'preferences/history', undefined, admin)).statusCode,
  ).toBe(403);
  expect((await request('GET', cand, undefined, student)).json().reason).toBe(
    'NO_SELECTED_MESS',
  );
  await request('PUT', 'mess-selection', { messId: s.m.id }, student);
  const permissions = {
    version: 1,
    revision: 0,
    personal: true,
    research: false,
  };
  expect(
    (
      await request('PUT', 'preferences/consent', permissions, student, {
        'x-csrf-token': '',
      })
    ).statusCode,
  ).toBe(403);
  await request('PUT', 'preferences/consent', permissions, student);
  const body = {
    date: '2026-09-10',
    revision: 1,
    rating: 'LIKE',
    previous: null,
  };
  const item = 'preferences/items/' + s.itemIds[0];
  expect((await request('PUT', item, body, student)).statusCode).toBe(404);
  await publish(s.menu);
  expect(
    (await request('GET', cand, undefined, student)).json().items[0],
  ).toMatchObject({
    foodId: s.f.id,
    position: 0,
    features: [1, 0, 0, 0, 0, 1],
  });
  expect(
    (
      await request('GET', cand.replace('09-10', '09-09'), undefined, student)
    ).json().items,
  ).toEqual([]);
  expect(
    (await request('PUT', 'preferences/items/' + randomUUID(), body, student))
      .statusCode,
  ).toBe(404);
  expect(
    (await request('PUT', item, { ...body, userId: second.id }, student))
      .statusCode,
  ).toBe(400);
  expect((await request('PUT', item, body, student)).statusCode).toBe(200);
  expect(
    (await request('GET', 'preferences/history', undefined, second)).json()
      .items,
  ).toEqual([]);
  await request('PUT', 'preferences/consent', permissions, second);
  expect((await request('PUT', item, body, second)).statusCode).toBe(404);
  expect(
    (
      await request(
        'PUT',
        item,
        { ...body, rating: null, previous: 'LIKE' },
        second,
      )
    ).statusCode,
  ).toBe(200);
  expect(
    (await request('GET', cand, undefined, student)).json().items[0].rating,
  ).toBe('LIKE');
  await db.client.foodItem.update({
    where: { id: s.f.id },
    data: { active: false },
  });
  expect((await request('GET', cand, undefined, student)).json().items).toEqual(
    [],
  );
  expect((await request('PUT', item, body, student)).statusCode).toBe(404);
  expect(
    (
      await request(
        'PUT',
        item,
        { ...body, rating: null, previous: 'LIKE' },
        student,
      )
    ).statusCode,
  ).toBe(200);
});
it('prepares active items in publication position order and uses only prior eligible same-owner history', async () => {
  const s = await setup(),
    otherFood = await food(),
    otherRevision = await revision(otherFood, { caloriesKcal: null });
  let r = await request(
    'POST',
    'admin/menu-days/' + s.day.id + '/items',
    {
      mealPeriod: 'BREAKFAST',
      nutritionRevisionId: otherRevision.id,
      position: 5,
    },
    admin,
    { 'if-match': s.menu.editToken },
  );
  expect(r.statusCode).toBe(201);
  s.menu.editToken = r.json().editToken;
  r = await request(
    'POST',
    'admin/menu-versions/' + s.menu.id + '/days',
    { date: '2026-09-11' },
    admin,
    { 'if-match': s.menu.editToken },
  );
  expect(r.statusCode).toBe(201);
  const next = r.json();
  r = await request(
    'POST',
    'admin/menu-days/' + next.id + '/items',
    { mealPeriod: 'BREAKFAST', nutritionRevisionId: s.n.id, position: 0 },
    admin,
    { 'if-match': next.editToken },
  );
  expect(r.statusCode).toBe(201);
  s.menu.editToken = r.json().editToken;
  expect((await publish(s.menu)).statusCode).toBe(200);
  await request('PUT', 'mess-selection', { messId: s.m.id }, student);
  await request(
    'PUT',
    'preferences/consent',
    { personal: true, research: false, revision: 0, version: 1 },
    student,
  );
  const path = 'preferences/candidates?period=BREAKFAST&date=';
  const today = (
    await request('GET', path + '2026-09-10', undefined, student)
  ).json();
  expect(today.items.map((i: { foodId: string }) => i.foodId)).toEqual([
    s.f.id,
    otherFood.id,
  ]);
  expect(today.items[1]).toMatchObject({
    caloriesKcal: null,
    nutritionMissing: true,
    position: 5,
  });
  now = new Date('2026-09-10T18:29:59.000Z');
  expect(
    (
      await request(
        'PUT',
        'preferences/items/' + s.itemIds[0],
        { date: '2026-09-10', rating: 'LIKE', previous: null, revision: 1 },
        student,
      )
    ).statusCode,
  ).toBe(200);
  now = new Date('2026-09-10T18:30:01.000Z');
  expect(
    (await request('GET', path + '2026-09-11', undefined, student)).json()
      .items[0].features,
  ).toEqual([1, 0, 0, 0, 1, 0]);
  expect(
    (
      await request(
        'PUT',
        'preferences/items/' + s.itemIds[0],
        {
          date: '2026-09-10',
          rating: 'DISLIKE',
          previous: 'LIKE',
          revision: 1,
        },
        student,
      )
    ).statusCode,
  ).toBe(200);
  expect(
    (await request('GET', path + '2026-09-11', undefined, student)).json()
      .items[0].features,
  ).toEqual([1, 0, 0, 0, 0, 1]);
});
