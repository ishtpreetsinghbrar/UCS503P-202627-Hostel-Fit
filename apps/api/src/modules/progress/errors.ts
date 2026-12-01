const codes = {
  INVALID_WEIGHT_INPUT: 400,
  WEIGHT_NOT_FOUND: 404,
  WEIGHT_CONFLICT: 409,
  PROFILE_TIMEZONE_REQUIRED: 409,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  IDEMPOTENCY_CONFLICT: 409,
  IDEMPOTENCY_EXPIRED: 409,
  IDEMPOTENCY_RESULT_DELETED: 409,
  PROGRESS_RANGE_LIMIT: 422,
} as const;
export class ProgressError extends Error {
  readonly statusCode: number;
  constructor(readonly code: keyof typeof codes) {
    super('Weight or progress request could not be completed');
    this.statusCode = codes[code];
  }
}
