import { z } from 'zod';
const period = z.enum(['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK']);
const decimal = z.string().regex(/^\d+\.\d{2}$/);
export const mealCreateRequestSchema = z.strictObject({
  date: z.iso.date(),
  occurredAt: z.iso.datetime({ precision: 3 }),
  mealPeriod: period,
  menuItemIds: z
    .array(z.uuid())
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length),
});
export const mealIdSchema = z.strictObject({ id: z.uuid() });
export const mealKeySchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
export const mealListQuerySchema = z
  .strictObject({
    from: z.iso.date(),
    to: z.iso.date(),
    mealPeriod: period.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: z
      .string()
      .max(70)
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\|[0-9a-f-]{36}$/)
      .refine((value) => {
        const [instant, id] = value.split('|');
        return (
          z.iso.datetime({ precision: 3 }).safeParse(instant).success &&
          z.uuid().safeParse(id).success
        );
      })
      .optional(),
  })
  .refine(
    (q) =>
      Date.parse(q.to) >= Date.parse(q.from) &&
      Date.parse(q.to) - Date.parse(q.from) <= 30 * 86400000,
  );
export const dailyIntakeQuerySchema = z.strictObject({ date: z.iso.date() });
const summary = {
  knownCalories: decimal.nullable(),
  calculationStatus: z.enum(['COMPLETE', 'PARTIAL', 'UNAVAILABLE']),
  loggedItemCount: z.number().int().nonnegative(),
  missingNutritionItemCount: z.number().int().nonnegative(),
};
export const mealItemResponseSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  portionDescription: z.string(),
  portionUnit: z.enum(['SERVING', 'GRAM', 'MILLILITRE', 'PIECE']),
  portionQuantity: z.string(),
  quantity: z.string(),
  caloriesKcal: decimal.nullable(),
  estimated: z.boolean(),
  source: z.string(),
  nutritionStatus: z.enum(['AVAILABLE', 'UNAVAILABLE']),
});
export const mealResponseSchema = z.strictObject({
  id: z.uuid(),
  localDate: z.iso.date(),
  occurredAt: z.iso.datetime(),
  timezone: z.string(),
  mealPeriod: period,
  createdAt: z.iso.datetime(),
  energyUnit: z.literal('KCAL'),
  ...summary,
  items: z.array(mealItemResponseSchema),
});
export const mealListResponseSchema = z.strictObject({
  items: z.array(mealResponseSchema),
  nextCursor: z.string().nullable(),
});
export const dailyIntakeResponseSchema = z.strictObject({
  localDate: z.iso.date(),
  energyUnit: z.literal('KCAL'),
  hasLogs: z.boolean(),
  mealCount: z.number().int().nonnegative(),
  ...summary,
});
export type MealCreateRequest = z.infer<typeof mealCreateRequestSchema>;
export type MealListQuery = z.infer<typeof mealListQuerySchema>;
