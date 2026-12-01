const errors = {
  INVALID_MENU_INPUT: [400, 'Invalid menu management request'],
  INVALID_MENU_DATE: [400, 'Invalid menu date'],
  INVALID_TIMEZONE: [400, 'Invalid operational timezone'],
  HOSTEL_NOT_FOUND: [404, 'Hostel not found'],
  MESS_NOT_FOUND: [404, 'Mess not found'],
  FOOD_NOT_FOUND: [404, 'Food not found'],
  NUTRITION_NOT_FOUND: [404, 'Nutrition revision not found'],
  MENU_NOT_FOUND: [404, 'Menu not found'],
  MENU_NOT_PUBLISHED: [404, 'No published menu for this date'],
  MENU_CONFLICT: [409, 'Menu management conflict'],
  MENU_IMMUTABLE: [409, 'Published history is immutable'],
  STALE_UPDATE: [409, 'The record changed; reload before editing'],
  INVALID_LIFECYCLE_TRANSITION: [409, 'Invalid lifecycle transition'],
  INACTIVE_CATALOGUE: [409, 'The catalogue entry is inactive'],
  INCOMPLETE_MENU: [409, 'Publish requires nonempty scheduled days'],
  IDEMPOTENCY_CONFLICT: [
    409,
    'Idempotency key was used for a different request',
  ],
  IDEMPOTENCY_EXPIRED: [
    409,
    'Idempotency key expired; inspect the result before using a new key',
  ],
  EDIT_TOKEN_REQUIRED: [428, 'A valid If-Match edit token is required'],
  IDEMPOTENCY_KEY_REQUIRED: [400, 'A valid Idempotency-Key is required'],
  MENU_CAPACITY: [409, 'Menu collection limit reached'],
} as const;
export class MenuError extends Error {
  readonly statusCode: number;
  constructor(readonly code: keyof typeof errors) {
    super(errors[code][1]);
    this.statusCode = errors[code][0];
  }
}
