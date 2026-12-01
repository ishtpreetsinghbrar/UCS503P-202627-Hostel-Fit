const codes = {
  INVALID_WORKOUT_INPUT: 400,
  INVALID_WORKOUT_DATE: 400,
  PROFILE_INCOMPLETE: 409,
  UNSUPPORTED_ESTIMATE: 409,
  ACTIVITY_NOT_FOUND: 404,
  ACTIVITY_INACTIVE: 409,
  WORKOUT_NOT_FOUND: 404,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  IDEMPOTENCY_CONFLICT: 409,
  IDEMPOTENCY_EXPIRED: 409,
  IDEMPOTENCY_RESULT_DELETED: 409,
  WORKOUT_CONFLICT: 409,
} as const;
export class WorkoutError extends Error {
  readonly statusCode: number;
  readonly missingFields?: ['weightKg'];
  constructor(readonly code: keyof typeof codes) {
    super(
      code === 'PROFILE_INCOMPLETE'
        ? 'Profile weight is required'
        : 'Workout request could not be completed',
    );
    this.statusCode = codes[code];
    if (code === 'PROFILE_INCOMPLETE') this.missingFields = ['weightKg'];
  }
}
