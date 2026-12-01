import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import { pathToFileURL } from 'node:url';
import * as c from '@hostelfit/contracts';
import {
  experimentalFeatures,
  readExperimental,
  rankExperimental,
  forwardLayers,
  additiveContributions,
} from './experimental.js';

const root = new URL(
  process.env.HOSTELFIT_CLOUD_LAB === '1'
    ? 'dist/mealrank-reference/experimental-v02/'
    : '../../ml/reference/experimental-v02/',
  pathToFileURL(findPackageJSON(import.meta.url)!),
);
const reportDigest =
  '2557fa5573f7ff43c5b3f650bdc6f2dcb7a411b980a0d5086f00f97fcad0c67b';
async function boundedRead(name: string, max: number) {
  const handle = await open(new URL(name, root), 'r');
  try {
    if (!(await handle.stat()).isFile()) throw Error('Invalid artifact source');
    const buffer = Buffer.alloc(max + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        length,
        buffer.length - length,
        null,
      );
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > max) throw Error('Size limit');
    return buffer.subarray(0, length).toString('utf8');
  } finally {
    await handle.close();
  }
}
export async function loadLaboratory(read = boundedRead) {
  let benchmark;
  try {
    const raw = await read('benchmark.json', 160000);
    if (createHash('sha256').update(raw).digest('hex') !== reportDigest)
      throw Error('Report integrity');
    benchmark = c.labBenchmark.parse(JSON.parse(raw));
  } catch {
    return { benchmark: null, models: [] };
  }
  const models = await Promise.all(
    benchmark.runs.flatMap((run) =>
      c.labKinds.map(async (kind) => {
        const seed = run.seed;
        try {
          const model = readExperimental(
            await read('models/' + seed + '/' + kind + '.json', 65536),
            run.training[kind]!.sha256,
          );
          if (model.kind !== kind || model.seed !== seed)
            throw Error('Model identity');
          return { seed, kind, model };
        } catch {
          return { seed, kind, model: null };
        }
      }),
    ),
  );
  return { benchmark, models };
}
let cached: ReturnType<typeof loadLaboratory> | undefined;
export const laboratory = () => (cached ??= loadLaboratory());

export function simulate(
  input: c.LabInput,
  lab: Awaited<ReturnType<typeof loadLaboratory>>,
): c.LabResult {
  const items = input.items
    .filter((i) => i.available && i.published)
    .map((i) => ({
      ...i,
      known: i.id !== 'NEW',
      x:
        i.history === null
          ? []
          : experimentalFeatures(
              input.period,
              i.history.map(({ day, rating }) => {
                if (rating !== -1 && rating !== 0 && rating !== 1) {
                  throw new Error('Invalid history rating');
                }
                return { day, rating };
              }),
              30,
            ),
    }));
  const original = items.map((i) => i.id);
  const history = items.map((i) => i.x[4] ?? 0);
  const reason = items.some((i) => !i.x.length)
    ? 'INVALID_FEATURES'
    : items.some((i) => i.x[5])
      ? 'MISSING_HISTORY'
      : items.length < 2
        ? 'INSUFFICIENT_CANDIDATES'
        : new Set(history).size === 1
          ? 'TIED'
          : null;
  const methods: c.LabResult['methods'] = [
    {
      name: 'published',
      order: original,
      scores: [],
      reason: null,
      details: [],
    },
    {
      name: 'history',
      order: reason
        ? original
        : [...items].sort((a, b) => b.x[4]! - a.x[4]!).map((i) => i.id),
      scores: reason ? [] : history,
      reason,
      details: [],
    },
  ];
  for (const kind of c.labKinds) {
    const model =
      lab.models.find((m) => m.kind === kind && m.seed === input.seed)?.model ??
      null;
    const ranked = rankExperimental(items, true, model);
    methods.push({
      name: kind,
      ...ranked,
      details:
        !model || ranked.reason
          ? []
          : items.map((i) => {
              const contribution =
                kind === 'neural' ? null : additiveContributions(model, i.x);
              return {
                id: i.id,
                features: i.x,
                terms: contribution?.terms ?? [],
                bias: contribution?.bias ?? null,
                activations: forwardLayers(model, i.x).slice(1),
              };
            }),
    });
  }
  return { seed: input.seed, original, methods };
}
