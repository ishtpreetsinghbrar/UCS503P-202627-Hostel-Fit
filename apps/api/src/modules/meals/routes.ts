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
import type { MealService } from './service.js';
import { MealError } from './errors.js';
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new MealError('INVALID_MEAL_INPUT');
  return result.data;
}
export async function registerMeals(
  app: FastifyInstance,
  env: ServerEnv,
  auth: AuthService,
  service: MealService,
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
      routes.post('/meals', async (r, reply) => {
        const key = c.mealKeySchema.safeParse(r.headers['idempotency-key']);
        if (!key.success) throw new MealError('IDEMPOTENCY_KEY_REQUIRED');
        const meal = await service.create(
          r.auth!,
          parse(c.mealCreateRequestSchema, r.body),
          key.data,
        );
        return reply.code(201).send(c.mealResponseSchema.parse(meal));
      });
      routes.get('/meals', async (r) =>
        c.mealListResponseSchema.parse(
          await service.list(r.auth!, parse(c.mealListQuerySchema, r.query)),
        ),
      );
      routes.get('/meals/daily-intake', async (r) =>
        c.dailyIntakeResponseSchema.parse(
          await service.daily(
            r.auth!,
            parse(c.dailyIntakeQuerySchema, r.query).date,
          ),
        ),
      );
      routes.get('/meals/:id', async (r) => {
        parse(c.emptyAuthRequestSchema, r.query);
        return c.mealResponseSchema.parse(
          await service.detail(r.auth!, parse(c.mealIdSchema, r.params).id),
        );
      });
      routes.delete('/meals/:id', async (r, reply) => {
        parse(c.emptyAuthRequestSchema, r.body);
        await service.delete(r.auth!, parse(c.mealIdSchema, r.params).id);
        return reply.code(204).send();
      });
    },
    { prefix: '/api/v1' },
  );
}
