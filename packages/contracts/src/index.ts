import { z } from 'zod';
export * from './auth';
export * from './profile';
export * from './menu';

export const apiVersion = '1.0.0';

export const healthResponseSchema = z.strictObject({
  status: z.literal('ok'),
  version: z.string().min(1),
  timestamp: z.iso.datetime(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const apiErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    requestId: z.string().uuid(),
    missingFields: z
      .array(
        z.enum([
          'birthYear',
          'heightCm',
          'weightKg',
          'estimatorSex',
          'activityLevel',
        ]),
      )
      .optional(),
  }),
});
export * from './meals';
export * from './workouts';
export * from './summary';
export * from './progress';

export const mealRankLabResponse = z.strictObject({
  scenarios: z
    .array(
      z.strictObject({
        name: z.enum(['history', 'cold', 'unknown']),
        original: z.array(z.int()),
        reason: z.string().nullable(),
        rows: z.array(
          z.strictObject({
            id: z.int(),
            score: z.number().nullable(),
            factors: z.array(
              z.strictObject({ feature: z.string(), value: z.number() }),
            ),
          }),
        ),
      }),
    )
    .length(3),
});
export * from './preferences';
export * from './laboratory';
