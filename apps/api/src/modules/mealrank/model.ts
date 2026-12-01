import { findPackageJSON } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { z } from 'zod';

const approvedHash =
  'bcff3e5c0dcaa9eb43eb3e01df8ed76001dc892d6eaac948725b12de87a980d8';
const artifactUrl = new URL(
  process.env.HOSTELFIT_CLOUD_LAB === '1'
    ? 'dist/mealrank-reference/v0.1/model.json'
    : '../../ml/reference/v0.1/model.json',
  pathToFileURL(findPackageJSON(import.meta.url)!),
);
const maxBytes = 65536;
export const periods = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const;
const foods = Array.from({ length: 9 }, (_, i) => i);
export const featureNames = Object.freeze([
  ...foods.map((i) => 'food:' + i),
  ...periods.flatMap((p) => foods.map((i) => p + ':' + i)),
  'net_prior',
  'log_support',
  'has_history',
]);
const vector = z.array(z.number().min(-8).max(8)).length(48);
const artifact = z.strictObject({
  name: z.literal('HostelFit MealRank'),
  version: z.literal('0.1'),
  format: z.literal(1),
  schema: z.literal('pair-v1'),
  source: z.literal('SYNTHETIC_DATA'),
  features: z
    .array(z.string())
    .length(48)
    .refine((v) => v.every((f, i) => f === featureNames[i])),
  vocab: z
    .array(z.number())
    .length(9)
    .refine((v) => v.every((n, i) => n === i)),
  weights: z.array(z.number().min(-16).max(16)).length(48),
  dataset_sha256: z.literal(
    '138d6996ac66e1b25bcaa065a94856e625acf335efcfd863910ddb9ecccced20',
  ),
  evaluation: z.literal('results.json'),
  config: z.strictObject({
    days: z.literal(40),
    epochs: z.literal(60),
    food_count: z.literal(10),
    l2: z.literal(0.015),
    learning_rate: z.literal(0.45),
    random_baseline_seed: z.literal(73),
    seed: z.literal(41),
    students: z.literal(60),
    test_start: z.literal(32),
    train_end: z.literal(24),
  }),
});

export function verifiedModel(bytes: Buffer) {
  if (
    bytes.length > maxBytes ||
    createHash('sha256').update(bytes).digest('hex') !== approvedHash
  )
    throw new Error('Unapproved MealRank artifact');
  const { weights } = artifact.parse(JSON.parse(bytes.toString('utf8')));
  function score(input: unknown) {
    const values = vector.parse(input);
    const contributions = values.map((x, i) => ({
      feature: featureNames[i]!,
      value: weights[i]! * x,
    }));
    return {
      score: contributions.reduce((sum, c) => sum + c.value, 0),
      factors: contributions
        .filter((c) => Math.abs(c.value) > 1e-10)
        .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
        .slice(0, 3),
    };
  }
  return {
    score,
    compare(a: unknown, b: unknown) {
      const d = score(a).score - score(b).score;
      const e = Math.exp(-Math.abs(d));
      return d >= 0 ? 1 / (1 + e) : e / (1 + e);
    },
    rank(input: unknown) {
      const rows = z
        .array(z.strictObject({ id: z.int().min(0).max(9), features: vector }))
        .max(10)
        .parse(input);
      if (new Set(rows.map((r) => r.id)).size !== rows.length)
        throw new Error('Duplicate candidate');
      return rows
        .map((r) => ({ id: r.id, ...score(r.features) }))
        .sort((a, b) => b.score - a.score);
    },
  };
}

export async function loadApprovedModel() {
  const file = await open(artifactUrl, 'r');
  try {
    if (!(await file.stat()).isFile()) throw new Error('Invalid model file');
    const bytes = Buffer.alloc(maxBytes + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(
        bytes,
        offset,
        bytes.length - offset,
        null,
      );
      if (!bytesRead) break;
      offset += bytesRead;
    }
    return verifiedModel(bytes.subarray(0, offset));
  } finally {
    await file.close();
  }
}
