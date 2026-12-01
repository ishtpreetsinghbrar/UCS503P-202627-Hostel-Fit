import { ProgressError } from '../modules/progress/errors.js';
import { WorkoutError } from '../modules/workouts/errors.js';
import { MealError } from '../modules/meals/errors.js';
import type { FastifyInstance } from 'fastify';
import { AuthError } from '../modules/auth/errors.js';
import { ProfileError } from '../modules/profile/errors.js';
import { MenuError } from '../modules/menu/errors.js';

export function registerErrors(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    const status =
      typeof error === 'object' && error !== null && 'statusCode' in error
        ? error.statusCode
        : undefined;
    const safe =
      error instanceof AuthError ||
      error instanceof ProfileError ||
      error instanceof WorkoutError ||
      error instanceof ProgressError ||
      error instanceof MealError ||
      error instanceof MenuError
        ? { status: error.statusCode, code: error.code, message: error.message }
        : status === 413
          ? {
              status: 413,
              code: 'PAYLOAD_TOO_LARGE',
              message: 'Request body is too large',
            }
          : status === 429
            ? {
                status: 429,
                code: 'RATE_LIMITED',
                message: 'Too many requests',
              }
            : status === 415
              ? {
                  status: 415,
                  code: 'UNSUPPORTED_MEDIA_TYPE',
                  message: 'Unsupported content type',
                }
              : status === 400
                ? {
                    status: 400,
                    code: 'INVALID_REQUEST',
                    message: 'Invalid request',
                  }
                : {
                    status: 500,
                    code: 'INTERNAL_ERROR',
                    message: 'An unexpected error occurred',
                  };
    if (safe.status === 500) {
      request.log.error(
        { event: 'request_failed', requestId: request.id },
        'Request failed',
      );
    }
    void reply.code(safe.status).send({
      error: {
        code: safe.code,
        message: safe.message,
        requestId: request.id,
        ...((error instanceof ProfileError || error instanceof WorkoutError) &&
        error.missingFields
          ? { missingFields: error.missingFields }
          : {}),
      },
    });
  });
  app.setNotFoundHandler((request, reply) => {
    void reply.code(404).send({
      error: {
        code: 'NOT_FOUND',
        message: 'Resource not found',
        requestId: request.id,
      },
    });
  });
}
