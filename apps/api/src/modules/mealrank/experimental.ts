/** Shared numerical implementation for verified synthetic research artifacts. */
import { createHash } from 'node:crypto';
import { z } from 'zod';

const shapes = {
  linear: [9, 1],
  interaction: [14, 1],
  neural: [9, 8, 4, 1],
} as const;
const parameter = z.number().min(-100).max(100);
const artifact = z.strictObject({
  version: z.literal('0.2-experiment.1'),
  kind: z.enum(['linear', 'interaction', 'neural']),
  feature: z.literal('preference-experimental-v2'),
  provenance: z.literal('SYNTHETIC_ONLY'),
  preprocessing: z.literal('bounded-fixed-v1'),
  datasetManifestSha256: z.string().regex(/^[a-f0-9]{64}$/),
  dimensions: z.array(z.number().int()),
  activations: z.array(z.enum(['relu', 'identity'])),
  seed: z.number().int(),
  validation: z.strictObject({
    epoch: z.number().int().positive(),
    loss: z.number().nonnegative(),
  }),
  training: z.strictObject({
    seeds: z.array(z.number().int()),
    participants: z.number().int().positive(),
    days: z.number().int().positive(),
    epochs: z.number().int().positive(),
    batch: z.number().int().positive(),
    learning_rate: z.number().positive(),
    l2: z.number().nonnegative(),
    patience: z.number().int().positive(),
    promotion_margin: z.number().nonnegative(),
  }),
  layers: z.array(
    z.strictObject({ w: z.array(z.array(parameter)), b: z.array(parameter) }),
  ),
});
type Model = z.infer<typeof artifact>;
export function readExperimental(raw: string, expected: string) {
  if (
    Buffer.byteLength(raw) > 65536 ||
    createHash('sha256').update(raw).digest('hex') !== expected
  )
    throw Error('Artifact integrity');
  const model = artifact.parse(JSON.parse(raw));
  const sizes = shapes[model.kind];
  if (
    model.dimensions.join() !== sizes.join() ||
    model.layers.length !== sizes.length - 1 ||
    model.activations.join() !==
      (model.kind === 'neural' ? 'relu,relu,identity' : 'identity')
  )
    throw Error('Unsupported architecture');
  for (const [i, layer] of model.layers.entries()) {
    if (
      layer.w.length !== sizes[i] ||
      layer.b.length !== sizes[i + 1] ||
      layer.w.some((row) => row.length !== sizes[i + 1])
    )
      throw Error('Invalid layer');
  }
  return model;
}
export function experimentalFeatures(
  period: 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK',
  history: readonly { day: number; rating: -1 | 0 | 1 }[],
  day: number,
) {
  const last = history.at(-1);
  if (
    history.some(
      (r, i) =>
        !Number.isInteger(r.day) ||
        r.day >= day ||
        (i > 0 && r.day <= history[i - 1]!.day),
    )
  )
    throw Error('Invalid history chronology');
  return [
    ...['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'].map((p) =>
      Number(p === period),
    ),
    last?.rating ?? 0,
    Number(!last),
    Math.min(history.length, 10) / 10,
    last ? 1 / (1 + day - last.day) : 0,
    last ? history.reduce((s, r) => s + r.rating, 0) / history.length : 0,
  ];
}
function transformed(model: Model, x: number[]) {
  return model.kind === 'interaction'
    ? [...x, ...x.slice(0, 4).map((v) => v * x[4]!), x[4]! * x[7]!]
    : x;
}
export function additiveContributions(model: Model, x: number[]) {
  if (model.kind === 'neural') throw Error('Nonlinear model');
  const layer = model.layers[0]!;
  return {
    bias: layer.b[0]!,
    terms: transformed(model, x).map((v, i) => v * layer.w[i]![0]!),
  };
}
export function forwardLayers(model: Model, x: number[]) {
  const outputs = [transformed(model, x)];
  for (const [i, layer] of model.layers.entries()) {
    const values = outputs[i]!;
    outputs.push(
      layer.b.map((bias, j) => {
        const sum = values.reduce((s, v, k) => s + v * layer.w[k]![j]!, bias);
        return model.activations[i] === 'relu' ? Math.max(0, sum) : sum;
      }),
    );
  }
  return outputs;
}
/** The expected digest comes from the reviewed research checkpoint. */
export function optionalExperimental(
  raw: string | null,
  expected: string,
): Model | null {
  if (raw === null) return null;
  try {
    return readExperimental(raw, expected);
  } catch {
    return null;
  }
}
type Candidate = {
  id: string;
  published: boolean;
  available: boolean;
  known: boolean;
  x: number[];
};
export function rankExperimental(
  rows: Candidate[],
  consent: boolean,
  model: Model | null,
) {
  const items = rows.filter(
    (r) => r.published === true && r.available === true,
  );
  const order = items.map((r) => r.id);
  const fallback = (reason: string) => ({
    order,
    reason,
    scores: [] as number[],
  });
  if (new Set(order).size !== order.length) return fallback('INCONSISTENT');
  if (items.length < 2) return fallback('INSUFFICIENT_CANDIDATES');
  if (consent !== true) return fallback('NO_CONSENT');
  if (!model) return fallback('NO_MODEL');
  if (items.some((r) => r.known !== true)) return fallback('UNKNOWN_FOOD');
  for (const { x } of items) {
    if (
      !Array.isArray(x) ||
      x.length !== 9 ||
      !x.every(Number.isFinite) ||
      !x.slice(0, 4).every((v) => v === 0 || v === 1) ||
      x.slice(0, 4).reduce((a, b) => a + b, 0) !== 1 ||
      ![-1, 0, 1].includes(x[4]!) ||
      ![0, 1].includes(x[5]!) ||
      x[6]! < 0 ||
      x[6]! > 1 ||
      x[7]! < 0 ||
      x[7]! > 1 ||
      Math.abs(x[8]!) > 1
    )
      return fallback('INVALID_FEATURES');
  }
  if (items.some((r) => r.x[5])) return fallback('MISSING_HISTORY');
  const scores = items.map(({ x }) => forwardLayers(model, x).at(-1)![0]!);
  if (Math.max(...scores) - Math.min(...scores) <= 1e-12)
    return fallback('TIED');
  return {
    order: order
      .map((id, i) => ({ id, score: scores[i]! }))
      .sort((a, b) => b.score - a.score)
      .map((r) => r.id),
    scores,
    reason: null,
  };
}
