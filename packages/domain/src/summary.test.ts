import { expect, it } from 'vitest';
import { compareTarget } from './summary';
it.each([
  ['2000.00', '400.00'],
  ['2400.00', '0.00'],
  ['2500.00', '-100.00'],
  ['2400.01', '-0.01'],
])('compares %s exactly', (knownCalories, remainingToTargetKcal) => {
  expect(
    compareTarget(
      '2400.00',
      { knownCalories, calculationStatus: 'COMPLETE' },
      true,
    ),
  ).toEqual({ status: 'COMPLETE', remainingToTargetKcal });
});
