import { z } from 'zod';
export const labKinds = ['linear', 'interaction', 'neural'] as const;
export const labSeeds = [41, 73, 107] as const;
export const labFoods = ['A', 'B', 'C', 'D', 'NEW'] as const;
export const labPeriods = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const;
export const labFeatures = [
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snack',
  'Last explicit rating',
  'History missing',
  'Prior count / 10 (capped)',
  'Feedback freshness',
  'Mean signed rating',
];
export const labInteractions = [
  ...labPeriods.map((p) => p + ' × last rating'),
  'Last rating × freshness',
];
const seed = z.union([z.literal(41), z.literal(73), z.literal(107)]);
const history = z
  .array(
    z.strictObject({
      day: z.int().min(0).max(29),
      rating: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
    }),
  )
  .max(10)
  .refine((h) => h.every((r, i) => i === 0 || r.day > h[i - 1]!.day));
export const labInput = z
  .strictObject({
    seed,
    period: z.enum(labPeriods),
    items: z
      .array(
        z.strictObject({
          id: z.enum(labFoods),
          available: z.boolean(),
          published: z.boolean(),
          history: history.nullable(),
        }),
      )
      .min(1)
      .max(5),
  })
  .refine((v) => new Set(v.items.map((i) => i.id)).size === v.items.length);
export type LabInput = z.infer<typeof labInput>;
const numbers = z.array(z.number());
const metrics = z.object({
  accuracy: z.number().nullable(),
  ndcg3: z.number().nullable(),
  mrr: z.number().nullable(),
  coverage: z.number(),
  fallback: z.number(),
  pairs: z.int(),
  slates: z.int(),
  ndcgSlates: z.int(),
  mrrSlates: z.int(),
});
const evaluations = z.record(
  z.string(),
  z.object({ overall: metrics, groups: z.record(z.string(), metrics) }),
);
const training = z.object({
  bytes: z.int(),
  parameters: z.int(),
  bestEpoch: z.int(),
  epochs: z.int(),
  seconds: z.number(),
  sha256: z.string(),
  trace: z.array(z.tuple([z.number(), z.number()])),
});
export const labBenchmark = z.object({
  source: z.literal('SYNTHETIC_ONLY'),
  selection: z.object({
    selected: z.enum(labKinds),
    validationMeans: z.record(z.string(), z.number()),
  }),
  runs: z.array(
    z.object({
      seed,
      manifest: z.object({
        config: z.object({
          learning_rate: z.number(),
          batch: z.int(),
          epochs: z.int(),
          l2: z.number(),
          patience: z.int(),
          promotion_margin: z.number(),
        }),
      }),
      validation: evaluations,
      test: evaluations,
      training: z.record(z.string(), training),
    }),
  ),
});
export const labModel = z.object({
  seed,
  kind: z.enum(labKinds),
  feature: z.string(),
  provenance: z.string(),
  version: z.string(),
  datasetManifestSha256: z.string(),
  dimensions: numbers,
  activations: z.array(z.string()),
  layers: z.array(z.object({ b: numbers, w: z.array(numbers) })),
});
export const labCatalogue = z.object({
  benchmark: labBenchmark.nullable(),
  models: z.array(
    z.object({ kind: z.enum(labKinds), seed, model: labModel.nullable() }),
  ),
});
export type LabCatalogue = z.infer<typeof labCatalogue>;
export const labResult = z.object({
  seed,
  original: z.array(z.string()),
  methods: z.array(
    z.object({
      name: z.string(),
      order: z.array(z.string()),
      scores: numbers,
      reason: z.string().nullable(),
      details: z.array(
        z.object({
          id: z.string(),
          features: numbers,
          activations: z.array(numbers),
          terms: numbers,
          bias: z.number().nullable(),
        }),
      ),
    }),
  ),
});
export type LabResult = z.infer<typeof labResult>;
