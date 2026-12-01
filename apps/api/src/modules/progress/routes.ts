import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import * as c from '@hostelfit/contracts';
import type { ServerEnv } from '../../config/env.js';
import {
  requireAuthenticatedUser,
  requireRole,
  requireBrowserMutation,
  requireCsrf,
} from '../auth/guards.js';
import type { AuthService } from '../auth/service.js';
import type { WeightService } from './weights.js';
import type { ProgressService } from './service.js';
import { ProgressError } from './errors.js';

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new ProgressError('INVALID_WEIGHT_INPUT');
  return result.data;
}
function version(header: unknown) {
  if (typeof header !== 'string' || !/^"[^"]+"$/.test(header))
    throw new ProgressError('INVALID_WEIGHT_INPUT');
  return parse(c.weightVersion, header.slice(1, -1));
}
export async function registerProgress(
  app: FastifyInstance,
  env: ServerEnv,
  auth: AuthService,
  weights: WeightService,
  progress: ProgressService,
) {
  await app.register(
    async (routes) => {
      routes.addHook('onRequest', async (r, reply) => {
        reply.header('cache-control', 'private, no-store');
        await requireAuthenticatedUser(auth, env)(r);
        await requireRole('STUDENT')(r);
        if (['POST', 'PATCH', 'DELETE'].includes(r.method)) {
          requireBrowserMutation(r, env);
          requireCsrf(r, env);
          parse(c.emptyAuthRequestSchema, r.query);
        }
      });
      routes.post('/weights', async (r, reply) => {
        const key = c.workoutKeySchema.safeParse(r.headers['idempotency-key']);
        if (!key.success) throw new ProgressError('IDEMPOTENCY_KEY_REQUIRED');
        return reply
          .code(201)
          .send(
            c.weightResponse.parse(
              await weights.create(
                r.auth!,
                parse(c.weightCreate, r.body),
                key.data,
              ),
            ),
          );
      });
      routes.get('/weights', async (r) =>
        c.weightList.parse(
          await weights.list(r.auth!, parse(c.weightListQuery, r.query)),
        ),
      );
      routes.get('/weights/:id', async (r) => {
        parse(c.emptyAuthRequestSchema, r.query);
        return c.weightResponse.parse(
          await weights.detail(r.auth!, parse(c.workoutIdSchema, r.params).id),
        );
      });
      routes.patch('/weights/:id', async (r) =>
        c.weightResponse.parse(
          await weights.edit(
            r.auth!,
            parse(c.workoutIdSchema, r.params).id,
            version(r.headers['if-match']),
            parse(c.weightPatch, r.body),
          ),
        ),
      );
      routes.delete('/weights/:id', async (r, reply) => {
        parse(c.emptyAuthRequestSchema, r.body);
        await weights.delete(
          r.auth!,
          parse(c.workoutIdSchema, r.params).id,
          version(r.headers['if-match']),
        );
        return reply.code(204).send();
      });
      for (const period of ['weekly', 'monthly'] as const)
        routes.get('/progress/' + period, async (r) =>
          progress.range(r.auth!, period, parse(c.progressQuery, r.query).date),
        );
    },
    { prefix: '/api/v1' },
  );
}
