import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@hostelfit/db';
import type {
  CatalogueCreate,
  CatalogueUpdate,
  MessCreate,
  NutritionCreate,
  MenuCreate,
  MenuUpdate,
  MenuItemCreate,
  MenuItemUpdate,
  MenuPageQuery,
} from '@hostelfit/contracts';
import {
  menuDateValid,
  menuTransitionAllowed,
  menuMealPeriods,
  nutritionAvailability,
  isIanaTimezone,
} from '@hostelfit/domain';
import type { AuthContext } from '../auth/service.js';
import { AuthError } from '../auth/errors.js';
import { MenuError } from './errors.js';
type Tx = Prisma.TransactionClient;
type CatalogueKind = 'hostel' | 'mess' | 'foodItem';
type CatalogueRow = {
  id: string;
  code: string;
  name: string;
  active: boolean;
  updatedAt: Date;
};
type MessRow = CatalogueRow & { hostelId: string; timezone: string };
type MenuRow = NonNullable<
  Awaited<ReturnType<Tx['menuVersion']['findUnique']>>
>;
type NutritionRow = NonNullable<
  Awaited<ReturnType<Tx['foodNutritionRevision']['findUnique']>>
>;
const token = (date: Date) => '"' + date.toISOString() + '"';
const nextStamp = (old: Date, now: Date) =>
  new Date(Math.max(old.getTime() + 1, now.getTime()));
const publicCatalogue = (r: CatalogueRow) => ({
  id: r.id,
  code: r.code,
  name: r.name,
});
const publicMess = (r: MessRow) => ({
  ...publicCatalogue(r),
  hostelId: r.hostelId,
  timezone: r.timezone,
});
const adminCatalogue = (r: CatalogueRow) => ({
  ...publicCatalogue(r),
  active: r.active,
  editToken: token(r.updatedAt),
});
const adminMess = (r: MessRow) => ({
  ...publicMess(r),
  active: r.active,
  editToken: token(r.updatedAt),
});
const menuDto = (r: MenuRow) => ({
  id: r.id,
  messId: r.messId,
  version: r.version,
  title: r.title,
  startsOn: r.startsOn.toISOString().slice(0, 10),
  endsOn: r.endsOn.toISOString().slice(0, 10),
  status: r.status,
  editToken: token(r.updatedAt),
});
const nutritionDto = (r: NutritionRow) => ({
  id: r.id,
  foodItemId: r.foodItemId,
  revision: r.revision,
  name: r.name,
  caloriesKcal: r.caloriesKcal?.toNumber() ?? null,
  portionDescription: r.portionDescription,
  portionQuantity: r.portionQuantity.toNumber(),
  portionUnit: r.portionUnit,
  estimated: r.estimated,
  source: r.source,
  sourceUpdatedAt: r.sourceUpdatedAt?.toISOString() ?? null,
  notes: r.notes,
});
const after = (query: MenuPageQuery) =>
  query.cursor ? { id: { gt: query.cursor } } : {};
function page<T extends { id: string }, R>(
  rows: T[],
  limit: number,
  map: (r: T) => R,
) {
  const items = rows.slice(0, limit);
  return {
    items: items.map(map),
    nextCursor: rows.length > limit ? items.at(-1)!.id : null,
  };
}
const dateOnly = (value: string) => {
  if (!menuDateValid(value)) throw new MenuError('INVALID_MENU_DATE');
  return new Date(value + 'T00:00:00.000Z');
};
function localToday(now: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return get('year') + '-' + get('month') + '-' + get('day');
}
function match(updatedAt: Date, supplied: string) {
  if (token(updatedAt) !== supplied) throw new MenuError('STALE_UPDATE');
}
function editable(menu: MenuRow) {
  if (menu.status !== 'DRAFT') throw new MenuError('MENU_IMMUTABLE');
}

