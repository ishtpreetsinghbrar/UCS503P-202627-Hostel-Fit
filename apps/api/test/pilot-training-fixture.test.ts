import { describe, expect, it } from 'vitest';
import {
  fictionalDataset,
  prepare,
} from '../scripts/pilot-training-fixture.js';
describe('sealed pilot training fixture', () => {
  it('rejects incompatible schemas, private fields and non-synthetic provenance', () => {
    const d = fictionalDataset();
    for (const change of [
      { schema: 'ratings-v1' },
      { source: 'PARTICIPANT_DERIVED' },
      { email: 'forbidden' },
    ])
      expect(() => prepare({ ...d, ...change })).toThrow();
  });
  it('keeps only continuing eligible consent and validated exposures', () => {
    const d = fictionalDataset(),
      result = prepare(d);
    expect(result.counts.exclusions).toEqual({
      ineligibleConsent: 36,
      duplicateDelivery: 1,
      conflictingPrompt: 2,
      incomparableExposure: 1,
      invalidTiming: 1,
    });
    const forbidden = new Set(
      d.entries
        .filter((e) => e.withdrawn || e.notice !== 1)
        .map((e) => e.owner),
    );
    expect(result.rows.some((r) => forbidden.has(r.owner))).toBe(false);
    expect(
      Object.keys(result.cohorts).some((owner) => forbidden.has(owner)),
    ).toBe(false);
    expect(result.grades.some((r) => forbidden.has(r.owner))).toBe(false);
    expect(result.counts.gradeExclusions.invalidGradeTime).toBe(1);
  });
  it('rejects unpublished choices and directly associated grades', () => {
    const d = fictionalDataset();
    d.menus[2]!.published = false;
    const r = prepare(d);
    expect(r.rows.some((p) => p.day === d.menus[2]!.day)).toBe(false);
    const good = new Set(r.rows.map((p) => p.id));
    expect(r.grades.every((g) => good.has(g.receipt))).toBe(true);
  });
  it('quarantines ambiguous explicit grade receipts', () => {
    const d = fictionalDataset();
    d.grades.push({ ...d.grades[0]! });
    expect(prepare(d).counts.gradeExclusions.ambiguousGrade).toBe(2);
  });
});
