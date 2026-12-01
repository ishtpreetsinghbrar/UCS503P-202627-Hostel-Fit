export const activityFactors = {
  SEDENTARY_LIGHT: 155,
  MODERATE: 175,
  VIGOROUS: 220,
} as const;
export type ActivityLevel = keyof typeof activityFactors;
export type EstimatorSex = 'MALE_COEFFICIENT' | 'FEMALE_COEFFICIENT';
export type GoalKind = 'WEIGHT_LOSS' | 'MUSCLE_GAIN' | 'GENERAL_FITNESS';
export const estimatorName = 'Mifflin-St Jeor';
export const estimatorVersion = '1.0.0';
export const assumptionsVersion = 'hostelfit-adult-v1';
export const estimateAssumptions = [
  'General fitness estimate, not medical advice or a guaranteed outcome.',
  'Birth-year age is the completed age guaranteed before this year’s birthday; exact birthday is not collected.',
  'Equation coefficient is an estimator input, not gender identity.',
  'Activity factors approximate habitual lifestyle using population PAL categories, not measured individual expenditure.',
  'Not designed for pregnancy, breastfeeding, clinical nutrition or competitive endurance training.',
  'Goal adjustments are conservative product assumptions; values above the rejection boundary are not guaranteed suitable.',
] as const;
export interface CalorieTargetInput {
  ageYears: number;
  heightCm: number;
  weightKg: number;
  estimatorSex: EstimatorSex;
  activityLevel: ActivityLevel;
  goal: GoalKind;
}
export interface CalorieTargetResult {
  estimatedTargetKcal: number;
  maintenanceEstimateKcal: number;
  goalAdjustmentKcal: number;
  estimatorName: string;
  estimatorVersion: string;
  assumptionsVersion: string;
  assumptions: readonly string[];
}
export interface CalorieTargetEstimator {
  estimate(input: CalorieTargetInput): CalorieTargetResult;
}
export class EstimationError extends Error {
  constructor(
    readonly code:
      'INVALID_PROFILE_INPUT' | 'UNSUPPORTED_ESTIMATE' | 'INVALID_GOAL',
  ) {
    super(code);
  }
}
// Decimal text -> scaled integer: never silently round user measurements.
export function scaledMeasurement(
  value: number,
  precision: number,
  maximum: number,
): bigint {
  if (
    !Number.isFinite(value) ||
    value <= 0 ||
    value > maximum ||
    !/^\d+(?:\.\d+)?$/.test(String(value))
  )
    throw new EstimationError('INVALID_PROFILE_INPUT');
  const [whole, fraction = ''] = String(value).split('.');
  if (fraction.length > precision)
    throw new EstimationError('INVALID_PROFILE_INPUT');
  return (
    BigInt(whole!) * 10n ** BigInt(precision) +
    BigInt(fraction.padEnd(precision, '0'))
  );
}
export function ageFromBirthYear(birthYear: number, utcYear: number): number {
  const age = utcYear - birthYear - 1;
  // Both possible completed ages stay inside the original 19–78 study range.
  if (
    !Number.isInteger(birthYear) ||
    !Number.isInteger(utcYear) ||
    age < 19 ||
    age > 77
  )
    throw new EstimationError('INVALID_PROFILE_INPUT');
  return age;
}
export function isIanaTimezone(value: string): boolean {
  if (
    value.length > 100 ||
    (value !== 'UTC' && !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$/.test(value))
  )
    return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
const roundPositive = (value: bigint, denominator: bigint) =>
  Number((value + denominator / 2n) / denominator);
export class MifflinStJeorEstimator implements CalorieTargetEstimator {
  estimate(input: CalorieTargetInput): CalorieTargetResult {
    if (
      !Number.isInteger(input.ageYears) ||
      input.ageYears < 19 ||
      input.ageYears > 78 ||
      !Object.hasOwn(activityFactors, input.activityLevel) ||
      !['MALE_COEFFICIENT', 'FEMALE_COEFFICIENT'].includes(input.estimatorSex)
    )
      throw new EstimationError('INVALID_PROFILE_INPUT');
    const height = scaledMeasurement(input.heightCm, 2, 9999.99);
    const weight = scaledMeasurement(input.weightKg, 3, 9999.999);
    // REE units are 1/10,000 kcal. Exact simplified original equation.
    const resting =
      weight * 100n +
      height * 625n -
      BigInt(input.ageYears) * 50000n +
      (input.estimatorSex === 'MALE_COEFFICIENT' ? 50000n : -1610000n);
    if (resting <= 0) throw new EstimationError('UNSUPPORTED_ESTIMATE');
    const maintenanceEstimateKcal = roundPositive(
      resting * BigInt(activityFactors[input.activityLevel]),
      1000000n,
    );
    let goalAdjustmentKcal: number;
    switch (input.goal) {
      case 'GENERAL_FITNESS':
        goalAdjustmentKcal = 0;
        break;
      case 'WEIGHT_LOSS':
        goalAdjustmentKcal = -Math.min(
          250,
          roundPositive(BigInt(maintenanceEstimateKcal) * 10n, 100n),
        );
        break;
      case 'MUSCLE_GAIN':
        goalAdjustmentKcal = Math.min(
          150,
          roundPositive(BigInt(maintenanceEstimateKcal) * 5n, 100n),
        );
        break;
      default:
        throw new EstimationError('INVALID_GOAL');
    }
    const estimatedTargetKcal = maintenanceEstimateKcal + goalAdjustmentKcal;
    if (estimatedTargetKcal < 1000 || estimatedTargetKcal > 99999999)
      throw new EstimationError('UNSUPPORTED_ESTIMATE');
    return {
      estimatedTargetKcal,
      maintenanceEstimateKcal,
      goalAdjustmentKcal,
      estimatorName,
      estimatorVersion,
      assumptionsVersion,
      assumptions: estimateAssumptions,
    };
  }
}
