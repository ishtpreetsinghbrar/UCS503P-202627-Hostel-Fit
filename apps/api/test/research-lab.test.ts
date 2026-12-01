import { expect, it } from 'vitest';
import { labInput, labSeeds, labKinds } from '@hostelfit/contracts';
import {
  loadLaboratory,
  simulate,
} from '../src/modules/mealrank/laboratory.js';
import { buildApp } from '../src/app.js';
import { parseServerEnv } from '../src/config/env.js';
const input = labInput.parse({
  period: 'DINNER',
  seed: 41,
  items: [-1, 1, 0].map((rating, i) => ({
    id: ['A', 'B', 'C'][i],
    history: [{ day: 28, rating }],
    published: true,
    available: true,
  })),
});
it.each(labSeeds)(
  'verifies current artifacts and compares identical fictional choices for seed %i',
  async (seed) => {
    const lab = await loadLaboratory();
    const run = lab.benchmark!.runs.find((r) => r.seed === seed)!;
    const output = simulate({ ...input, seed }, lab);
    expect(output).toEqual(simulate({ ...input, seed }, lab));
    expect(output.methods).toHaveLength(5);
    for (const kind of labKinds) {
      const model = lab.models.find(
        (m) => m.seed === seed && m.kind === kind,
      )!.model!;
      const method = output.methods.find((m) => m.name === kind)!;
      expect(run.training[kind]!.trace).toHaveLength(
        run.training[kind]!.epochs,
      );
      expect([...method.order].sort()).toEqual(output.original);
      expect(method.reason).toBeNull();
      method.details.forEach((d, j) => {
        expect(d.activations.at(-1)![0]).toBeCloseTo(method.scores[j]!, 12);
        if (kind !== 'neural')
          expect(d.terms.reduce((s, v) => s + v, d.bias!)).toBeCloseTo(
            method.scores[j]!,
            12,
          );
        else {
          expect(d.activations.map((a) => a.length)).toEqual([8, 4, 1]);
          model.layers[0]!.b.forEach((bias, k) =>
            expect(d.activations[0]![k]).toBe(
              Math.max(
                0,
                d.features.reduce(
                  (s, v, i) => s + v * model.layers[0]!.w[i]![k]!,
                  bias,
                ),
              ),
            ),
          );
        }
      });
    }
  },
);
it('fails closed on missing reports and corrupt models', async () => {
  const absent = await loadLaboratory(async () => {
    throw Error('missing');
  });
  expect(absent.benchmark).toBeNull();
  expect(simulate(input, absent).methods[2]!.reason).toBe('NO_MODEL');
  const { readFile } = await import('node:fs/promises');
  const damaged = await loadLaboratory(async (name) =>
    name.endsWith('linear.json')
      ? '{}'
      : readFile(
          new URL(
            '../../../ml/reference/experimental-v02/' + name,
            import.meta.url,
          ),
          'utf8',
        ),
  );
  expect(
    damaged.models
      .filter((m) => m.kind === 'linear')
      .every((m) => m.model === null),
  ).toBe(true);
});
it('rejects arbitrary IDs, invalid seeds, oversized slates and nonhistorical ratings', () => {
  for (const change of [
    { seed: 2 },
    { path: 'external' },
    { items: [...input.items, ...input.items] },
    { items: [{ ...input.items[0], id: 'other' }] },
    { items: [{ ...input.items[0], history: [{ day: 30, rating: 1 }] }] },
  ])
    expect(labInput.safeParse({ ...input, ...change }).success).toBe(false);
});
it('preserves cold start, unsupported inputs, unknown food and availability', async () => {
  const lab = await loadLaboratory();
  for (const [change, reason] of [
    [{ history: [] }, 'MISSING_HISTORY'],
    [{ history: null }, 'INVALID_FEATURES'],
    [{ id: 'NEW' }, 'UNKNOWN_FOOD'],
  ] as const) {
    const result = simulate(
      labInput.parse({
        ...input,
        items: [{ ...input.items[0], ...change }, input.items[1]],
      }),
      lab,
    );
    expect(result.methods[2]!.reason).toBe(reason);
    expect(result.methods[2]!.order).toEqual(result.original);
  }
  const result = simulate(
    {
      ...input,
      items: input.items.map((r, i) => ({ ...r, published: i !== 0 })),
    },
    lab,
  );
  expect(result.original).toEqual(['B', 'C']);
});
it('omits experimental routes when development flag is off', async () => {
  const app = await buildApp(
    parseServerEnv({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
      CSRF_SECRET: '0123456789abcdef'.repeat(4),
    }),
    { logger: false },
  );
  try {
    expect((await app.inject('/api/v1/admin/ai-lab/research')).statusCode).toBe(
      404,
    );
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/admin/ai-lab/simulate',
        })
      ).statusCode,
    ).toBe(404);
  } finally {
    await app.close();
  }
});
