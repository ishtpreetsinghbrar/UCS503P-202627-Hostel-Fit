import { z } from 'zod';
export const ratingSchema = z.enum(['LIKE', 'NEUTRAL', 'DISLIKE']);
export const periodSchema = z.enum(['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK']);
const revision = z.int().nonnegative();
export const consentUpdate = z.strictObject({
  personal: z.boolean(),
  research: z.boolean(),
  revision,
  version: z.literal(1),
});
export const consentState = consentUpdate.extend({
  personalChangedAt: z.iso.datetime().nullable(),
  researchChangedAt: z.iso.datetime().nullable(),
});
export const candidateQuery = z.strictObject({
  date: z.iso.date(),
  period: periodSchema,
});
export const preferenceUpdate = z.strictObject({
  revision,
  date: z.iso.date(),
  rating: ratingSchema.nullable(),
  previous: ratingSchema.nullable(),
});
export const preferenceHistory = z.strictObject({
  items: z.array(
    z.strictObject({
      menuItemId: z.uuid(),
      name: z.string(),
      date: z.iso.date(),
      rating: ratingSchema,
      period: periodSchema,
    }),
  ),
  nextCursor: z.uuid().nullable(),
});
export const preferenceCandidates = z.strictObject({
  featureVersion: z.literal('preference-v1'),
  date: z.iso.date(),
  period: periodSchema,
  timezone: z.string().nullable(),
  reason: z.enum([
    'NO_SELECTED_MESS',
    'NO_ELIGIBLE_ITEMS',
    'CONSENT_OFF',
    'NO_APPROVED_MODEL',
  ]),
  consent: consentState,
  items: z.array(
    z.strictObject({
      menuItemId: z.uuid(),
      foodId: z.uuid(),
      nutritionRevisionId: z.uuid(),
      name: z.string(),
      position: z.int(),
      caloriesKcal: z.string().nullable(),
      nutritionMissing: z.boolean(),
      estimated: z.boolean(),
      rating: ratingSchema.nullable(),
      features: z.array(z.number()).length(6),
    }),
  ),
});

export const researchObservation = z.strictObject({
  menuDayId: z.uuid(),
  timezone: z.string().min(1),
  participant: z.string().regex(/^[0-9a-f]{64}$/),
  menuItemId: z.uuid(),
  foodId: z.uuid(),
  revisionId: z.uuid(),
  date: z.iso.date(),
  period: periodSchema,
  position: z.int().nonnegative(),
  rating: ratingSchema,
  recordedAt: z.iso.datetime(),
  nutritionMissing: z.boolean(),
});
