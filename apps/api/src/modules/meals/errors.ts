const codes = {
  INVALID_MEAL_INPUT: 400,
  INVALID_MEAL_DATE: 400,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  MESS_NOT_SELECTED: 409,
  INACTIVE_CATALOGUE: 409,
  MENU_ITEM_MISMATCH: 409,
  MEAL_NOT_FOUND: 404,
  IDEMPOTENCY_CONFLICT: 409,
  IDEMPOTENCY_EXPIRED: 409,
  IDEMPOTENCY_RESULT_DELETED: 409,
  MEAL_CONFLICT: 409,
} as const;
export class MealError extends Error {
  readonly statusCode: number;
  constructor(readonly code: keyof typeof codes) {
    super(
      code === 'MEAL_NOT_FOUND'
        ? 'Meal not found'
        : 'Meal request could not be completed',
    );
    this.statusCode = codes[code];
  }
}
