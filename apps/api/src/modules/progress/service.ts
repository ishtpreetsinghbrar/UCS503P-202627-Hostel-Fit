import type { PrismaClient } from '@hostelfit/db';
import { calorieCents, calorieDecimal, intakeSummary } from '@hostelfit/domain';
import { dailySummaryResponse, progressResponse } from '@hostelfit/contracts';
import type { z } from 'zod';
import { readSummaryDays } from '../summary/service.js';
import { studentTransaction } from '../auth/student-transaction.js';
import type { AuthContext } from '../auth/service.js';
import { ProgressError } from './errors.js';

type Period = 'weekly' | 'monthly';
function bounds(date: string, period: Period) {
  const start = new Date(date),
    end = new Date(date);
  if (period === 'weekly') {
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    end.setTime(+start + 6 * 86400000);
  } else {
    start.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
  }
  const iso = (d: Date) => d.toISOString().split('T')[0]!;
  const from = iso(start),
    to = iso(end);
  if (!/^\d{4}-/.test(to) || from.startsWith('0000'))
    throw new ProgressError('INVALID_WEIGHT_INPUT');
  return { from, to };
}
type Observation = {
  id: string;
  kg: string;
  measuredAt: Date;
  day: string;
  timezone: string;
  n: number;
  minimum: string;
  maximum: string;
};
function point(r: Observation) {
  return {
    id: r.id,
    measuredAt: r.measuredAt.toISOString(),
    weightKg: r.kg,
    timezone: r.timezone,
    localDate: r.day,
  };
}
function weightChange(first: string, last: string) {
  // NUMERIC(7,3) in grams: all intermediate integer products fit in 53 bits.
  const grams = (v: string) => Number(v.replace('.', ''));
  const start = grams(first),
    delta = grams(last) - start;
  const percent =
    Math.sign(delta) * Math.round((Math.abs(delta) * 10000) / start);
  return {
    changeKg: (delta / 1000).toFixed(3),
    absoluteChangeKg: (Math.abs(delta) / 1000).toFixed(3),
    percentageChange: (percent / 100).toFixed(2),
  };
}
export class ProgressService {
  constructor(
    private db: PrismaClient,
    private clock: () => Date,
  ) {}
  range(ctx: AuthContext, period: Period, date: string) {
    const { from, to } = bounds(date, period);
    const id = ctx.userId;
    return studentTransaction(
      this.db,
      ctx,
      this.clock,
      false,
      async (tx, now) => {
        const summaries = (await readSummaryDays(tx, id, from, to, now)).map(
          (day) => dailySummaryResponse.parse(day),
        );
        const weights = await tx.$queryRaw<Observation[]>`
 WITH ranked AS (SELECT id,"weightKg"::text kg,"measuredAt",to_char("localDate",'YYYY-MM-DD') AS day,timezone,
 count(*) OVER d AS n,min("weightKg") OVER d AS minimum,max("weightKg") OVER d AS maximum,
 row_number() OVER (PARTITION BY "localDate" ORDER BY "measuredAt") AS position
 FROM "WeightEntry" WHERE "userId"=${id}::uuid AND "localDate" BETWEEN ${from}::date AND ${to}::date WINDOW d AS (PARTITION BY "localDate"))
 SELECT id,kg,"measuredAt",day,timezone,n::int,minimum::text,maximum::text FROM ranked WHERE position=1 OR position=n ORDER BY "measuredAt",id`;
        const goalRows = await tx.fitnessGoal.findMany({
          where: {
            userId: id,
            effectiveAt: { lt: new Date(Date.parse(to) + 86400000) },
            OR: [{ endedAt: null }, { endedAt: { gt: new Date(from) } }],
          },
          select: { id: true, kind: true, effectiveAt: true, endedAt: true },
          orderBy: { effectiveAt: 'asc' },
          take: 257,
        });
        if (goalRows.length > 256)
          throw new ProgressError('PROGRESS_RANGE_LIMIT');
        const days = summaries.map((day) => {
          const points = weights.filter((r) => r.day === day.localDate);
          return {
            ...day,
            weights: {
              count: points[0]?.n ?? 0,
              first: points[0] ? point(points[0]) : null,
              latest: points.length ? point(points.at(-1)!) : null,
            },
          };
        });
        const meals = days.reduce((n, d) => n + d.intake.mealCount, 0);
        const items = days.reduce((n, d) => n + d.intake.loggedItemCount, 0);
        const missing = days.reduce(
          (n, d) => n + d.intake.missingNutritionItemCount,
          0,
        );
        const workouts = days.reduce((n, d) => n + d.workout.workoutCount, 0);
        const unknownWorkouts = days.reduce(
          (n, d) => n + d.workout.missingEstimateCount,
          0,
        );
        const intake = intakeSummary(
          calorieDecimal(
            days.reduce(
              (n, d) => n + calorieCents(d.intake.knownCaloriesKcal ?? '0'),
              0n,
            ),
          ),
          items,
          items - missing,
        );
        const workout = intakeSummary(
          calorieDecimal(
            days.reduce(
              (n, d) =>
                n + calorieCents(d.workout.estimatedExpenditureKcal ?? '0'),
              0n,
            ),
          ),
          workouts,
          workouts - unknownWorkouts,
        );
        const first = weights[0],
          last = weights.at(-1),
          count = days.reduce((n, d) => n + d.weights.count, 0);
        return progressResponse.parse({
          period,
          from,
          to,
          days,
          goals: goalRows.map((g) => ({
            ...g,
            effectiveAt: g.effectiveAt.toISOString(),
            endedAt: g.endedAt?.toISOString() ?? null,
          })),
          intake: {
            knownLoggedKcal: intake.knownCalories,
            status: intake.calculationStatus,
            daysWithLogs: days.filter((d) => d.intake.hasLogs).length,
            mealCount: meals,
            missingNutritionItemCount: missing,
          },
          workout: {
            estimatedExpenditureKcal: workout.knownCalories,
            status: workout.calculationStatus,
            daysWithLogs: days.filter((d) => d.workout.hasLogs).length,
            workoutCount: workouts,
            missingEstimateCount: unknownWorkouts,
          },
          weight: {
            count,
            first: first ? point(first) : null,
            latest: last ? point(last) : null,
            minimumKg: first
              ? Math.min(...weights.map((r) => Number(r.minimum))).toFixed(3)
              : null,
            maximumKg: first
              ? Math.max(...weights.map((r) => Number(r.maximum))).toFixed(3)
              : null,
            changeStatus: count >= 2 ? 'AVAILABLE' : 'UNAVAILABLE',
            ...(first && last && count >= 2
              ? weightChange(first.kg, last.kg)
              : {
                  changeKg: null,
                  absoluteChangeKg: null,
                  percentageChange: null,
                }),
          },
        } satisfies z.input<typeof progressResponse>);
      },
    );
  }
}
