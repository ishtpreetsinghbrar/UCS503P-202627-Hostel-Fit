import { z } from 'zod';
import { loadApprovedModel, periods } from './model.js';

const menuSchema = z
  .strictObject({
    source: z.literal('SYNTHETIC_DATA'),
    period: z.enum(periods),
    items: z
      .array(
        z
          .strictObject({
            id: z.int().min(0).max(9),
            available: z.literal(true),
            wins: z.int().min(0).max(1000),
            count: z.int().min(0).max(1000),
          })
          .refine((r) => r.wins <= r.count),
      )
      .max(10),
  })
  .refine((m) => new Set(m.items.map((i) => i.id)).size === m.items.length);

export function requireDemo(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV !== 'development' || env.HOSTELFIT_MEALRANK_DEMO !== '1')
    throw new Error('Local MealRank demo is disabled');
}
export const fixtures = {
  history: [
    { id: 1, wins: 1, count: 5 },
    { id: 0, wins: 5, count: 6 },
    { id: 2, wins: 3, count: 4 },
  ],
  cold: [
    { id: 1, wins: 0, count: 0 },
    { id: 0, wins: 0, count: 0 },
  ],
  unknown: [
    { id: 9, wins: 1, count: 2 },
    { id: 0, wins: 1, count: 2 },
  ],
};
export async function demo(input: unknown, loader = loadApprovedModel) {
  const menu = menuSchema.parse(input);
  const original = menu.items.map((r) => r.id);
  const fallback = (reason: string) => ({
    original,
    reason,
    rows: original.map((id) => ({
      id,
      score: null,
      factors: [] as { feature: string; value: number }[],
    })),
  });
  if (original.length < 2)
    return fallback(original.length ? 'Only one available item' : 'Empty menu');
  if (menu.items.some((r) => r.id === 9))
    return fallback('Food outside trained vocabulary');
  if (menu.items.some((r) => !r.count))
    return fallback('Insufficient simulated history');
  try {
    const model = await loader();
    const rows = model.rank(
      menu.items.map((r) => {
        const identity = Array.from({ length: 9 }, (_, i) =>
          Number(i === r.id),
        );
        return {
          id: r.id,
          features: [
            ...identity,
            ...periods.flatMap((p) =>
              identity.map((v) => (p === menu.period ? v : 0)),
            ),
            (2 * r.wins - r.count) / (r.count + 2),
            Math.log1p(r.count),
            1,
          ],
        };
      }),
    );
    return { original, rows, reason: null };
  } catch {
    return fallback('Model unavailable or incompatible');
  }
}
