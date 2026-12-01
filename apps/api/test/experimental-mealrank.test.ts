import { createHash } from 'node:crypto';
import { researchObservation } from '@hostelfit/contracts';
import observation from '../../../ml/reference/experimental-v02/observation-example.json' with { type: 'json' };
import { describe, it, expect } from 'vitest';
import gold from '../../../ml/reference/experimental-v02/parity.json' with { type: 'json' };
it('parses the fictional observation using the Phase 13A export contract', () => {
  expect(researchObservation.parse(observation)).toEqual(observation);
});
import {
  readExperimental,
  optionalExperimental,
  rankExperimental,
  additiveContributions,
  experimentalFeatures,
} from '../src/modules/mealrank/experimental.js';
describe.each(Object.entries(gold))('%s offline inference', (kind, g) => {
  const model = readExperimental(g.raw, g.sha);
  const rows = g.candidates;
  it('matches independently saved Python order and scores', () => {
    const result = rankExperimental(rows, true, model);
    expect(result.order).toEqual(g.result.order);
    result.scores.forEach((score, i) => {
      expect(Math.abs(score - g.result.scores[i]!)).toBeLessThan(1e-10);
      if (kind !== 'neural') {
        const { terms, bias } = additiveContributions(model, rows[i]!.x);
        expect(terms.reduce((s, x) => s + x, bias)).toBeCloseTo(score, 12);
      }
    });
  });
  it('preserves eligibility, fallback order and privacy', () => {
    const rank = (items: typeof rows) => rankExperimental(items, true, model);
    expect(rank(rows.map((r) => ({ ...r, available: false }))).order).toEqual(
      [],
    );
    expect(rank(rows.map((r) => ({ ...r, published: false }))).reason).toBe(
      'INSUFFICIENT_CANDIDATES',
    );
    expect(rankExperimental(rows, false, model).reason).toBe('NO_CONSENT');
    expect(rankExperimental(rows, true, null).reason).toBe('NO_MODEL');
    expect(rank(rows.map((r) => ({ ...r, known: false }))).reason).toBe(
      'UNKNOWN_FOOD',
    );
    expect(rank(rows.map((r) => ({ ...r, x: [Infinity] }))).reason).toBe(
      'INVALID_FEATURES',
    );
    expect(rank(rows.map((r) => ({ ...r, id: 'duplicate' }))).reason).toBe(
      'INCONSISTENT',
    );
    expect(rank(rows.map((r) => ({ ...r, x: rows[0]!.x }))).reason).toBe(
      'TIED',
    );
    expect(
      rank(rows.map((r) => ({ ...r, x: [1, 0, 0, 0, 0, 1, 0, 0, 0] }))).reason,
    ).toBe('MISSING_HISTORY');
  });
  it('rejects changed bytes and rehashed unsupported artifacts', () => {
    expect(
      rankExperimental(rows, true, optionalExperimental(g.raw + ' ', g.sha))
        .reason,
    ).toBe('NO_MODEL');
    expect(() => readExperimental(g.raw + ' ', g.sha)).toThrow();
    for (const change of [
      { version: 'other' },
      { feature: 'other' },
      { dimensions: [1, 1] },
      { activations: ['tanh'] },
      { layers: [{ b: [0], w: [[null]] }] },
    ]) {
      const raw = JSON.stringify({ ...JSON.parse(g.raw), ...change });
      expect(() =>
        readExperimental(raw, createHash('sha256').update(raw).digest('hex')),
      ).toThrow();
    }
  });
});
it('encodes earlier explicit feedback and distinguishes missing from neutral', () => {
  expect(
    experimentalFeatures(
      'LUNCH',
      [
        { day: 1, rating: -1 },
        { day: 3, rating: 1 },
      ],
      6,
    ),
  ).toEqual([0, 1, 0, 0, 1, 0, 0.2, 0.25, 0]);
  expect(experimentalFeatures('BREAKFAST', [], 2)).toEqual([
    1, 0, 0, 0, 0, 1, 0, 0, 0,
  ]);
  expect(() =>
    experimentalFeatures('DINNER', [{ day: 3, rating: 0 }], 3),
  ).toThrow();
});
