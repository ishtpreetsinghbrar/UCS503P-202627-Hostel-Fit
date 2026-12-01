import { z } from 'zod';
import { dailySummaryResponse, dailySummaryRangeQuery } from './summary';
import { workoutListQuerySchema } from './workouts';
const timestamp = z.iso
  .datetime({ precision: 3 })
  .refine((v) => !v.startsWith('0000'));
const kg = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,3})(?:\.\d{1,3})?$/)
  .refine((v) => Number(v) > 0);
export const weightCreate = z.strictObject({
  weightKg: kg,
  measuredAt: timestamp,
});
export const weightPatch = weightCreate
  .partial()
  .refine((v) => Object.keys(v).length > 0);
export const weightVersion = timestamp;
export const weightListQuery = z
  .strictObject({
    ...dailySummaryRangeQuery.shape,
    limit: workoutListQuerySchema.shape.limit,
    cursor: workoutListQuerySchema.shape.cursor,
  })
  .refine(
    (v) => dailySummaryRangeQuery.safeParse({ from: v.from, to: v.to }).success,
  );
export const weightPoint = z.strictObject({
  id: z.uuid(),
  weightKg: kg,
  measuredAt: timestamp,
  timezone: z.string(),
  localDate: z.iso.date(),
});
export const weightResponse = weightPoint.extend({
  createdAt: timestamp,
  updatedAt: timestamp,
});
export const weightList = z.strictObject({
  items: z.array(weightResponse),
  nextCursor: z.string().nullable(),
});
export const progressQuery = z.strictObject({
  date: dailySummaryRangeQuery.shape.from,
});
const count = z.int().nonnegative();
const state = z.enum(['COMPLETE', 'PARTIAL', 'UNAVAILABLE']);
const amount = z
  .string()
  .regex(/^\d+\.\d{2}$/)
  .nullable();
export const progressResponse = z.strictObject({
  period: z.enum(['weekly', 'monthly']),
  from: z.iso.date(),
  to: z.iso.date(),
  days: z
    .array(
      dailySummaryResponse.extend({
        weights: z.strictObject({
          count,
          first: weightPoint.nullable(),
          latest: weightPoint.nullable(),
        }),
      }),
    )
    .min(1)
    .max(31),
  intake: z.strictObject({
    knownLoggedKcal: amount,
    status: state,
    daysWithLogs: count,
    mealCount: count,
    missingNutritionItemCount: count,
  }),
  workout: z.strictObject({
    estimatedExpenditureKcal: amount,
    status: state,
    daysWithLogs: count,
    workoutCount: count,
    missingEstimateCount: count,
  }),
  weight: z.strictObject({
    count,
    first: weightPoint.nullable(),
    latest: weightPoint.nullable(),
    minimumKg: kg.nullable(),
    maximumKg: kg.nullable(),
    changeStatus: z.enum(['AVAILABLE', 'UNAVAILABLE']),
    changeKg: z.string().nullable(),
    absoluteChangeKg: z.string().nullable(),
    percentageChange: z.string().nullable(),
  }),
  goals: z.array(
    z.strictObject({
      id: z.uuid(),
      kind: z.enum(['WEIGHT_LOSS', 'MUSCLE_GAIN', 'GENERAL_FITNESS']),
      effectiveAt: timestamp,
      endedAt: timestamp.nullable(),
    }),
  ),
});
