import { describe, expect, it } from 'vitest';
import {
  calculateMealIntake,
  calorieCents,
  mealDateAllowed,
  mealLocalDate,
} from './meals';
describe('trusted intake arithmetic', () => {
  it.each([
    [['125'], '125.00', 'COMPLETE', 0],
    [['280', '210', null], '490.00', 'PARTIAL', 1],
    [[null], null, 'UNAVAILABLE', 1],
    [[null, null], null, 'UNAVAILABLE', 2],
    [[], null, 'UNAVAILABLE', 0],
    [['0'], '0.00', 'COMPLETE', 0],
    [['0', null], '0.00', 'PARTIAL', 1],
    [['0.1', '0.2'], '0.30', 'COMPLETE', 0],
    [['125.99', '0.01'], '126.00', 'COMPLETE', 0],
    [['99999999.99', '99999999.99'], '199999999.98', 'COMPLETE', 0],
  ] as const)('aggregates %j', (values, total, status, missing) => {
    expect(calculateMealIntake(values)).toEqual({
      knownCalories: total,
      calculationStatus: status,
      loggedItemCount: values.length,
      missingNutritionItemCount: missing,
    });
  });
  it.each(['-1', 'NaN', 'Infinity', '1.234', '1e3', '', '.5'])(
    'rejects invalid trusted decimal %s',
    (value) => expect(() => calorieCents(value)).toThrow(),
  );
  it.each([
    ['2026-09-10', true],
    ['2026-09-03', true],
    ['2026-09-02', false],
    ['2026-09-11', false],
  ])('bounds backdating %s', (date, allowed) =>
    expect(mealDateAllowed(String(date), '2026-09-10')).toBe(allowed),
  );
  it('uses mess-local day at UTC boundary', () =>
    expect(
      mealLocalDate(new Date('2026-09-09T20:00:00Z'), 'Asia/Kolkata'),
    ).toBe('2026-09-10'));
});
