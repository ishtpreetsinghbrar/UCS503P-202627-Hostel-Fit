import { z } from 'zod';
export const activityLevelSchema = z.enum([
  'SEDENTARY_LIGHT',
  'MODERATE',
  'VIGOROUS',
]);
export const estimatorSexSchema = z.enum([
  'MALE_COEFFICIENT',
  'FEMALE_COEFFICIENT',
]);
export const goalKindSchema = z.enum([
  'WEIGHT_LOSS',
  'MUSCLE_GAIN',
  'GENERAL_FITNESS',
]);
const measurement = (max: number, precision: number) =>
  z
    .number()
    .positive()
    .max(max)
    .refine((value) => {
      const text = String(value);
      return (
        /^\d+(?:\.\d+)?$/.test(text) &&
        (text.split('.')[1]?.length ?? 0) <= precision
      );
    });
const profileFields = {
  displayName: z.string().trim().min(1).max(80).nullable(),
  birthYear: z.number().int().min(1).max(9999).nullable(),
  heightCm: measurement(9999.99, 2).nullable(),
  weightKg: measurement(9999.999, 3).nullable(),
  estimatorSex: estimatorSexSchema.nullable(),
  activityLevel: activityLevelSchema.nullable(),
  timezone: z.string().min(1).max(100),
};
export const profileUpdateRequestSchema = z
  .strictObject(profileFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0);
export const profileResponseSchema = z.strictObject({
  profile: z.strictObject(profileFields).nullable(),
});
export const fitnessGoalCreateRequestSchema = z.strictObject({
  kind: goalKindSchema,
});
export const fitnessGoalResponseSchema = z.strictObject({
  id: z.uuid(),
  kind: goalKindSchema,
  effectiveAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
});
export const currentGoalResponseSchema = z.strictObject({
  goal: fitnessGoalResponseSchema.nullable(),
});
export const historyQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.uuid().optional(),
});
export const fitnessGoalHistoryResponseSchema = z.strictObject({
  goals: z.array(fitnessGoalResponseSchema).max(100),
  nextCursor: z.uuid().nullable(),
});
export const calorieTargetResponseSchema = z.strictObject({
  estimated: z.literal(true),
  unit: z.literal('KCAL'),
  estimatedTargetKcal: z.number().nonnegative(),
  estimatedMaintenanceKcal: z.number().positive().nullable(),
  goalAdjustmentKcal: z.number().nullable(),
  goal: goalKindSchema,
  estimator: z.strictObject({
    name: z.string().max(100),
    version: z.string().max(40),
    assumptionsVersion: z.string().max(40),
  }),
  assumptions: z.array(z.string().max(500)),
  calculatedAt: z.iso.datetime(),
  localDate: z.iso.date(),
  timezone: z.string().max(100),
});
export const calorieTargetHistoryResponseSchema = z.strictObject({
  estimates: z.array(calorieTargetResponseSchema).max(100),
  nextCursor: z.uuid().nullable(),
});
export type ProfileUpdateRequest = z.infer<typeof profileUpdateRequestSchema>;
export type HistoryQuery = z.infer<typeof historyQuerySchema>;
export type CalorieTargetResponse = z.infer<typeof calorieTargetResponseSchema>;
