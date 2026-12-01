import { expect, it } from 'vitest';
import { StandardMetExpenditureEstimator } from './workouts';
const estimator = new StandardMetExpenditureEstimator();
it.each([
  ['3.80', '90', '30', '171.00'],
  ['3.80', '80', '30', '152.00'],
  ['8', '90', '30', '360.00'],
  ['3.50', '90', '30', '157.50'],
  ['1', '60', '1', '1.00'],
  ['1', '90', '0.01', '0.02'],
  ['1', '89', '0.01', '0.01'],
  ['1', '91', '0.01', '0.02'],
  ['0.01', '0.001', '0.01', '0.00'],
  ['99.99', '9999.999', '1440', '23997597.60'],
  ['3.8', '90.123', '30.25', '172.66'],
])(
  'exact MET=%s kg=%s minutes=%s',
  (met, weightKg, durationMinutes, expected) => {
    expect(estimator.estimate({ met, weightKg, durationMinutes })).toEqual({
      estimatedCaloriesBurned: expected,
      estimatorName: 'Standard MET gross',
      estimatorVersion: '1.0.0',
      assumptionsVersion: 'standard-met-gross-v1',
    });
  },
);
it.each(['0', '-1', 'NaN', 'Infinity', '1e3', '1.001', '1440.01'])(
  'rejects duration %s',
  (durationMinutes) =>
    expect(() =>
      estimator.estimate({ met: '3.8', weightKg: '90', durationMinutes }),
    ).toThrow(),
);
it.each(['0', '-1', 'NaN', '10000', '80.0001'])(
  'rejects weight %s',
  (weightKg) =>
    expect(() =>
      estimator.estimate({ met: '3.8', weightKg, durationMinutes: '30' }),
    ).toThrow(),
);
it.each(['0', '-1', 'NaN', '100', '3.801'])('rejects MET %s', (met) =>
  expect(() =>
    estimator.estimate({ met, weightKg: '90', durationMinutes: '30' }),
  ).toThrow(),
);
