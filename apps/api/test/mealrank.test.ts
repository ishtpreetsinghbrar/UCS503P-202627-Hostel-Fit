import { readFile } from 'node:fs/promises';
import { describe, it, expect, vi } from 'vitest';
import { demo, fixtures, requireDemo } from '../src/modules/mealrank/demo.js';
import {
  loadApprovedModel,
  verifiedModel,
} from '../src/modules/mealrank/model.js';
import cases from './mealrank-goldens.json' with { type: 'json' };

const input = (items: unknown) => ({
  source: 'SYNTHETIC_DATA',
  period: 'BREAKFAST',
  items,
});
const available = (items: typeof fixtures.history) =>
  items.map((i) => ({ ...i, available: true }));
describe('MealRank synthetic inference', () => {
  it.each(cases)('matches Python $name', async (c) => {
    const model = await loadApprovedModel();
    const rows = model.rank(c.rows);
    expect(rows.map((r) => r.id)).toEqual(c.ranked.map((r) => r[0]));
    rows.forEach((r, i) =>
      expect(Math.abs(r.score - c.ranked[i]![1]!)).toBeLessThanOrEqual(1e-12),
    );
    expect(model.rank(c.rows)).toEqual(rows);
    if (c.p !== null)
      expect(
        Math.abs(model.compare(c.rows[0]!.features, c.rows[1]!.features) - c.p),
      ).toBeLessThanOrEqual(1e-12);
  });
  it('rejects changed bytes, versions, nonfinite or missing weights and oversized artifacts', async () => {
    const raw = await readFile(
      new URL('../../../ml/reference/v0.1/model.json', import.meta.url),
    );
    const original = JSON.parse(raw.toString());
    for (const invalid of [
      Buffer.alloc(65537),
      Buffer.from('!'),
      Buffer.from(raw.toString() + ' '),
      ...[
        { ...original, version: '1' },
        { ...original, weights: [] },
        { ...original, weights: Array(48).fill(null) },
      ].map((v) => Buffer.from(JSON.stringify(v))),
      Buffer.from(
        raw.toString().replace(/"weights":\[[^,]+/, '"weights":[1e999'),
      ),
    ])
      expect(() => verifiedModel(invalid)).toThrow();
  });
  it('bounds and validates vectors and candidate lists', async () => {
    const model = await loadApprovedModel();
    for (const v of [
      [],
      Array(47).fill(0),
      ...[NaN, Infinity, -Infinity, 8.1, '1'].map((n) => Array(48).fill(n)),
    ])
      expect(() => model.score(v)).toThrow();
    const row = { id: 0, features: Array(48).fill(0) };
    for (const list of [[row, row], Array(11).fill(row), [{ ...row, id: -1 }]])
      expect(() => model.rank(list)).toThrow();
  });
  it('explains actual contributions and reproduces the Python breakfast encoding offline', async () => {
    const network = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('offline'));
    try {
      const result = await demo(input(available(fixtures.history)));
      expect(result.reason).toBeNull();
      const item = result.rows.find((r) => r.id === 0)!;
      expect(item.score).toBeCloseTo(1.528670410986806, 12);
      const model = await loadApprovedModel();
      expect(item.factors).toEqual(
        model.score(cases[0]!.rows[1]!.features).factors,
      );
      const v = Array(48).fill(0);
      v[0] = 2;
      expect(model.score(v).factors).toEqual([
        { feature: 'food:0', value: model.score(v).score },
      ]);
      expect(network).not.toHaveBeenCalled();
    } finally {
      network.mockRestore();
    }
  });
  it.each(
    [
      [],
      available(fixtures.history.slice(0, 1)),
      available(fixtures.cold),
      available(fixtures.unknown),
    ].map((items) => ({ items })),
  )('preserves order for unsupported menus %#', async ({ items }) => {
    const result = await demo(input(items));
    expect(result.reason).toBeTruthy();
    expect(result.rows.map((r) => r.id)).toEqual(items.map((i) => i.id));
    expect(result.rows.every((r) => r.score === null)).toBe(true);
  });
  it('returns a safe ordered fallback after load or inference failure', async () => {
    for (const loader of [
      async () => {
        throw Error('private detail');
      },
      async () => ({
        ...(await loadApprovedModel()),
        rank: () => {
          throw Error('private detail');
        },
      }),
    ]) {
      const r = await demo(input(available(fixtures.history)), loader);
      expect(r.rows.map((i) => i.id)).toEqual([1, 0, 2]);
      expect(r.reason).toBe('Model unavailable or incompatible');
      expect(JSON.stringify(r)).not.toContain('private detail');
    }
  });
  it('rejects owner selectors, real IDs, unavailable candidates and extra input', async () => {
    const [row] = available(fixtures.history);
    for (const payload of [
      { ...input([]), userId: 'foreign' },
      { ...input([]), modelPath: 'other' },
      input([{ ...row, id: 'uuid' }]),
      input([{ ...row, available: false }]),
      input(Array(11).fill(row)),
      input([{ ...row, count: 1001 }]),
      { ...input([]), source: 'REAL' },
    ])
      await expect(demo(payload)).rejects.toThrow();
  });
  it('requires explicit development opt-in', () => {
    for (const mode of [undefined, 'production', 'test', 'development'])
      for (const flag of [undefined, 'true', '0', '1']) {
        const call = () =>
          requireDemo({ NODE_ENV: mode, HOSTELFIT_MEALRANK_DEMO: flag });
        if (mode === 'development' && flag === '1') expect(call).not.toThrow();
        else expect(call).toThrow();
      }
  });
});
