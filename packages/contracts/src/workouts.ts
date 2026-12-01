import { z } from 'zod';
const date = z.iso.date().refine((value) => !value.startsWith('0000'));
const decimal = z.string().regex(/^\d+\.\d{2}$/);
export const workoutCreateRequestSchema = z.strictObject({
  activityId: z.uuid(),
  durationMinutes: z
    .number()
    .positive()
    .max(1440)
    .refine((value) => /^\d+(?:\.\d{1,2})?$/.test(String(value))),
  occurredAt: z.iso.datetime({ precision: 3 }),
});
export const workoutIdSchema = z.strictObject({ id: z.uuid() });
export const workoutKeySchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
export const activityListQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.uuid().optional(),
});
export const activityResponseSchema = z.strictObject({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  source: z.string(),
  sourceCode: z.string(),
});
export const activityListResponseSchema = z.strictObject({
  items: z.array(activityResponseSchema),
  nextCursor: z.uuid().nullable(),
});
export const workoutListQuerySchema = z
  .strictObject({
    from: date,
    to: date,
    activityId: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: z
      .string()
      .max(70)
      .refine((value) => {
        const parts = value.split('|');
        return (
          parts.length === 2 &&
          z.iso.datetime({ precision: 3 }).safeParse(parts[0]).success &&
          z.uuid().safeParse(parts[1]).success
        );
      })
      .optional(),
  })
  .refine(
    (q) =>
      Date.parse(q.to) >= Date.parse(q.from) &&
      Date.parse(q.to) - Date.parse(q.from) <= 30 * 86400000,
  );
export const dailyExpenditureQuerySchema = z.strictObject({ date });
export const workoutResponseSchema = z.strictObject({
  id: z.uuid(),
  activity: z.strictObject({
    id: z.uuid(),
    name: z.string(),
    code: z.string().nullable(),
  }),
  durationMinutes: decimal,
  occurredAt: z.iso.datetime(),
  localDate: date,
  timezone: z.string(),
  createdAt: z.iso.datetime(),
  estimatedCaloriesBurned: decimal.nullable(),
  energyUnit: z.literal('KCAL'),
  estimated: z.literal(true),
  estimatorName: z.string().nullable(),
  estimatorVersion: z.string().nullable(),
  assumptionsVersion: z.string().nullable(),
  calculationWeightKg: z.string().nullable(),
  met: decimal.nullable(),
  source: z.string().nullable(),
  sourceCode: z.string().nullable(),
  notice: z.string(),
});
export const workoutListResponseSchema = z.strictObject({
  items: z.array(workoutResponseSchema),
  nextCursor: z.string().nullable(),
});
export const dailyExpenditureResponseSchema = z.strictObject({
  localDate: date,
  hasLogs: z.boolean(),
  workoutCount: z.number().int().nonnegative(),
  missingEstimateCount: z.number().int().nonnegative(),
  calculationStatus: z.enum(['COMPLETE', 'PARTIAL', 'UNAVAILABLE']),
  estimatedCaloriesBurned: decimal.nullable(),
  durationMinutes: decimal,
  energyUnit: z.literal('KCAL'),
  estimated: z.literal(true),
  notice: z.string(),
});
export type WorkoutCreateRequest = z.infer<typeof workoutCreateRequestSchema>;
export type WorkoutListQuery = z.infer<typeof workoutListQuerySchema>;
export type ActivityListQuery = z.infer<typeof activityListQuerySchema>;
