import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@hostelfit/db';
import {
  workoutCreateRequestSchema,
  workoutListQuerySchema,
  type WorkoutCreateRequest,
  type WorkoutListQuery,
  type ActivityListQuery,
} from '@hostelfit/contracts';
import {
  StandardMetExpenditureEstimator,
  WorkoutEstimationError,
  workoutEstimateNotice,
  workoutEstimatorName,
  mealLocalDate,
  mealDateAllowed,
  isIanaTimezone,
  calorieCents,
  intakeSummary,
} from '@hostelfit/domain';
import type { AuthContext } from '../auth/service.js';
import { AuthError } from '../auth/errors.js';
import { WorkoutError } from './errors.js';
type Tx = Prisma.TransactionClient;
type Workout = NonNullable<
  Awaited<ReturnType<Tx['workoutRecord']['findUnique']>>
>;
const dateValue = (date: string) => new Date(date + 'T00:00:00.000Z');
function dto(row: Workout) {
  return {
    id: row.id,
    activity: {
      id: row.activityDefinitionId,
      name: row.activityNameSnapshot,
      code: row.activityCodeSnapshot,
    },
    durationMinutes: row.durationMinutes.toFixed(2),
    occurredAt: row.occurredAt.toISOString(),
    localDate: row.localDate.toISOString().slice(0, 10),
    timezone: row.timezone,
    createdAt: row.createdAt.toISOString(),
    estimatedCaloriesBurned: row.expenditureKcalSnapshot?.toFixed(2) ?? null,
    energyUnit: 'KCAL' as const,
    estimated: true as const,
    estimatorName: row.estimatorName,
    estimatorVersion: row.estimatorVersion,
    assumptionsVersion: row.assumptionsVersion,
    calculationWeightKg: row.weightKgSnapshot?.toFixed(3) ?? null,
    met: row.metSnapshot?.toFixed(2) ?? null,
    source: row.sourceSnapshot,
    sourceCode: row.sourceCodeSnapshot,
    notice:
      row.estimatorName === workoutEstimatorName
        ? workoutEstimateNotice
        : 'Legacy stored estimate; coefficient/provenance may be unavailable. Not total daily energy expenditure.',
  };
}
export class WorkoutService {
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
        throw new WorkoutError('WORKOUT_CONFLICT');
      throw error;
    }
  }

  activities(context: AuthContext, query: ActivityListQuery) {
    return this.run(context, async (tx) => {
      const rows = await tx.activityDefinition.findMany({
        where: {
          active: true,
          ...(query.cursor ? { id: { gt: query.cursor } } : {}),
        },
        take: query.limit + 1,
        orderBy: { id: 'asc' },
      });
      const selected = rows.slice(0, query.limit);
      return {
        items: selected.map((row) => ({
          id: row.id,
          code: row.code,
          name: row.name,
          source: row.source!,
          sourceCode: row.sourceCode!,
        })),
        nextCursor: rows.length > query.limit ? selected.at(-1)!.id : null,
      };
    });
  }
  create(context: AuthContext, input: WorkoutCreateRequest, key: string) {
    const parsed = workoutCreateRequestSchema.safeParse(input);
    if (!parsed.success) throw new WorkoutError('INVALID_WORKOUT_INPUT');
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(key))
      throw new WorkoutError('IDEMPOTENCY_KEY_REQUIRED');
    const request = parsed.data;
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          activityId: request.activityId,
          durationMinutes: String(request.durationMinutes),
          occurredAt: request.occurredAt,
        }),
      )
      .digest('hex');
    return this.run(context, async (tx, now) => {
      const previous = await tx.idempotencyRecord.findUnique({
        where: {
          actorId_operation_key: {
            actorId: context.userId,
            operation: 'workout.create',
            key,
          },
        },
      });
      if (previous) {
        if (previous.requestFingerprint !== fingerprint)
          throw new WorkoutError('IDEMPOTENCY_CONFLICT');
        if (previous.expiresAt <= now)
          throw new WorkoutError('IDEMPOTENCY_EXPIRED');
        if (
          previous.status !== 'COMPLETED' ||
          previous.resultType !== 'WORKOUT' ||
          !previous.resultId
        )
          throw new WorkoutError('WORKOUT_CONFLICT');
        const original = await tx.workoutRecord.findFirst({
          where: { id: previous.resultId, userId: context.userId },
        });
        if (!original) throw new WorkoutError('IDEMPOTENCY_RESULT_DELETED');
        return dto(original);
      }
      const profile = await tx.userProfile.findUnique({
        where: { userId: context.userId },
      });
      if (!profile?.weightKg) throw new WorkoutError('PROFILE_INCOMPLETE');
      if (!isIanaTimezone(profile.timezone))
        throw new WorkoutError('UNSUPPORTED_ESTIMATE');
      const occurredAt = new Date(request.occurredAt);
      const localDate = mealLocalDate(occurredAt, profile.timezone);
      const duration = String(request.durationMinutes);
      // occurredAt denotes start; only completed sessions can be logged.
      const endsAt =
        occurredAt.getTime() + Number(calorieCents(duration) * 600n);
      if (
        endsAt > now.getTime() ||
        !mealDateAllowed(localDate, mealLocalDate(now, profile.timezone))
      )
        throw new WorkoutError('INVALID_WORKOUT_DATE');
      await tx.$queryRaw`SELECT id FROM "ActivityDefinition" WHERE id = ${request.activityId}::uuid FOR SHARE`;
      const activity = await tx.activityDefinition.findUnique({
        where: { id: request.activityId },
      });
      if (!activity) throw new WorkoutError('ACTIVITY_NOT_FOUND');
      if (!activity.active) throw new WorkoutError('ACTIVITY_INACTIVE');
      if (
        !activity.met ||
        !activity.source?.trim() ||
        !activity.sourceCode?.trim()
      )
        throw new WorkoutError('UNSUPPORTED_ESTIMATE');
      let result;
      try {
        result = new StandardMetExpenditureEstimator().estimate({
          met: activity.met.toFixed(2),
          weightKg: profile.weightKg.toFixed(3),
          durationMinutes: duration,
        });
      } catch (error) {
        if (error instanceof WorkoutEstimationError)
          throw new WorkoutError('UNSUPPORTED_ESTIMATE');
        throw error;
      }
      const row = await tx.workoutRecord.create({
        data: {
          userId: context.userId,
          activityDefinitionId: activity.id,
          activityNameSnapshot: activity.name,
          activityCodeSnapshot: activity.code,
          metSnapshot: activity.met,
          sourceSnapshot: activity.source,
          sourceCodeSnapshot: activity.sourceCode,
          durationMinutes: duration,
          weightKgSnapshot: profile.weightKg,
          expenditureKcalSnapshot: result.estimatedCaloriesBurned,
          estimatorName: result.estimatorName,
          estimatorVersion: result.estimatorVersion,
          assumptionsVersion: result.assumptionsVersion,
          occurredAt,
          localDate: dateValue(localDate),
          timezone: profile.timezone,
          createdAt: now,
        },
      });
      await tx.idempotencyRecord.create({
        data: {
          actorId: context.userId,
          operation: 'workout.create',
          key,
          requestFingerprint: fingerprint,
          status: 'COMPLETED',
          resultType: 'WORKOUT',
          resultId: row.id,
          createdAt: now,
          expiresAt: new Date(now.getTime() + 86400000),
        },
      });
      return dto(row);
    });
  }
  detail(context: AuthContext, id: string) {
    return this.run(context, async (tx) => {
      const row = await tx.workoutRecord.findFirst({
        where: { id, userId: context.userId },
      });
      if (!row) throw new WorkoutError('WORKOUT_NOT_FOUND');
      return dto(row);
    });
  }
  list(context: AuthContext, input: WorkoutListQuery) {
    const parsed = workoutListQuerySchema.safeParse(input);
    if (!parsed.success) throw new WorkoutError('INVALID_WORKOUT_INPUT');
    const query = parsed.data;
    return this.run(context, async (tx) => {
      const [instant, id] = query.cursor?.split('|') ?? [];
      const rows = await tx.workoutRecord.findMany({
        where: {
          userId: context.userId,
          localDate: { gte: dateValue(query.from), lte: dateValue(query.to) },
          ...(query.activityId
            ? { activityDefinitionId: query.activityId }
            : {}),
          ...(instant && id
            ? {
                OR: [
                  { occurredAt: { lt: new Date(instant) } },
                  { occurredAt: new Date(instant), id: { lt: id } },
                ],
              }
            : {}),
        },
        take: query.limit + 1,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      });
      const selected = rows.slice(0, query.limit),
        last = selected.at(-1);
      return {
        items: selected.map(dto),
        nextCursor:
          rows.length > query.limit && last
            ? last.occurredAt.toISOString() + '|' + last.id
            : null,
      };
    });
  }
  delete(context: AuthContext, id: string) {
    return this.run(context, async (tx) => {
      await tx.workoutRecord.deleteMany({
        where: { id, userId: context.userId },
      });
    });
  }
  daily(context: AuthContext, date: string) {
    return this.run(context, async (tx) => {
      const result = await tx.workoutRecord.aggregate({
        where: { userId: context.userId, localDate: dateValue(date) },
        _count: { _all: true, expenditureKcalSnapshot: true },
        _sum: { expenditureKcalSnapshot: true, durationMinutes: true },
      });
      const summary = intakeSummary(
        result._sum.expenditureKcalSnapshot?.toFixed(2) ?? '0.00',
        result._count._all,
        result._count.expenditureKcalSnapshot,
      );
      return {
        localDate: date,
        hasLogs: result._count._all > 0,
        workoutCount: result._count._all,
        missingEstimateCount: summary.missingNutritionItemCount,
        calculationStatus: summary.calculationStatus,
        estimatedCaloriesBurned: summary.knownCalories,
        durationMinutes: result._sum.durationMinutes?.toFixed(2) ?? '0.00',
        energyUnit: 'KCAL' as const,
        estimated: true as const,
        notice:
          'Sum of stored logged workout estimates only; not total daily energy expenditure. New v1 estimates include resting energy during logged intervals. No calorie-balance adjustment is implied.',
      };
    });
  }
}
