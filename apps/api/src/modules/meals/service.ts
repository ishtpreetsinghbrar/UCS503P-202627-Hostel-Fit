import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@hostelfit/db';
import {
  mealCreateRequestSchema,
  mealListQuerySchema,
  type MealCreateRequest,
  type MealListQuery,
} from '@hostelfit/contracts';
import {
  calculateMealIntake,
  intakeSummary,
  mealLocalDate,
  mealDateAllowed,
  menuMealPeriods,
} from '@hostelfit/domain';
import type { AuthContext } from '../auth/service.js';
import { AuthError } from '../auth/errors.js';
import { MealError } from './errors.js';
type Tx = Prisma.TransactionClient;
type Meal = Prisma.MealRecordGetPayload<{ include: { items: true } }>;
const dateValue = (date: string) => new Date(date + 'T00:00:00.000Z');
function dto(meal: Meal) {
  return {
    id: meal.id,
    localDate: meal.localDate.toISOString().slice(0, 10),
    occurredAt: meal.occurredAt.toISOString(),
    timezone: meal.timezone,
    mealPeriod: meal.mealPeriod,
    createdAt: meal.createdAt.toISOString(),
    energyUnit: 'KCAL' as const,
    ...calculateMealIntake(
      meal.items.map((item) => item.caloriesKcalSnapshot?.toFixed(2) ?? null),
    ),
    items: meal.items.map((item) => ({
      id: item.id,
      name: item.itemNameSnapshot,
      portionDescription: item.portionDescriptionSnapshot,
      portionUnit: item.portionUnitSnapshot,
      portionQuantity: item.portionQuantitySnapshot.toFixed(3),
      quantity: item.quantity.toFixed(3),
      caloriesKcal: item.caloriesKcalSnapshot?.toFixed(2) ?? null,
      estimated: item.estimatedSnapshot,
      source: item.sourceSnapshot,
      nutritionStatus:
        item.caloriesKcalSnapshot === null
          ? ('UNAVAILABLE' as const)
          : ('AVAILABLE' as const),
    })),
  };
}
const includeItems = { items: { orderBy: { id: 'asc' as const } } };
export class MealService {
  constructor(
    private readonly db: PrismaClient,
    private readonly now = () => new Date(),
  ) {}
  private async run<T>(
    context: AuthContext,
    work: (tx: Tx, now: Date) => Promise<T>,
  ): Promise<T> {
    if (context.role !== 'STUDENT') throw new AuthError('FORBIDDEN');
    try {
      return await this.db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${context.userId}::uuid FOR UPDATE`;
          const now = this.now();
          const session = await tx.authSession.findFirst({
            where: {
              id: context.sessionId,
              userId: context.userId,
              revokedAt: null,
              expiresAt: { gt: now },
              user: { role: 'STUDENT', status: 'ACTIVE' },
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
        throw new MealError('MEAL_CONFLICT');
      throw error;
    }
  }
  create(context: AuthContext, input: MealCreateRequest, key: string) {
    const parsed = mealCreateRequestSchema.safeParse(input);
    if (!parsed.success) throw new MealError('INVALID_MEAL_INPUT');
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(key))
      throw new MealError('IDEMPOTENCY_KEY_REQUIRED');
    const request = parsed.data;
    const ids = [...request.menuItemIds].sort();
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          date: request.date,
          occurredAt: request.occurredAt,
          mealPeriod: request.mealPeriod,
          menuItemIds: ids,
        }),
      )
      .digest('hex');
    return this.run(context, async (tx, now) => {
      const previous = await tx.idempotencyRecord.findUnique({
        where: {
          actorId_operation_key: {
            actorId: context.userId,
            operation: 'meal.create',
            key,
          },
        },
      });
      if (previous) {
        if (previous.requestFingerprint !== fingerprint)
          throw new MealError('IDEMPOTENCY_CONFLICT');
        if (previous.expiresAt <= now)
          throw new MealError('IDEMPOTENCY_EXPIRED');
        if (
          previous.status !== 'COMPLETED' ||
          previous.resultType !== 'MEAL' ||
          !previous.resultId
        )
          throw new MealError('MEAL_CONFLICT');
        const meal = await tx.mealRecord.findFirst({
          where: { id: previous.resultId, userId: context.userId },
          include: includeItems,
        });
        if (!meal) throw new MealError('IDEMPOTENCY_RESULT_DELETED');
        return dto(meal);
      }
      const profile = await tx.userProfile.findUnique({
        where: { userId: context.userId },
        include: { currentMess: true },
      });
      const reference = profile?.currentMess;
      if (!reference) throw new MealError('MESS_NOT_SELECTED');
      // Same ordering as menu management; shared locks serialize against archive/deactivation.
      await tx.$queryRaw`SELECT id FROM "Hostel" WHERE id = ${reference.hostelId}::uuid FOR SHARE`;
      await tx.$queryRaw`SELECT id FROM "Mess" WHERE id = ${reference.id}::uuid FOR SHARE`;
      const mess = await tx.mess.findUniqueOrThrow({
        where: { id: reference.id },
        include: { hostel: true },
      });
      if (!mess.active || !mess.hostel.active)
        throw new MealError('INACTIVE_CATALOGUE');
      const occurredAt = new Date(request.occurredAt);
      if (
        occurredAt > now ||
        mealLocalDate(occurredAt, mess.timezone) !== request.date ||
        !mealDateAllowed(request.date, mealLocalDate(now, mess.timezone))
      )
        throw new MealError('INVALID_MEAL_DATE');
      const date = dateValue(request.date);
      const dayReference = await tx.menuDay.findFirst({
        where: {
          date,
          menu: {
            messId: mess.id,
            status: 'PUBLISHED',
            startsOn: { lte: date },
            endsOn: { gte: date },
          },
        },
      });
      if (!dayReference) throw new MealError('MENU_ITEM_MISMATCH');
      await tx.$queryRaw`SELECT id FROM "MenuVersion" WHERE id = ${dayReference.menuId}::uuid FOR SHARE`;
      const day = await tx.menuDay.findFirst({
        where: { id: dayReference.id, menu: { status: 'PUBLISHED' } },
        include: {
          items: {
            include: { nutrition: { include: { foodItem: true } } },
            take: 401,
          },
        },
      });
      if (
        !day ||
        day.items.length > 400 ||
        menuMealPeriods.some(
          (period) =>
            day.items.filter((item) => item.mealPeriod === period).length > 100,
        )
      )
        throw new MealError('MENU_ITEM_MISMATCH');
      const selected = ids.map((id) =>
        day.items.find(
          (item) => item.id === id && item.mealPeriod === request.mealPeriod,
        ),
      );
      if (selected.some((item) => !item))
        throw new MealError('MENU_ITEM_MISMATCH');
      const meal = await tx.mealRecord.create({
        data: {
          userId: context.userId,
          mealPeriod: request.mealPeriod,
          occurredAt,
          localDate: date,
          timezone: mess.timezone,
          items: {
            create: selected.map((item) => {
              const nutrition = item!.nutrition;
              return {
                menuItemId: item!.id,
                nutritionRevisionId: nutrition.id,
                itemNameSnapshot: nutrition.name,
                portionDescriptionSnapshot: nutrition.portionDescription,
                portionUnitSnapshot: nutrition.portionUnit,
                portionQuantitySnapshot: nutrition.portionQuantity,
                quantity: '1.000',
                caloriesPerPortionSnapshot: nutrition.caloriesKcal,
                caloriesKcalSnapshot: nutrition.caloriesKcal,
                estimatedSnapshot: nutrition.estimated,
                sourceSnapshot: nutrition.source,
              };
            }),
          },
        },
        include: includeItems,
      });
      const response = dto(meal);
      await tx.idempotencyRecord.create({
        data: {
          actorId: context.userId,
          operation: 'meal.create',
          key,
          requestFingerprint: fingerprint,
          status: 'COMPLETED',
          resultType: 'MEAL',
          resultId: meal.id,
          createdAt: now,
          expiresAt: new Date(now.getTime() + 86400000),
        },
      });
      return response;
    });
  }
  detail(context: AuthContext, id: string) {
    return this.run(context, async (tx) => {
      const meal = await tx.mealRecord.findFirst({
        where: { id, userId: context.userId },
        include: includeItems,
      });
      if (!meal) throw new MealError('MEAL_NOT_FOUND');
      return dto(meal);
    });
  }
  list(context: AuthContext, input: MealListQuery) {
    const parsed = mealListQuerySchema.safeParse(input);
    if (!parsed.success) throw new MealError('INVALID_MEAL_INPUT');
    const query = parsed.data;
    return this.run(context, async (tx) => {
      const [instant, id] = query.cursor?.split('|') ?? [];
      if (
        instant &&
        (!Number.isFinite(Date.parse(instant)) ||
          new Date(instant).toISOString() !== instant)
      )
        throw new MealError('INVALID_MEAL_INPUT');
      const rows = await tx.mealRecord.findMany({
        where: {
          userId: context.userId,
          localDate: { gte: dateValue(query.from), lte: dateValue(query.to) },
          ...(query.mealPeriod ? { mealPeriod: query.mealPeriod } : {}),
          ...(instant && id
            ? {
                OR: [
                  { occurredAt: { lt: new Date(instant) } },
                  { occurredAt: new Date(instant), id: { lt: id } },
                ],
              }
            : {}),
        },
        include: includeItems,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
      });
      const items = rows.slice(0, query.limit),
        last = items.at(-1);
      return {
        items: items.map(dto),
        nextCursor:
          rows.length > query.limit && last
            ? last.occurredAt.toISOString() + '|' + last.id
            : null,
      };
    });
  }
  delete(context: AuthContext, id: string) {
    return this.run(context, async (tx) => {
      // Uniform 204 for owned, missing and foreign IDs; never reveals existence.
      await tx.mealRecord.deleteMany({ where: { id, userId: context.userId } });
    });
  }
  daily(context: AuthContext, date: string) {
    return this.run(context, async (tx) => {
      const where = { userId: context.userId, localDate: dateValue(date) };
      const mealCount = await tx.mealRecord.count({ where });
      const aggregate = await tx.mealRecordItem.aggregate({
        where: { userId: context.userId, meal: where },
        _count: { _all: true, caloriesKcalSnapshot: true },
        _sum: { caloriesKcalSnapshot: true },
      });
      return {
        localDate: date,
        energyUnit: 'KCAL' as const,
        hasLogs: mealCount > 0,
        mealCount,
        ...intakeSummary(
          aggregate._sum.caloriesKcalSnapshot?.toFixed(2) ?? '0.00',
          aggregate._count._all,
          aggregate._count.caloriesKcalSnapshot,
        ),
      };
    });
  }
}
