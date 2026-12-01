import { z } from 'zod';
const label = (max: number) => z.string().trim().min(1).max(max);
const code = label(80).regex(/^[a-z0-9][a-z0-9_-]*$/);
const numeric = (max: number, digits: number) =>
  z
    .number()
    .nonnegative()
    .max(max)
    .refine(
      (n) =>
        !String(n).includes('e') &&
        (String(n).split('.')[1]?.length ?? 0) <= digits,
    );
export const menuIdSchema = z.strictObject({ id: z.uuid() });
export const menuPageQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.uuid().optional(),
});
export const menuListQuerySchema = menuPageQuerySchema.extend({
  messId: z.uuid().optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
});
export const auditQuerySchema = menuPageQuerySchema.extend({
  targetType: z
    .enum(['HOSTEL', 'MESS', 'FOOD', 'NUTRITION', 'MENU'])
    .optional(),
  targetId: z.uuid().optional(),
});
export const menuDateQuerySchema = z.strictObject({
  date: z.iso.date().optional(),
});
export const menuVersionDaysQuerySchema = menuPageQuerySchema;
export const messSelectionRequestSchema = z.strictObject({ messId: z.uuid() });
export const catalogueCreateSchema = z.strictObject({ code, name: label(160) });
export const catalogueUpdateSchema = z
  .strictObject({ name: label(160).optional(), active: z.boolean().optional() })
  .refine((x) => Object.keys(x).length > 0);
export const messCreateSchema = catalogueCreateSchema.extend({
  hostelId: z.uuid(),
  timezone: label(100),
});
export const nutritionRevisionCreateSchema = z.strictObject({
  name: label(160),
  caloriesKcal: numeric(99999999.99, 2).nullable(),
  portionDescription: label(240),
  portionQuantity: numeric(9999999.999, 3).refine((n) => n > 0),
  portionUnit: z.enum(['SERVING', 'GRAM', 'MILLILITRE', 'PIECE']),
  estimated: z.boolean(),
  source: label(240),
  sourceUpdatedAt: z.iso.datetime().nullable(),
  notes: label(500).nullable(),
});
export const menuVersionCreateSchema = z.strictObject({
  messId: z.uuid(),
  title: label(160),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
});
export const menuVersionUpdateSchema = z
  .strictObject({
    title: label(160).optional(),
    startsOn: z.iso.date().optional(),
    endsOn: z.iso.date().optional(),
  })
  .refine((x) => Object.keys(x).length > 0);
export const menuDayCreateSchema = z.strictObject({ date: z.iso.date() });
export const menuItemCreateSchema = z.strictObject({
  mealPeriod: z.enum(['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK']),
  nutritionRevisionId: z.uuid(),
  position: z.number().int().min(0).max(9999),
});
export const menuItemUpdateSchema = menuItemCreateSchema
  .partial()
  .refine((x) => Object.keys(x).length > 0);
export const menuTransitionRequestSchema = z.strictObject({});
export const editTokenSchema = z
  .string()
  .regex(/^"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z"$/);
export const menuIdempotencyKeySchema = z
  .string()
  .min(16)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
export const hostelResponseSchema = z.strictObject({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
});
export const messResponseSchema = hostelResponseSchema.extend({
  hostelId: z.uuid(),
  timezone: z.string(),
});
export const adminCatalogueResponseSchema = hostelResponseSchema.extend({
  active: z.boolean(),
  editToken: z.string(),
});
export const adminMessResponseSchema = messResponseSchema.extend({
  active: z.boolean(),
  editToken: z.string(),
});
export const messSelectionResponseSchema = z.strictObject({
  mess: messResponseSchema.nullable(),
  available: z.boolean(),
});
export const nutritionRevisionResponseSchema =
  nutritionRevisionCreateSchema.extend({
    id: z.uuid(),
    foodItemId: z.uuid(),
    revision: z.number().int().positive(),
  });
export const adminMenuResponseSchema = z.strictObject({
  id: z.uuid(),
  messId: z.uuid(),
  version: z.number().int(),
  title: z.string(),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']),
  editToken: z.string(),
});
export const adminDayResponseSchema = z.strictObject({
  id: z.uuid(),
  menuId: z.uuid(),
  date: z.iso.date(),
});
export const adminItemResponseSchema = menuItemCreateSchema.extend({
  id: z.uuid(),
  menuDayId: z.uuid(),
  nutrition: nutritionRevisionResponseSchema,
});
export const menuChildMutationResponseSchema = z.strictObject({
  id: z.uuid(),
  menuId: z.uuid(),
  editToken: z.string(),
});
export const nutritionMutationResponseSchema = z.strictObject({
  nutrition: nutritionRevisionResponseSchema,
  foodEditToken: z.string(),
});
export const menuTransitionResponseSchema = z.strictObject({
  menuId: z.uuid(),
  status: z.enum(['PUBLISHED', 'ARCHIVED']),
});
export const publishedMenuItemSchema = z
  .strictObject({
    id: z.uuid(),
    foodItemId: z.uuid(),
    name: z.string(),
    position: z.number().int(),
    portionDescription: z.string(),
    portionQuantity: z.number().positive(),
    portionUnit: z.enum(['SERVING', 'GRAM', 'MILLILITRE', 'PIECE']),
    caloriesKcal: z.number().nonnegative().nullable(),
    energyUnit: z.literal('KCAL'),
    estimated: z.boolean(),
    source: z.string(),
    sourceUpdatedAt: z.iso.datetime().nullable(),
    nutritionStatus: z.enum(['AVAILABLE', 'UNAVAILABLE']),
  })
  .refine(
    (x) => (x.caloriesKcal === null) === (x.nutritionStatus === 'UNAVAILABLE'),
  );
export const publishedMenuResponseSchema = z.strictObject({
  messId: z.uuid(),
  date: z.iso.date(),
  timezone: z.string(),
  periods: z
    .array(
      z.strictObject({
        mealPeriod: z.enum(['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK']),
        items: z.array(publishedMenuItemSchema).max(100),
      }),
    )
    .length(4),
});
export const auditEventResponseSchema = z.strictObject({
  id: z.uuid(),
  actorId: z.uuid(),
  action: z.enum([
    'CREATE',
    'UPDATE',
    'PUBLISH',
    'ARCHIVE',
    'NUTRITION_REVISION',
  ]),
  targetType: z.enum(['HOSTEL', 'MESS', 'MENU', 'NUTRITION', 'FOOD']),
  targetId: z.uuid(),
  requestId: z.uuid().nullable(),
  reasonCode: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export const menuPageResponse = <T extends z.ZodType>(item: T) =>
  z.strictObject({
    items: z.array(item).max(100),
    nextCursor: z.uuid().nullable(),
  });
export type MenuPageQuery = z.infer<typeof menuPageQuerySchema>;
export type CatalogueCreate = z.infer<typeof catalogueCreateSchema>;
export type CatalogueUpdate = z.infer<typeof catalogueUpdateSchema>;
export type MessCreate = z.infer<typeof messCreateSchema>;
export type NutritionCreate = z.infer<typeof nutritionRevisionCreateSchema>;
export type MenuCreate = z.infer<typeof menuVersionCreateSchema>;
export type MenuUpdate = z.infer<typeof menuVersionUpdateSchema>;
export type MenuItemCreate = z.infer<typeof menuItemCreateSchema>;
export type MenuItemUpdate = z.infer<typeof menuItemUpdateSchema>;
