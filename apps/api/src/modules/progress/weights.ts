import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@hostelfit/db';
import type {
  weightCreate,
  weightPatch,
  weightListQuery,
} from '@hostelfit/contracts';
import type { z } from 'zod';
import { mealLocalDate, isIanaTimezone } from '@hostelfit/domain';
import type { AuthContext } from '../auth/service.js';
import { studentTransaction } from '../auth/student-transaction.js';
import { ProgressError } from './errors.js';
type Tx = Prisma.TransactionClient;
type Entry = NonNullable<Awaited<ReturnType<Tx['weightEntry']['findFirst']>>>;
function dto(r: Entry) {
  return {
    id: r.id,
    weightKg: r.weightKg.toFixed(3),
    measuredAt: r.measuredAt.toISOString(),
    localDate: r.localDate.toISOString().slice(0, 10),
    timezone: r.timezone,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
async function owned(tx: Tx, userId: string, id: string) {
  const row = await tx.weightEntry.findFirst({ where: { userId, id } });
  if (!row) throw new ProgressError('WEIGHT_NOT_FOUND');
  return row;
}
function measurement(time: string, timezone: string, now: Date) {
  const measuredAt = new Date(time);
  if (measuredAt > now) throw new ProgressError('INVALID_WEIGHT_INPUT');
  const day = mealLocalDate(measuredAt, timezone).padStart(10, '0');
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || day.startsWith('0000'))
    throw new ProgressError('INVALID_WEIGHT_INPUT');
  return { measuredAt, timezone, localDate: new Date(day + 'T00:00:00Z') };
}
export class WeightService {
  constructor(
    private db: PrismaClient,
    private clock: () => Date,
  ) {}
  private async write<T>(
    ctx: AuthContext,
    fn: (tx: Tx, now: Date) => Promise<T>,
  ) {
    try {
      return await studentTransaction(this.db, ctx, this.clock, true, fn);
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2002'
      )
        throw new ProgressError('WEIGHT_CONFLICT');
      throw error;
    }
  }
  create(ctx: AuthContext, data: z.infer<typeof weightCreate>, key: string) {
    const userId = ctx.userId;
    const weightKg = Number(data.weightKg).toFixed(3);
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([weightKg, data.measuredAt]))
      .digest('hex');
    const operation = 'weight.create';
    return this.write(ctx, async (tx, now) => {
      const prior = await tx.idempotencyRecord.findUnique({
        where: { actorId_operation_key: { actorId: userId, operation, key } },
      });
      if (prior) {
        if (prior.requestFingerprint !== fingerprint)
          throw new ProgressError('IDEMPOTENCY_CONFLICT');
        if (prior.expiresAt <= now)
          throw new ProgressError('IDEMPOTENCY_EXPIRED');
        const row =
          prior.resultType === 'WEIGHT' && prior.resultId
            ? await tx.weightEntry.findFirst({
                where: { userId, id: prior.resultId },
              })
            : null;
        if (!row) throw new ProgressError('IDEMPOTENCY_RESULT_DELETED');
        return dto(row);
      }
      const profile = await tx.userProfile.findUnique({
        where: { userId },
        select: { timezone: true },
      });
      if (!profile || !isIanaTimezone(profile.timezone))
        throw new ProgressError('PROFILE_TIMEZONE_REQUIRED');
      const row = await tx.weightEntry.create({
        data: {
          userId,
          weightKg,
          ...measurement(data.measuredAt, profile.timezone, now),
          createdAt: now,
          updatedAt: now,
        },
      });
      await tx.idempotencyRecord.create({
        data: {
          actorId: userId,
          operation,
          key,
          requestFingerprint: fingerprint,
          resultType: 'WEIGHT',
          resultId: row.id,
          status: 'COMPLETED',
          createdAt: now,
          expiresAt: new Date(now.getTime() + 86400000),
        },
      });
      return dto(row);
    });
  }
  detail(ctx: AuthContext, id: string) {
    return studentTransaction(this.db, ctx, this.clock, false, async (tx) =>
      dto(await owned(tx, ctx.userId, id)),
    );
  }
  list(ctx: AuthContext, q: z.infer<typeof weightListQuery>) {
    return studentTransaction(this.db, ctx, this.clock, false, async (tx) => {
      const [instant, id] = q.cursor?.split('|') ?? [];
      const rows = await tx.weightEntry.findMany({
        where: {
          userId: ctx.userId,
          localDate: { gte: new Date(q.from), lte: new Date(q.to) },
          ...(instant && id
            ? {
                OR: [
                  { measuredAt: { gt: new Date(instant) } },
                  { measuredAt: new Date(instant), id: { gt: id } },
                ],
              }
            : {}),
        },
        orderBy: [{ measuredAt: 'asc' }, { id: 'asc' }],
        take: q.limit + 1,
      });
      const items = rows.slice(0, q.limit).map(dto),
        last = items.at(-1);
      return {
        items,
        nextCursor:
          last && rows.length > q.limit
            ? last.measuredAt + '|' + last.id
            : null,
      };
    });
  }
  edit(
    ctx: AuthContext,
    id: string,
    version: string,
    data: z.infer<typeof weightPatch>,
  ) {
    return this.write(ctx, async (tx, now) => {
      const row = await owned(tx, ctx.userId, id);
      if (row.updatedAt.toISOString() !== version)
        throw new ProgressError('WEIGHT_CONFLICT');
      return dto(
        await tx.weightEntry.update({
          where: { id, userId: ctx.userId },
          data: {
            ...(data.weightKg !== undefined ? { weightKg: data.weightKg } : {}),
            ...(data.measuredAt
              ? measurement(data.measuredAt, row.timezone, now)
              : {}),
            updatedAt: new Date(
              Math.max(now.getTime(), row.updatedAt.getTime() + 1),
            ),
          },
        }),
      );
    });
  }
  delete(ctx: AuthContext, id: string, version: string) {
    return this.write(ctx, async (tx) => {
      const row = await owned(tx, ctx.userId, id);
      if (row.updatedAt.toISOString() !== version)
        throw new ProgressError('WEIGHT_CONFLICT');
      await tx.weightEntry.delete({ where: { id, userId: ctx.userId } });
    });
  }
}
