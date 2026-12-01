const errors = {
  INVALID_REQUEST: [400, 'Invalid request'],
  INVALID_CREDENTIALS: [401, 'Invalid email or password.'],
  UNAUTHENTICATED: [401, 'Authentication required'],
  FORBIDDEN: [403, 'Access denied'],
  CSRF_REJECTED: [403, 'Request verification failed'],
  REGISTRATION_REJECTED: [409, 'Unable to register with these details'],
  RATE_LIMITED: [429, 'Too many requests'],
  AUTH_BUSY: [503, 'Authentication temporarily unavailable'],
} as const;
export class AuthError extends Error {
  readonly statusCode: number;
  constructor(readonly code: keyof typeof errors) {
    super(errors[code][1]);
    this.statusCode = errors[code][0];
  }
}
