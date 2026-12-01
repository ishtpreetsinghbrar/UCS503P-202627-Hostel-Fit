import { z } from 'zod';
const date = z.iso.date().refine((v) => !v.startsWith('0000'));
export const dailySummaryQuery = z.strictObject({ date });
export const dailySummaryRangeQuery = z
  .strictObject({ from: date, to: date })
  .refine(
    ({ from, to }) =>
      from <= to && Date.parse(to) - Date.parse(from) <= 30 * 86400000,
  );
const amount = z.string().regex(/^\d+\.\d{2}$/);
const count = z.number().int().nonnegative();
const state = z.enum(['COMPLETE', 'PARTIAL', 'UNAVAILABLE']);
export const dailySummaryResponse = z.strictObject({
  localDate: date,
  target: z.discriminatedUnion('available', [
    z.strictObject({ available: z.literal(false) }),
    z.strictObject({
      available: z.literal(true),
      estimatedTargetKcal: amount,
      estimatedMaintenanceKcal: amount.nullable(),
      goal: z.enum(['WEIGHT_LOSS', 'MUSCLE_GAIN', 'GENERAL_FITNESS']),
      estimatorName: z.string(),
      estimatorVersion: z.string(),
      calculatedAt: z.iso.datetime(),
      activatedAt: z.iso.datetime(),
    }),
  ]),
  intake: z.strictObject({
    hasLogs: z.boolean(),
    status: state,
    knownCaloriesKcal: amount.nullable(),
    mealCount: count,
    loggedItemCount: count,
    missingNutritionItemCount: count,
  }),
  workout: z.strictObject({
    hasLogs: z.boolean(),
    status: state,
    estimatedExpenditureKcal: amount.nullable(),
    durationMinutes: amount.nullable(),
    workoutCount: count,
    missingEstimateCount: count,
  }),
  targetComparison: z.strictObject({
    status: z.enum([
      'COMPLETE',
      'PARTIAL',
      'NO_INTAKE_LOGS',
      'TARGET_UNAVAILABLE',
      'INTAKE_UNAVAILABLE',
    ]),
    remainingToTargetKcal: z
      .string()
      .regex(/^-?\d+\.\d{2}$/)
      .nullable(),
  }),
  calculationPolicy: z.strictObject({
    workoutTreatment: z.literal('REPORTED_SEPARATELY_NOT_ADDED_TO_TARGET'),
  }),
});
export const dailySummaryRangeResponse = z.strictObject({
  days: z.array(dailySummaryResponse).min(1).max(31),
});
