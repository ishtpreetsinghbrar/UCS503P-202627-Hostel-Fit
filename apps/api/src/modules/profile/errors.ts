const errors = {
  INVALID_PROFILE_INPUT: [400, 'Invalid profile input'],
  INVALID_TIMEZONE: [400, 'Invalid timezone'],
  INVALID_GOAL: [400, 'Invalid fitness goal'],
  PROFILE_INCOMPLETE: [
    409,
    'Complete the required profile fields to obtain an estimate',
  ],
  GOAL_NOT_SET: [409, 'Select a fitness goal to obtain an estimate'],
  TARGET_RECALCULATION_REQUIRED: [
    409,
    'Recalculate the estimate using the protected recalculation endpoint',
  ],
  UNSUPPORTED_ESTIMATE: [
    422,
    'These inputs are outside the supported estimation model',
  ],
} as const;
export type MissingField =
  'birthYear' | 'heightCm' | 'weightKg' | 'estimatorSex' | 'activityLevel';
export class ProfileError extends Error {
  readonly statusCode: number;
  constructor(
    readonly code: keyof typeof errors,
    readonly missingFields?: MissingField[],
  ) {
    super(errors[code][1]);
    this.statusCode = errors[code][0];
  }
}
