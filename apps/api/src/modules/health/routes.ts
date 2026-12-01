import type { FastifyInstance } from 'fastify';
import { apiVersion, healthResponseSchema } from '@hostelfit/contracts';

export function registerHealth(app: FastifyInstance, now: () => Date): void {
  app.get(
    '/api/v1/health',
    {
      schema: {
        response: {
          200: {
            type: 'object',
            additionalProperties: false,
            required: ['status', 'version', 'timestamp'],
            properties: {
              status: { type: 'string', const: 'ok' },
              version: { type: 'string' },
              timestamp: { type: 'string' },
            },
          },
        },
      },
    },
    () =>
      healthResponseSchema.parse({
        status: 'ok',
        version: apiVersion,
        timestamp: now().toISOString(),
      }),
  );
}
