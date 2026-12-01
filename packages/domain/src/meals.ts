/** Exact hundredths of kcal; no scaling or rounding in the one-portion v1 flow. */
export function calorieCents(value: string): bigint {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value))
    throw new Error('Invalid calorie decimal');
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
}
export function calorieDecimal(value: bigint): string {
  if (value < 0n) throw new Error('Invalid calorie sum');
  return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
}
export function intakeSummary(
  knownSum: string,
  loggedItemCount: number,
  knownItemCount: number,
) {
  if (
    !Number.isSafeInteger(loggedItemCount) ||
    !Number.isSafeInteger(knownItemCount) ||
    knownItemCount < 0 ||
    loggedItemCount < knownItemCount
  )
    throw new Error('Invalid intake counts');
  const sum = calorieCents(knownSum);
  return {
    knownCalories: knownItemCount === 0 ? null : calorieDecimal(sum),
    calculationStatus:
      knownItemCount === 0
        ? ('UNAVAILABLE' as const)
        : knownItemCount === loggedItemCount
          ? ('COMPLETE' as const)
          : ('PARTIAL' as const),
    loggedItemCount,
    missingNutritionItemCount: loggedItemCount - knownItemCount,
  };
}
export function calculateMealIntake(calories: readonly (string | null)[]) {
  const known = calories.filter((value): value is string => value !== null);
  return intakeSummary(
    calorieDecimal(known.reduce((sum, value) => sum + calorieCents(value), 0n)),
    calories.length,
    known.length,
  );
}
export function mealLocalDate(instant: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function mealDateAllowed(date: string, today: string): boolean {
  const difference =
    (Date.parse(today + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) /
    86400000;
  return Number.isInteger(difference) && difference >= 0 && difference <= 7;
}
