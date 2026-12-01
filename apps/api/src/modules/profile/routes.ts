import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import {
  profileUpdateRequestSchema,
  profileResponseSchema,
  fitnessGoalCreateRequestSchema,
  fitnessGoalResponseSchema,
  currentGoalResponseSchema,
  fitnessGoalHistoryResponseSchema,
  calorieTargetResponseSchema,
  calorieTargetHistoryResponseSchema,
  historyQuerySchema,
  emptyAuthRequestSchema,
} from '@hostelfit/contracts';
import type { ServerEnv } from '../../config/env.js';
import type { AuthService } from '../auth/service.js';
import {
  requireAuthenticatedUser,
  requireRole,
  requireBrowserMutation,
  requireCsrf,
} from '../auth/guards.js';
import { ProfileError } from './errors.js';
import type { ProfileGoalService } from './service.js';
function parse<T>(
  schema: z.ZodType<T>,
  value: unknown,
  code: 'INVALID_PROFILE_INPUT' | 'INVALID_GOAL' = 'INVALID_PROFILE_INPUT',
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ProfileError(code);
  return parsed.data;
}
export async function registerProfile(
  app: FastifyInstance,
  env: ServerEnv,
  auth: AuthService,
  service: ProfileGoalService,
) {
  await app.register(
    async (routes) => {
      routes.addHook('onRequest', async (request) => {
        await requireAuthenticatedUser(auth, env)(request);
        await requireRole('STUDENT')(request);
        if (request.method === 'POST' || request.method === 'PATCH') {
          requireBrowserMutation(request, env);
          requireCsrf(request, env);
        }
      });
      routes.get('/profile', async (request) => {
        parse(emptyAuthRequestSchema, request.query);
        return profileResponseSchema.parse(
          await service.getProfile(request.auth!),
        );
      });
      routes.patch('/profile', async (request) => {
        parse(emptyAuthRequestSchema, request.query);
        return profileResponseSchema.parse(
          await service.updateProfile(
            request.auth!,
            parse(profileUpdateRequestSchema, request.body),
          ),
        );
      });
      routes.get('/goals/current', async (request) => {
        parse(emptyAuthRequestSchema, request.query);
        return currentGoalResponseSchema.parse(
          await service.currentGoal(request.auth!),
        );
      });
      routes.get('/goals', async (request) =>
        fitnessGoalHistoryResponseSchema.parse(
          await service.goalHistory(
            request.auth!,
            parse(historyQuerySchema, request.query),
          ),
        ),
      );
      routes.post('/goals', async (request, reply) => {
        parse(emptyAuthRequestSchema, request.query);
        const input = parse(
          fitnessGoalCreateRequestSchema,
          request.body,
          'INVALID_GOAL',
        );
        return reply
          .code(201)
          .send(
            fitnessGoalResponseSchema.parse(
              await service.createGoal(request.auth!, input.kind),
            ),
          );
      });
      routes.get('/calorie-target', async (request) => {
        parse(emptyAuthRequestSchema, request.query);
        return calorieTargetResponseSchema.parse(
          await service.target(request.auth!),
        );
      });
      routes.post('/calorie-target/recalculate', async (request) => {
        parse(emptyAuthRequestSchema, request.query);
        parse(emptyAuthRequestSchema, request.body);
        return calorieTargetResponseSchema.parse(
          await service.recalculate(request.auth!),
        );
      });
      routes.get('/calorie-target/history', async (request) =>
        calorieTargetHistoryResponseSchema.parse(
          await service.targetHistory(
            request.auth!,
            parse(historyQuerySchema, request.query),
          ),
        ),
      );
    },
    { prefix: '/api/v1' },
  );
}
