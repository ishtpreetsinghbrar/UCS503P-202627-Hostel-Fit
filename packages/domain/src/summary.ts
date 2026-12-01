import { calorieCents, calorieDecimal } from './meals';
export function compareTarget(
  target: string | null,
  intake: {
    knownCalories: string | null;
    calculationStatus: 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE';
  },
  hasMeals: boolean,
) {
  if (!hasMeals)
    return { status: 'NO_INTAKE_LOGS', remainingToTargetKcal: null };
  if (target === null)
    return { status: 'TARGET_UNAVAILABLE', remainingToTargetKcal: null };
  if (intake.knownCalories === null)
    return { status: 'INTAKE_UNAVAILABLE', remainingToTargetKcal: null };
  const difference = calorieCents(target) - calorieCents(intake.knownCalories);
  return {
    status: intake.calculationStatus,
    remainingToTargetKcal:
      difference < 0n
        ? '-' + calorieDecimal(-difference)
        : calorieDecimal(difference),
  };
}
