import { calorieDecimal } from './meals';
export const workoutEstimatorName = 'Standard MET gross';
export const workoutEstimatorVersion = '1.0.0';
export const workoutAssumptionsVersion = 'standard-met-gross-v1';
export const workoutEstimateNotice =
  'Estimated gross energy for logged workouts, including resting energy during their duration; not total daily energy expenditure or a calorie-balance adjustment.';
export interface ActivityExpenditureInput {
  met: string;
  weightKg: string;
  durationMinutes: string;
}
export interface ActivityExpenditureResult {
  estimatedCaloriesBurned: string;
  estimatorName: string;
  estimatorVersion: string;
  assumptionsVersion: string;
}
export interface ActivityExpenditureEstimator {
  estimate(input: ActivityExpenditureInput): ActivityExpenditureResult;
}
export class WorkoutEstimationError extends Error {}
function fixed(value: string, places: number, maximum: bigint): bigint {
  if (!new RegExp('^\\d+(?:\\.\\d{1,' + places + '})?$').test(value))
    throw new WorkoutEstimationError('Invalid estimator input');
  const [whole, fraction = ''] = value.split('.');
  const scaled =
    BigInt(whole!) * 10n ** BigInt(places) +
    BigInt(fraction.padEnd(places, '0'));
  if (scaled <= 0n || scaled > maximum)
    throw new WorkoutEstimationError('Unsupported estimator input');
  return scaled;
}
export class StandardMetExpenditureEstimator implements ActivityExpenditureEstimator {
  estimate(input: ActivityExpenditureInput): ActivityExpenditureResult {
    const met = fixed(input.met, 2, 9999n),
      weight = fixed(input.weightKg, 3, 9999999n),
      minutes = fixed(input.durationMinutes, 2, 144000n);
    // kcal cents = (MET*100)*(kg*1000)*(minutes*100) / 6,000,000.
    // Keep the rational exact until final half-up rounding to hundredths.
    const numerator = met * weight * minutes,
      denominator = 6000000n;
    const cents = (numerator + denominator / 2n) / denominator;
    return {
      estimatedCaloriesBurned: calorieDecimal(cents),
      estimatorName: workoutEstimatorName,
      estimatorVersion: workoutEstimatorVersion,
      assumptionsVersion: workoutAssumptionsVersion,
    };
  }
}