export class MenuService {
  constructor(
    private readonly db: PrismaClient,
    private readonly now = () => new Date(),
  ) {}
  private async run<T>(
    context: AuthContext,
    role: 'STUDENT' | 'ADMIN',
    work: (tx: Tx, now: Date) => Promise<T>,
  ): Promise<T> {
    if (context.role !== role) throw new AuthError('FORBIDDEN');
    try {
      return await this.db.$transaction(
        async (tx) => {
          await this.lock(tx, 'User', context.userId);
          const now = this.now();
          const session = await tx.authSession.findFirst({
            where: {
              id: context.sessionId,
              userId: context.userId,
              revokedAt: null,
              expiresAt: { gt: now },
              user: { role, status: 'ACTIVE' },
            },
            select: { id: true },
          });
          if (!session) throw new AuthError('UNAUTHENTICATED');
          return work(tx, now);
        },
        { timeout: 10000 },
      );
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        ['P2002', 'P2003', 'P2025', 'P2034', 'P2039'].includes(
          String(error.code),
        )
      )
        throw new MenuError('MENU_CONFLICT');
      throw error;
    }
  }
  preferences<T>(
    context: AuthContext,
    work: (tx: Tx, userId: string, now: Date) => Promise<T>,
  ) {
    return this.run(context, 'STUDENT', (tx, now) =>
      work(tx, context.userId, now),
    );
  }
  private lock(
    tx: Tx,
    table: 'User' | 'Hostel' | 'Mess' | 'FoodItem' | 'MenuVersion',
    id: string,
    share = false,
  ) {
    // Table identifiers come only from this internal allowlist; identifiers/values are never client SQL.
    return tx.$queryRawUnsafe(
      'SELECT id FROM "' +
        table +
        '" WHERE id = $1::uuid FOR ' +
        (share ? 'SHARE' : 'UPDATE'),
      id,
    );
  }
  private async mess(tx: Tx, id: string, active: boolean, write = false) {
    const reference = await tx.mess.findUnique({ where: { id } });
    if (!reference) throw new MenuError('MESS_NOT_FOUND');
    await this.lock(tx, 'Hostel', reference.hostelId, true);
    await this.lock(tx, 'Mess', id, !write);
    const mess = await tx.mess.findUniqueOrThrow({
      where: { id },
      include: { hostel: true },
    });
    if (active && (!mess.active || !mess.hostel.active))
      throw new MenuError('INACTIVE_CATALOGUE');
    return mess;
  }
  private async menu(tx: Tx, id: string, active = true) {
    const reference = await tx.menuVersion.findUnique({ where: { id } });
    if (!reference) throw new MenuError('MENU_NOT_FOUND');
    await this.mess(tx, reference.messId, active, true);
    await this.lock(tx, 'MenuVersion', id);
    return tx.menuVersion.findUniqueOrThrow({ where: { id } });
  }
  private audit(
    tx: Tx,
    context: AuthContext,
    requestId: string,
    action: 'CREATE' | 'UPDATE' | 'PUBLISH' | 'ARCHIVE' | 'NUTRITION_REVISION',
    targetType: 'HOSTEL' | 'MESS' | 'FOOD' | 'MENU' | 'NUTRITION',
    targetId: string,
    reasonCode: string,
  ) {
    return tx.adminAuditEvent.create({
      data: {
        actorId: context.userId,
        requestId,
        action,
        targetType,
        targetId,
        reasonCode,
      },
    });
  }
  hostels(context: AuthContext, query: MenuPageQuery, admin = false) {
    return this.run(context, admin ? 'ADMIN' : 'STUDENT', async (tx) =>
      page(
        await tx.hostel.findMany({
          where: { ...after(query), ...(admin ? {} : { active: true }) },
          orderBy: { id: 'asc' },
          take: query.limit + 1,
        }),
        query.limit,
        admin ? adminCatalogue : publicCatalogue,
      ),
    );
  }
  messes(
    context: AuthContext,
    query: MenuPageQuery,
    hostelId?: string,
    admin = false,
  ) {
    return this.run(context, admin ? 'ADMIN' : 'STUDENT', async (tx) => {
      if (
        hostelId &&
        !(await tx.hostel.findFirst({
          where: { id: hostelId, ...(admin ? {} : { active: true }) },
        }))
      )
        throw new MenuError('HOSTEL_NOT_FOUND');
      return page(
        await tx.mess.findMany({
          where: {
            ...after(query),
            ...(hostelId ? { hostelId } : {}),
            ...(admin ? {} : { active: true, hostel: { active: true } }),
          },
          orderBy: { id: 'asc' },
          take: query.limit + 1,
        }),
        query.limit,
        admin ? adminMess : publicMess,
      );
    });
  }
  selection(context: AuthContext) {
    return this.run(context, 'STUDENT', async (tx) => {
      const profile = await tx.userProfile.findUnique({
        where: { userId: context.userId },
        select: { currentMess: { include: { hostel: true } } },
      });
      const mess = profile?.currentMess;
      return {
        mess: mess ? publicMess(mess) : null,
        available: !!mess?.active && !!mess.hostel.active,
      };
    });
  }
  selectMess(context: AuthContext, messId: string) {
    return this.run(context, 'STUDENT', async (tx) => {
      const mess = await this.mess(tx, messId, true);
      await tx.userProfile.upsert({
        where: { userId: context.userId },
        create: { userId: context.userId, currentMessId: mess.id },
        update: { currentMessId: mess.id },
      });
      return { mess: publicMess(mess), available: true };
    });
  }
  published(context: AuthContext, messId: string, date?: string) {
    return this.run(context, 'STUDENT', async (tx, now) => {
      const mess = await this.mess(tx, messId, true);
      const day = date ?? localToday(now, mess.timezone);
      const dateValue = dateOnly(day);
      const record = await tx.menuDay.findFirst({
        where: {
          date: dateValue,
          menu: {
            messId,
            status: 'PUBLISHED',
            startsOn: { lte: dateValue },
            endsOn: { gte: dateValue },
          },
        },
        include: {
          items: {
            include: { nutrition: true },
            orderBy: { position: 'asc' },
            take: 401,
          },
        },
      });
      if (!record) throw new MenuError('MENU_NOT_PUBLISHED');
      if (
        record.items.length > 400 ||
        menuMealPeriods.some(
          (period) =>
            record.items.filter((item) => item.mealPeriod === period).length >
            100,
        )
      )
        throw new MenuError('MENU_CAPACITY');
      return {
        messId,
        date: day,
        timezone: mess.timezone,
        periods: menuMealPeriods.map((mealPeriod) => ({
          mealPeriod,
          items: record.items
            .filter((i) => i.mealPeriod === mealPeriod)
            .map((i) => ({
              id: i.id,
              foodItemId: i.nutrition.foodItemId,
              name: i.nutrition.name,
              position: i.position,
              portionDescription: i.nutrition.portionDescription,
              portionQuantity: i.nutrition.portionQuantity.toNumber(),
              portionUnit: i.nutrition.portionUnit,
              caloriesKcal: i.nutrition.caloriesKcal?.toNumber() ?? null,
              energyUnit: 'KCAL' as const,
              estimated: i.nutrition.estimated,
              source: i.nutrition.source,
              sourceUpdatedAt:
                i.nutrition.sourceUpdatedAt?.toISOString() ?? null,
              nutritionStatus: nutritionAvailability(
                i.nutrition.caloriesKcal?.toNumber() ?? null,
              ),
            })),
        })),
      };
    });
  }
  createHostel(
    context: AuthContext,
    input: CatalogueCreate,
    requestId: string,
  ) {
    return this.run(context, 'ADMIN', async (tx) => {
      const row = await tx.hostel.create({
        data: { code: input.code, name: input.name },
      });
      await this.audit(
        tx,
        context,
        requestId,
        'CREATE',
        'HOSTEL',
        row.id,
        'HOSTEL_CREATED',
      );
      return adminCatalogue(row);
    });
  }
  createMess(context: AuthContext, input: MessCreate, requestId: string) {
    return this.run(context, 'ADMIN', async (tx) => {
      await this.lock(tx, 'Hostel', input.hostelId, true);
      const hostel = await tx.hostel.findUnique({
        where: { id: input.hostelId },
      });
      if (!hostel) throw new MenuError('HOSTEL_NOT_FOUND');
      if (!hostel.active) throw new MenuError('INACTIVE_CATALOGUE');
      const zones = isIanaTimezone(input.timezone)
        ? await tx.$queryRawUnsafe<unknown[]>(
            'SELECT name FROM pg_timezone_names WHERE name=$1',
            input.timezone,
          )
        : [];
      if (!zones.length) throw new MenuError('INVALID_TIMEZONE');
      const row = await tx.mess.create({
        data: {
          hostelId: hostel.id,
          code: input.code,
          name: input.name,
          timezone: input.timezone,
        },
      });
      await this.audit(
        tx,
        context,
        requestId,
        'CREATE',
        'MESS',
        row.id,
        'MESS_CREATED',
      );
      return adminMess(row);
    });
  }
  createFood(context: AuthContext, input: CatalogueCreate, requestId: string) {
    return this.run(context, 'ADMIN', async (tx) => {
      const row = await tx.foodItem.create({
        data: { code: input.code, name: input.name },
      });
      await this.audit(
        tx,
        context,
        requestId,
        'CREATE',
        'FOOD',
        row.id,
        'FOOD_ITEM_CREATED',
      );
      return adminCatalogue(row);
    });
  }
  editCatalogue(
    context: AuthContext,
    kind: CatalogueKind,
    id: string,
    input: CatalogueUpdate,
    expected: string,
    requestId: string,
  ) {
    return this.run(context, 'ADMIN', async (tx, now) => {
      if (kind === 'mess') await this.mess(tx, id, false, true);
      else await this.lock(tx, kind === 'hostel' ? 'Hostel' : 'FoodItem', id);
      const row =
        kind === 'hostel'
          ? await tx.hostel.findUnique({ where: { id } })
          : kind === 'mess'
            ? await tx.mess.findUnique({ where: { id } })
            : await tx.foodItem.findUnique({ where: { id } });
      if (!row)
        throw new MenuError(
          kind === 'hostel'
            ? 'HOSTEL_NOT_FOUND'
            : kind === 'mess'
              ? 'MESS_NOT_FOUND'
              : 'FOOD_NOT_FOUND',
        );
      match(row.updatedAt, expected);
      const data = {
        name: input.name ?? row.name,
        active: input.active ?? row.active,
        updatedAt: nextStamp(row.updatedAt, now),
      };
      const result =
        kind === 'hostel'
          ? adminCatalogue(await tx.hostel.update({ where: { id }, data }))
          : kind === 'mess'
            ? adminMess(await tx.mess.update({ where: { id }, data }))
            : adminCatalogue(await tx.foodItem.update({ where: { id }, data }));
      await this.audit(
        tx,
        context,
        requestId,
        'UPDATE',
        kind === 'hostel' ? 'HOSTEL' : kind === 'mess' ? 'MESS' : 'FOOD',
        id,
        'CATALOGUE_UPDATED',
      );
      return result;
    });
  }
  foods(context: AuthContext, query: MenuPageQuery) {
    return this.run(context, 'ADMIN', async (tx) =>
      page(
        await tx.foodItem.findMany({
          where: after(query),
          orderBy: { id: 'asc' },
          take: query.limit + 1,
        }),
        query.limit,
        adminCatalogue,
      ),
    );
  }
  nutrition(context: AuthContext, foodId: string, query: MenuPageQuery) {
    return this.run(context, 'ADMIN', async (tx) => {
      if (!(await tx.foodItem.findUnique({ where: { id: foodId } })))
        throw new MenuError('FOOD_NOT_FOUND');
      return page(
        await tx.foodNutritionRevision.findMany({
          where: { foodItemId: foodId, ...after(query) },
          orderBy: { id: 'asc' },
          take: query.limit + 1,
        }),
        query.limit,
        nutritionDto,
      );
    });
  }
  createNutrition(
    context: AuthContext,
    foodId: string,
    input: NutritionCreate,
    expected: string,
    requestId: string,
  ) {
    return this.run(context, 'ADMIN', async (tx, now) => {
      await this.lock(tx, 'FoodItem', foodId);
      const food = await tx.foodItem.findUnique({ where: { id: foodId } });
      if (!food) throw new MenuError('FOOD_NOT_FOUND');
      if (!food.active) throw new MenuError('INACTIVE_CATALOGUE');
      match(food.updatedAt, expected);
      const latest = await tx.foodNutritionRevision.findFirst({
        where: { foodItemId: foodId },
        orderBy: { revision: 'desc' },
      });
      const revision = await tx.foodNutritionRevision.create({
        data: {
          foodItemId: foodId,
          revision: (latest?.revision ?? 0) + 1,
          name: input.name,
          caloriesKcal: input.caloriesKcal,
          portionDescription: input.portionDescription,
          portionQuantity: input.portionQuantity,
          portionUnit: input.portionUnit,
          estimated: input.estimated,
          source: input.source,
          sourceUpdatedAt: input.sourceUpdatedAt
            ? new Date(input.sourceUpdatedAt)
            : null,
          notes: input.notes,
        },
      });
      const updated = await tx.foodItem.update({
        where: { id: foodId },
        data: { updatedAt: nextStamp(food.updatedAt, now) },
      });
      await this.audit(
        tx,
        context,
        requestId,
        'NUTRITION_REVISION',
        'NUTRITION',
        revision.id,
        'NUTRITION_REVISION_CREATED',
      );
      return {
        nutrition: nutritionDto(revision),
        foodEditToken: token(updated.updatedAt),
      };
    });
  }
  menus(
    context: AuthContext,
    query: MenuPageQuery & {
      messId?: string | undefined;
      status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | undefined;
    },
  ) {
    return this.run(context, 'ADMIN', async (tx) =>
      page(
        await tx.menuVersion.findMany({
          where: {
            ...after(query),
            ...(query.messId ? { messId: query.messId } : {}),
            ...(query.status ? { status: query.status } : {}),
          },
          orderBy: { id: 'asc' },
          take: query.limit + 1,
        }),
        query.limit,
        menuDto,
      ),
    );
  }
  menuDetail(context: AuthContext, id: string) {
    return this.run(context, 'ADMIN', async (tx) => {
      const row = await tx.menuVersion.findUnique({ where: { id } });
      if (!row) throw new MenuError('MENU_NOT_FOUND');
      return menuDto(row);
    });
  }
  createMenu(context: AuthContext, input: MenuCreate, requestId: string) {
    return this.run(context, 'ADMIN', async (tx) => {
      await this.mess(tx, input.messId, true, true);
      const startsOn = dateOnly(input.startsOn),
        endsOn = dateOnly(input.endsOn);
      if (endsOn < startsOn) throw new MenuError('INVALID_MENU_DATE');
      const latest = await tx.menuVersion.findFirst({
        where: { messId: input.messId },
        orderBy: { version: 'desc' },
      });
      const row = await tx.menuVersion.create({
        data: {
          messId: input.messId,
          version: (latest?.version ?? 0) + 1,
          title: input.title,
          startsOn,
          endsOn,
        },
      });
      await this.audit(
        tx,
        context,
        requestId,
        'CREATE',
        'MENU',
        row.id,
        'MENU_CREATED',
      );
      return menuDto(row);
    });
  }
  editMenu(
    context: AuthContext,
    id: string,
    input: MenuUpdate,
    expected: string,
    requestId: string,
  ) {
    return this.run(context, 'ADMIN', async (tx, now) => {
      const row = await this.menu(tx, id);
      editable(row);
      match(row.updatedAt, expected);
      const startsOn = input.startsOn ? dateOnly(input.startsOn) : row.startsOn,
        endsOn = input.endsOn ? dateOnly(input.endsOn) : row.endsOn;
      if (
        endsOn < startsOn ||
        (await tx.menuDay.count({
          where: {
            menuId: id,
            OR: [{ date: { lt: startsOn } }, { date: { gt: endsOn } }],
          },
        }))
      )
        throw new MenuError('INVALID_MENU_DATE');
      const updated = await tx.menuVersion.update({
        where: { id },
        data: {
          title: input.title ?? row.title,
          startsOn,
          endsOn,
          updatedAt: nextStamp(row.updatedAt, now),
        },
      });
      await this.audit(
        tx,
        context,
        requestId,
        'UPDATE',
        'MENU',
        id,
        'MENU_UPDATED',
      );
      return menuDto(updated);
    });
  }
  days(context: AuthContext, id: string, query: MenuPageQuery) {
    return this.run(context, 'ADMIN', async (tx) => {
      if (!(await tx.menuVersion.findUnique({ where: { id } })))
        throw new MenuError('MENU_NOT_FOUND');
      return page(
        await tx.menuDay.findMany({
          where: { menuId: id, ...after(query) },
          orderBy: { id: 'asc' },
          take: query.limit + 1,
        }),
        query.limit,
        (r) => ({
          id: r.id,
          menuId: r.menuId,
          date: r.date.toISOString().slice(0, 10),
        }),
      );
    });
  }
  items(context: AuthContext, id: string, query: MenuPageQuery) {
    return this.run(context, 'ADMIN', async (tx) => {
      if (!(await tx.menuDay.findUnique({ where: { id } })))
        throw new MenuError('MENU_NOT_FOUND');
      return page(
        await tx.menuItem.findMany({
          where: { menuDayId: id, ...after(query) },
          include: { nutrition: true },
          orderBy: { id: 'asc' },
          take: query.limit + 1,
        }),
        query.limit,
        (r) => ({
          id: r.id,
          menuDayId: r.menuDayId,
          nutrition: nutritionDto(r.nutrition),
          mealPeriod: r.mealPeriod,
          position: r.position,
          nutritionRevisionId: r.nutritionRevisionId,
        }),
      );
    });
  }
  addDay(
    context: AuthContext,
    id: string,
    date: string,
    expected: string,
    requestId: string,
  ) {
    return this.run(context, 'ADMIN', async (tx, now) => {
      const menu = await this.menu(tx, id);
      editable(menu);
      match(menu.updatedAt, expected);
      const day = dateOnly(date);
      if (day < menu.startsOn || day > menu.endsOn)
        throw new MenuError('INVALID_MENU_DATE');
      if ((await tx.menuDay.count({ where: { menuId: id } })) >= 366)
        throw new MenuError('MENU_CAPACITY');
      const row = await tx.menuDay.create({ data: { menuId: id, date: day } });
      const updated = await tx.menuVersion.update({
        where: { id },
        data: { updatedAt: nextStamp(menu.updatedAt, now) },
      });
      await this.audit(
        tx,
        context,
        requestId,
        'UPDATE',
        'MENU',
        id,
        'MENU_DAY_CREATED',
      );
      return { id: row.id, menuId: id, editToken: token(updated.updatedAt) };
    });
  }
  private async validNutrition(tx: Tx, id: string) {
    const revision = await tx.foodNutritionRevision.findUnique({
      where: { id },
    });
    if (!revision) throw new MenuError('NUTRITION_NOT_FOUND');
    await this.lock(tx, 'FoodItem', revision.foodItemId, true);
    const food = await tx.foodItem.findUniqueOrThrow({
      where: { id: revision.foodItemId },
    });
    if (!food.active) throw new MenuError('INACTIVE_CATALOGUE');
    return revision;
  }
  addItem(
    context: AuthContext,
    dayId: string,
    input: MenuItemCreate,
    expected: string,
    requestId: string,
  ) {
    return this.run(context, 'ADMIN', async (tx, now) => {
      const day = await tx.menuDay.findUnique({ where: { id: dayId } });
      if (!day) throw new MenuError('MENU_NOT_FOUND');
      const menu = await this.menu(tx, day.menuId);
      editable(menu);
      match(menu.updatedAt, expected);
      await this.validNutrition(tx, input.nutritionRevisionId);
      if (
        (await tx.menuItem.count({
          where: { menuDayId: dayId, mealPeriod: input.mealPeriod },
        })) >= 100
      )
        throw new MenuError('MENU_CAPACITY');
      const row = await tx.menuItem.create({
        data: {
          menuDayId: dayId,
          mealPeriod: input.mealPeriod,
          nutritionRevisionId: input.nutritionRevisionId,
          position: input.position,
        },
      });
      const updated = await tx.menuVersion.update({
        where: { id: menu.id },
        data: { updatedAt: nextStamp(menu.updatedAt, now) },
      });
      await this.audit(
        tx,
        context,
        requestId,
        'UPDATE',
        'MENU',
        menu.id,
        'MENU_ITEM_CREATED',
      );
      return {
        id: row.id,
        menuId: menu.id,
        editToken: token(updated.updatedAt),
      };
    });
  }
  editItem(
    context: AuthContext,
    id: string,
    input: MenuItemUpdate,
    expected: string,
    requestId: string,
  ) {
    return this.run(context, 'ADMIN', async (tx, now) => {
      const item = await tx.menuItem.findUnique({
        where: { id },
        include: { day: true },
      });
      if (!item) throw new MenuError('MENU_NOT_FOUND');
      const menu = await this.menu(tx, item.day.menuId);
      editable(menu);
      match(menu.updatedAt, expected);
      // Refetch after parent lock so current values cannot come from a stale read.
      const current = await tx.menuItem.findUniqueOrThrow({ where: { id } });
      const mealPeriod = input.mealPeriod ?? current.mealPeriod;
      const nutritionRevisionId =
        input.nutritionRevisionId ?? current.nutritionRevisionId;
      await this.validNutrition(tx, nutritionRevisionId);
      if (
        mealPeriod !== current.mealPeriod &&
        (await tx.menuItem.count({
          where: { menuDayId: current.menuDayId, mealPeriod },
        })) >= 100
      )
        throw new MenuError('MENU_CAPACITY');
      await tx.menuItem.update({
        where: { id },
        data: {
          mealPeriod,
          nutritionRevisionId,
          position: input.position ?? current.position,
        },
      });
      const updated = await tx.menuVersion.update({
        where: { id: menu.id },
        data: { updatedAt: nextStamp(menu.updatedAt, now) },
      });
      await this.audit(
        tx,
        context,
        requestId,
        'UPDATE',
        'MENU',
        menu.id,
        'MENU_ITEM_UPDATED',
      );
      return { id, menuId: menu.id, editToken: token(updated.updatedAt) };
    });
  }
  transition(
    context: AuthContext,
    id: string,
    to: 'PUBLISHED' | 'ARCHIVED',
    expected: string,
    key: string,
    requestId: string,
  ) {
    return this.run(context, 'ADMIN', async (tx, now) => {
      const operation = to === 'PUBLISHED' ? 'menu.publish' : 'menu.archive';
      const fingerprint = createHash('sha256')
        .update(JSON.stringify({ id, to, expected }))
        .digest('hex');
      const prior = await tx.idempotencyRecord.findUnique({
        where: {
          actorId_operation_key: { actorId: context.userId, operation, key },
        },
      });
      if (prior) {
        if (prior.requestFingerprint !== fingerprint)
          throw new MenuError('IDEMPOTENCY_CONFLICT');
        if (prior.expiresAt <= now) throw new MenuError('IDEMPOTENCY_EXPIRED');
        if (prior.status !== 'COMPLETED' || prior.resultId !== id)
          throw new MenuError('MENU_CONFLICT');
        return { menuId: id, status: to };
      }
      const menu = await this.menu(tx, id, to === 'PUBLISHED');
      match(menu.updatedAt, expected);
      if (!menuTransitionAllowed(menu.status, to))
        throw new MenuError('INVALID_LIFECYCLE_TRANSITION');
      if (to === 'PUBLISHED') {
        if (
          !(await tx.menuDay.count({ where: { menuId: id } })) ||
          (await tx.menuDay.count({
            where: { menuId: id, items: { none: {} } },
          }))
        )
          throw new MenuError('INCOMPLETE_MENU');
        if (
          await tx.menuVersion.count({
            where: {
              messId: menu.messId,
              status: 'PUBLISHED',
              startsOn: { lte: menu.endsOn },
              endsOn: { gte: menu.startsOn },
            },
          })
        )
          throw new MenuError('MENU_CONFLICT');
      }
      await tx.menuVersion.update({
        where: { id },
        data: {
          status: to,
          ...(to === 'PUBLISHED'
            ? { publishedAt: now }
            : {
                archivedAt: new Date(
                  Math.max(now.getTime(), menu.publishedAt!.getTime()),
                ),
              }),
          updatedAt: nextStamp(menu.updatedAt, now),
        },
      });
      await this.audit(
        tx,
        context,
        requestId,
        to === 'PUBLISHED' ? 'PUBLISH' : 'ARCHIVE',
        'MENU',
        id,
        to === 'PUBLISHED' ? 'MENU_PUBLISHED' : 'MENU_ARCHIVED',
      );
      await tx.idempotencyRecord.create({
        data: {
          actorId: context.userId,
          operation,
          key,
          requestFingerprint: fingerprint,
          status: 'COMPLETED',
          resultType: 'MENU',
          resultId: id,
          createdAt: now,
          expiresAt: new Date(now.getTime() + 86400000),
        },
      });
      return { menuId: id, status: to };
    });
  }
  audits(
    context: AuthContext,
    query: MenuPageQuery & {
      targetType?:
        'HOSTEL' | 'MESS' | 'MENU' | 'NUTRITION' | 'FOOD' | undefined;
      targetId?: string | undefined;
    },
  ) {
    return this.run(context, 'ADMIN', async (tx) =>
      page(
        await tx.adminAuditEvent.findMany({
          where: {
            ...(query.targetType ? { targetType: query.targetType } : {}),
            ...(query.targetId ? { targetId: query.targetId } : {}),
          },
          ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: query.limit + 1,
        }),
        query.limit,
        (r) => ({
          id: r.id,
          actorId: r.actorId,
          action: r.action,
          targetType: r.targetType,
          targetId: r.targetId,
          requestId: r.requestId,
          reasonCode: r.reasonCode,
          createdAt: r.createdAt.toISOString(),
        }),
      ),
    );
  }
}
