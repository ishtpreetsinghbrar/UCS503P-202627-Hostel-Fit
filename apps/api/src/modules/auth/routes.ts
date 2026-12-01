import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import {
  authSuccessSchema,
  changePasswordRequestSchema,
  csrfResponseSchema,
  emptyAuthRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  sessionResponseSchema,
} from '@hostelfit/contracts';
import type { ServerEnv } from '../../config/env.js';
import type { AuthService } from './service.js';
import { AuthError } from './errors.js';
import { AuthThrottle } from './throttle.js';
import {
  clearSessionCookie,
  cookieName,
  cookieOptions,
  csrfToken,
  requireAuthenticatedUser,
  requireBrowserMutation,
  requireCsrf,
} from './guards.js';

function body<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AuthError('INVALID_REQUEST');
  return result.data;
}
export async function registerAuth(
  app: FastifyInstance,
  env: ServerEnv,
  service: AuthService,
): Promise<void> {
  app.decorateRequest('auth', null);
  const authenticated = requireAuthenticatedUser(service, env);
  const throttle = new AuthThrottle(env.CSRF_SECRET);
  await app.register(
    async (routes) => {
      routes.addHook('onRequest', async (request) => {
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method))
          requireBrowserMutation(request, env);
      });
      const protectedMutation = async (request: FastifyRequest) => {
        await authenticated(request);
        requireCsrf(request, env);
      };
      routes.post('/register', async (request, reply) => {
        const input = body(registerRequestSchema, request.body);
        throttle.check('register', request.ip, input.email.toLowerCase());
        const user = await service.register(input.email, input.password);
        return reply.code(201).send(sessionResponseSchema.parse({ user }));
      });
      routes.post('/login', async (request, reply) => {
        const input = body(loginRequestSchema, request.body);
        throttle.check('login', request.ip, input.email.toLowerCase());
        const session = await service.login(input.email, input.password);
        reply.setCookie(cookieName(env), session.raw, {
          ...cookieOptions(env),
          maxAge: session.maxAge,
        });
        return sessionResponseSchema.parse({ user: session.user });
      });
      routes.get('/session', { preHandler: authenticated }, async (request) =>
        sessionResponseSchema.parse({
          user: await service.identity(request.auth!),
        }),
      );
      routes.get('/csrf', { preHandler: authenticated }, async (request) =>
        csrfResponseSchema.parse({
          csrfToken: csrfToken(request.auth!, env.CSRF_SECRET),
        }),
      );
      routes.post('/logout', async (request, reply) => {
        body(emptyAuthRequestSchema, request.body ?? {});
        try {
          await authenticated(request);
        } catch (error) {
          if (!(error instanceof AuthError) || error.code !== 'UNAUTHENTICATED')
            throw error;
        }
        if (request.auth) {
          requireCsrf(request, env);
          await service.logout(request.auth);
        }
        clearSessionCookie(reply, env);
        return authSuccessSchema.parse({ ok: true });
      });
      routes.post(
        '/logout-all',
        { preHandler: protectedMutation },
        async (request, reply) => {
          body(emptyAuthRequestSchema, request.body ?? {});
          await service.logoutAll(request.auth!);
          clearSessionCookie(reply, env);
          return authSuccessSchema.parse({ ok: true });
        },
      );
      routes.post(
        '/change-password',
        { preHandler: protectedMutation },
        async (request, reply) => {
          const input = body(changePasswordRequestSchema, request.body);
          throttle.check('change-password', request.ip, request.auth!.userId);
          await service.changePassword(
            request.auth!,
            input.currentPassword,
            input.newPassword,
          );
          clearSessionCookie(reply, env);
          return authSuccessSchema.parse({ ok: true });
        },
      );
    },
    { prefix: '/api/v1/auth' },
  );
}
