import { describe, expect, it } from 'vitest';
import { assess, fixture } from '../scripts/pilot-quality.js';
describe('synthetic pilot readiness assessment', () => {
  it('excludes competing receipts that exceed the daily burden limit', () => {
    const f = fixture();
    f.prompts.push({ ...f.prompts[0]!, id: 'fixture-second-invitation' });
    expect(assess(f)).toMatchObject({
      raw: 19,
      eligibleExposures: 17,
      exclusions: { dailyPromptLimit: 2 },
    });
  });
  it('reconciles raw exposures, explicit labels and optional missing responses', () => {
    expect(assess(fixture())).toMatchObject({
      source: 'SYNTHETIC_TEST',
      raw: 18,
      eligibleExposures: 18,
      eligibleFeedback: 12,
      directional: 9,
      equal: 3,
      skipped: 3,
      missing: 3,
      excluded: 0,
      participants: 6,
      uniqueFoods: 3,
      coverageDates: 3,
      observationDays: { min: 15, max: 15 },
      laterExposures: 6,
      laterWithUnseenFood: 6,
      sparseAtCutoff: 6,
    });
  });
  it('excludes every withdrawn, wrong-version, pre-grant and pre-enrollment record', () => {
    for (const change of [
      { withdrawn: true },
      { notice: 2 },
      { sharedNotice: 2 },
      { pilot: 'another-pilot' },
      { adult: false },
      { activeStudent: false },
      { enrollment: '2030-03-01' },
      { grant: '2030-03-01' },
    ]) {
      const f = fixture();
      Object.assign(f.entries[0]!, change);
      expect(assess(f)).toMatchObject({
        excluded: 3,
        participants: 5,
        exclusions: { ineligibleConsent: 3 },
      });
    }
  });
  it('quarantines all conflicting copies and counts exact retries once', () => {
    const f = fixture();
    const [a, b] = f.prompts;
    f.prompts.push({ ...a! }, { ...b!, choice: 'B' });
    expect(assess(f)).toMatchObject({
      raw: 20,
      eligibleExposures: 17,
      excluded: 3,
      exclusions: { duplicateDelivery: 1, conflictingPrompt: 2 },
    });
  });
  it('requires two distinct available candidates in the published period', () => {
    for (const mutate of [
      (f: ReturnType<typeof fixture>) => {
        f.menus[0]!.published = false;
      },
      (f: ReturnType<typeof fixture>) => {
        f.menus[0]!.available = [];
      },
      (f: ReturnType<typeof fixture>) => {
        f.menus[0]!.period = 'SNACK';
      },
    ]) {
      const f = fixture();
      mutate(f);
      expect(assess(f)).toMatchObject({
        excluded: 6,
        exclusions: { incomparableExposure: 6 },
      });
    }
    const f = fixture();
    f.prompts[0]!.pair = ['fixture-dal', 'fixture-dal'];
    expect(assess(f)).toMatchObject({ excluded: 1 });
  });
  it('checks the local exposure day across Kolkata midnight and ignores future responses', () => {
    const f = fixture();
    const p = f.prompts[3]!;
    p.shown = '2030-02-01T18:30:00Z';
    p.answered = '2030-02-01T18:31:00Z';
    expect(assess(f)).toMatchObject({
      exclusions: { incomparableExposure: 1 },
    });
    p.shown = '2030-02-01T18:29:59Z';
    expect(assess(f)).toMatchObject({ excluded: 0 });
    p.answered = '2031-01-01';
    expect(assess(f)).toMatchObject({ exclusions: { invalidTiming: 1 } });
  });
  it('suppresses small populations and complementary period breakdowns', () => {
    const f = fixture();
    f.prompts = f.prompts.filter(
      (p) => p.period !== 'DINNER' || p.owner === f.entries[0]!.owner,
    );
    expect(assess(f)).toMatchObject({ periodCoverage: null });
    f.entries = f.entries.slice(0, 4);
    expect(assess(f)).toEqual({
      source: 'SYNTHETIC_TEST',
      status: 'SUPPRESSED',
    });
  });
  it('refuses participant provenance and returns no person or prompt identifiers', () => {
    const f = fixture();
    expect(JSON.stringify(assess(f))).not.toContain('fixture-person');
    expect(() =>
      assess({ ...f, source: 'PARTICIPANT_DERIVED' as never }),
    ).toThrow();
  });
});
