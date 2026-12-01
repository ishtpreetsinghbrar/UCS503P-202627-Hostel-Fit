import { describe, expect, it } from 'vitest';
import {
  MifflinStJeorEstimator,
  ageFromBirthYear,
  isIanaTimezone,
  scaledMeasurement,
  estimatorVersion,
  EstimationError,
} from './calorie-target';
import type { CalorieTargetInput, ActivityLevel } from './calorie-target';
const engine = new MifflinStJeorEstimator();
const input: CalorieTargetInput = {
  ageYears: 25,
  heightCm: 180,
  weightKg: 80,
  estimatorSex: 'MALE_COEFFICIENT',
  activityLevel: 'SEDENTARY_LIGHT',
  goal: 'GENERAL_FITNESS',
};
describe('versioned calorie target domain', () => {
  it('matches a manually calculated male example: REE 1805, maintenance 2797.75', () =>
    expect(engine.estimate(input).estimatedTargetKcal).toBe(2798));
  it('matches a manually calculated female example: REE 1639, maintenance 2540.45', () =>
    expect(
      engine.estimate({ ...input, estimatorSex: 'FEMALE_COEFFICIENT' })
        .estimatedTargetKcal,
    ).toBe(2540));
  it.each<[ActivityLevel, number]>([
    ['SEDENTARY_LIGHT', 2798],
    ['MODERATE', 3159],
    ['VIGOROUS', 3971],
  ])('maps %s to a trusted activity factor', (activityLevel, result) =>
    expect(
      engine.estimate({ ...input, activityLevel }).maintenanceEstimateKcal,
    ).toBe(result),
  );
  it('caps weight loss at 250 kcal', () =>
    expect(engine.estimate({ ...input, goal: 'WEIGHT_LOSS' })).toMatchObject({
      goalAdjustmentKcal: -250,
      estimatedTargetKcal: 2548,
    }));
  it('uses ten percent for a smaller maintenance estimate', () =>
    expect(
      engine.estimate({
        ...input,
        weightKg: 55,
        heightCm: 160,
        goal: 'WEIGHT_LOSS',
      }),
    ).toMatchObject({
      maintenanceEstimateKcal: 2217,
      goalAdjustmentKcal: -222,
      estimatedTargetKcal: 1995,
    }));
  it('uses five percent for muscle gain', () =>
    expect(engine.estimate({ ...input, goal: 'MUSCLE_GAIN' })).toMatchObject({
      goalAdjustmentKcal: 140,
      estimatedTargetKcal: 2938,
    }));
  it('caps surplus at 150 kcal', () =>
    expect(
      engine.estimate({
        ...input,
        activityLevel: 'VIGOROUS',
        goal: 'MUSCLE_GAIN',
      }).goalAdjustmentKcal,
    ).toBe(150));
  it('keeps general fitness at maintenance', () => {
    const r = engine.estimate(input);
    expect(r.estimatedTargetKcal).toBe(r.maintenanceEstimateKcal);
    expect(r.goalAdjustmentKcal).toBe(0);
  });
  it('is deterministic and leaves the input unchanged', () => {
    const copy = structuredClone(input);
    expect(engine.estimate(input)).toEqual(engine.estimate(input));
    expect(input).toEqual(copy);
  });
  it('returns estimator version and explicit assumptions', () =>
    expect(engine.estimate(input)).toMatchObject({
      estimatorVersion,
      assumptions: expect.arrayContaining([
        expect.stringContaining('not medical advice'),
      ]),
    }));
  it('uses exact decimal measurement scaling', () => {
    expect(scaledMeasurement(70.123, 3, 9999.999)).toBe(70123n);
    expect(scaledMeasurement(180.01, 2, 9999.99)).toBe(18001n);
  });
  it('rounds exact half kcal upward', () =>
    expect(
      engine.estimate({ ...input, heightCm: 180.8, activityLevel: 'MODERATE' })
        .maintenanceEstimateKcal,
    ).toBe(3168));
  it.each([0, -1, NaN, Infinity, 1e100, 80.0001])(
    'rejects invalid weight %s',
    (weightKg) =>
      expect(() => engine.estimate({ ...input, weightKg })).toThrow(
        EstimationError,
      ),
  );
  it.each([0, -1, Infinity, 180.001])('rejects invalid height %s', (heightCm) =>
    expect(() => engine.estimate({ ...input, heightCm })).toThrow(
      EstimationError,
    ),
  );
  it.each([18, 79, 25.5, NaN])('rejects unsupported age %s', (ageYears) =>
    expect(() => engine.estimate({ ...input, ageYears })).toThrow(
      EstimationError,
    ),
  );
  it.each(['activityLevel', 'estimatorSex', 'goal'] as const)(
    'rejects an unknown %s',
    (field) =>
      expect(() =>
        engine.estimate({ ...input, [field]: 'constructor' }),
      ).toThrow(EstimationError),
  );
  it.each([
    'heightCm',
    'weightKg',
    'ageYears',
    'activityLevel',
    'estimatorSex',
  ] as const)('does not default missing %s', (field) => {
    const missing = { ...input };
    delete (missing as Partial<CalorieTargetInput>)[field];
    expect(() => engine.estimate(missing)).toThrow(EstimationError);
  });
  it('rejects negative resting energy instead of producing a target', () =>
    expect(() =>
      engine.estimate({ ...input, heightCm: 1, weightKg: 1 }),
    ).toThrow('UNSUPPORTED_ESTIMATE'));
  it('rejects sub-boundary estimates without clamping', () =>
    expect(() =>
      engine.estimate({ ...input, heightCm: 90, weightKg: 10 }),
    ).toThrow('UNSUPPORTED_ESTIMATE'));
  it('derives guaranteed completed age without collecting birthday', () =>
    expect(ageFromBirthYear(2000, 2026)).toBe(25));
  it.each([2007, 2008, 2027, 1947, 2000.5])(
    'rejects unsupported birth year %s',
    (year) =>
      expect(() => ageFromBirthYear(year, 2026)).toThrow(EstimationError),
  );
  it('accepts both supported birth-year boundaries', () => {
    expect(ageFromBirthYear(2006, 2026)).toBe(19);
    expect(ageFromBirthYear(1948, 2026)).toBe(77);
  });
  it.each(['UTC', 'Asia/Kolkata', 'Europe/London', 'America/New_York'])(
    'accepts IANA timezone %s',
    (zone) => expect(isIanaTimezone(zone)).toBe(true),
  );
  it.each(['', '+05:30', 'GMT+5', 'Mars/City', ' UTC'])(
    'rejects timezone %s',
    (zone) => expect(isIanaTimezone(zone)).toBe(false),
  );
});
