import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import cookie from '@fastify/cookie';
import { AuthError } from '../modules/auth/errors.js';
import type { FastifyInstance } from 'fastify';
import type { ServerEnv } from '../config/env.js';

export async function registerSecurity(
  app: FastifyInstance,
  env: ServerEnv,
): Promise<void> {
  await app.register(helmet, { hsts: env.NODE_ENV === 'production' });
  app.addHook('onRequest', async (request) => {
    const origin = request.headers.origin;
    if (origin !== undefined && !env.CORS_ORIGINS.includes(origin))
      throw new AuthError('CSRF_REJECTED');
  });
  await app.register(cors, {
    origin: env.CORS_ORIGINS.length ? env.CORS_ORIGINS : false,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: [
      'Content-Type',
      'X-CSRF-Token',
      'X-HostelFit-Request',
      'If-Match',
      'Idempotency-Key',
    ],
  });
  await app.register(cookie);
  await app.register(rateLimit, { max: 100, timeWindow: '1 minute' });
}
