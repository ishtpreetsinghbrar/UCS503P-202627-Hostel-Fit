import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import * as c from '@hostelfit/contracts';
import type { ServerEnv } from '../../config/env.js';
import type { AuthService } from '../auth/service.js';
import {
  requireAuthenticatedUser,
  requireRole,
  requireBrowserMutation,
  requireCsrf,
} from '../auth/guards.js';
import type { WorkoutService } from './service.js';
import { WorkoutError } from './errors.js';
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new WorkoutError('INVALID_WORKOUT_INPUT');
  return result.data;
}
export async function registerWorkouts(
  app: FastifyInstance,
  env: ServerEnv,
  auth: AuthService,
  service: WorkoutService,
) {
  await app.register(
    async (routes) => {
      routes.addHook('onRequest', async (request) => {
        await requireAuthenticatedUser(auth, env)(request);
        await requireRole('STUDENT')(request);
        if (request.method === 'POST' || request.method === 'DELETE') {
          requireBrowserMutation(request, env);
          requireCsrf(request, env);
          parse(c.emptyAuthRequestSchema, request.query);
        }
      });
      routes.get('/activities', async (r) =>
        c.activityListResponseSchema.parse(
          await service.activities(
            r.auth!,
            parse(c.activityListQuerySchema, r.query),
          ),
        ),
      );
      routes.post('/workouts', async (r, reply) => {
        const key = c.workoutKeySchema.safeParse(r.headers['idempotency-key']);
        if (!key.success) throw new WorkoutError('IDEMPOTENCY_KEY_REQUIRED');
        const meal = await service.create(
          r.auth!,
          parse(c.workoutCreateRequestSchema, r.body),
          key.data,
        );
        return reply.code(201).send(c.workoutResponseSchema.parse(meal));
      });
      routes.get('/workouts', async (r) =>
        c.workoutListResponseSchema.parse(
          await service.list(r.auth!, parse(c.workoutListQuerySchema, r.query)),
        ),
      );
      routes.get('/workouts/daily-expenditure', async (r) =>
        c.dailyExpenditureResponseSchema.parse(
          await service.daily(
            r.auth!,
            parse(c.dailyExpenditureQuerySchema, r.query).date,
          ),
        ),
      );
      routes.get('/workouts/:id', async (r) => {
        parse(c.emptyAuthRequestSchema, r.query);
        return c.workoutResponseSchema.parse(
          await service.detail(r.auth!, parse(c.workoutIdSchema, r.params).id),
        );
      });
      routes.delete('/workouts/:id', async (r, reply) => {
        parse(c.emptyAuthRequestSchema, r.body);
        await service.delete(r.auth!, parse(c.workoutIdSchema, r.params).id);
        return reply.code(204).send();
      });
    },
    { prefix: '/api/v1' },
  );
}
