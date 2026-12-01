import { registerProgress } from './modules/progress/routes.js';
import { WeightService } from './modules/progress/weights.js';
import { ProgressService } from './modules/progress/service.js';
import { DailySummaryService } from './modules/summary/service.js';
import { registerSummaries } from './modules/summary/routes.js';
import { registerWorkouts } from './modules/workouts/routes.js';
import { WorkoutService } from './modules/workouts/service.js';
import { registerMeals } from './modules/meals/routes.js';
import { MealService } from './modules/meals/service.js';
import { randomUUID } from 'node:crypto';
import Fastify, { LogController } from 'fastify';
import type { FastifyServerOptions } from 'fastify';
import type { ServerEnv } from './config/env.js';
import { registerErrors } from './platform/errors.js';
import { registerSecurity } from './platform/security.js';
import { registerHealth } from './modules/health/routes.js';
import { createDatabase } from '@hostelfit/db';
import type { PrismaClient } from '@hostelfit/db';
import { AuthService } from './modules/auth/service.js';
import { registerAuth } from './modules/auth/routes.js';
import { initializePasswordVerifier } from './modules/auth/passwords.js';
import { registerProfile } from './modules/profile/routes.js';
import { ProfileGoalService } from './modules/profile/service.js';
import { registerMenus } from './modules/menu/routes.js';
import { MenuService } from './modules/menu/service.js';

export async function buildApp(
  env: ServerEnv,
  options: {
    now?: () => Date;
    logger?: FastifyServerOptions['logger'];
    database?: PrismaClient;
  } = {},
) {
  const app = Fastify({
    bodyLimit: 16 * 1024,
    requestTimeout: 15_000,
    connectionTimeout: 10_000,
    trustProxy: false,
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    logController: new LogController({ disableRequestLogging: true }),
    logger: options.logger ?? {
      level: env.LOG_LEVEL,
      redact: [
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers["set-cookie"]',
        'password',
        'token',
        'DATABASE_URL',
        'CSRF_SECRET',
        'passwordHash',
        'currentPassword',
        'newPassword',
      ],
    },
  });
  registerErrors(app);
  app.addHook('onRequest', async (request, reply) => {
    reply.header('x-request-id', request.id);
    reply.header('cache-control', 'no-store');
  });
  app.addHook('onResponse', async (request, reply) => {
    // Deliberately omit URL, query, body, headers, and health/fitness data.
    request.log.info(
      {
        event: 'request_completed',
        requestId: request.id,
        statusCode: reply.statusCode,
      },
      'Request completed',
    );
  });
  await registerSecurity(app, env);
  registerHealth(app, options.now ?? (() => new Date()));
  const database = options.database
    ? undefined
    : createDatabase(env.DATABASE_URL);
  if (database) app.addHook('onClose', async () => database.disconnect());
  await initializePasswordVerifier();
  const auth = new AuthService(
    options.database ?? database!.client,
    env.SESSION_TTL_SECONDS,
    options.now,
  );
  await registerAuth(app, env, auth);
  await registerProfile(
    app,
    env,
    auth,
    new ProfileGoalService(options.database ?? database!.client, options.now),
  );
  await registerMenus(
    app,
    env,
    auth,
    new MenuService(options.database ?? database!.client, options.now),
  );
  await registerMeals(
    app,
    env,
    auth,
    new MealService(options.database ?? database!.client, options.now),
  );
  await registerWorkouts(
    app,
    env,
    auth,
    new WorkoutService(options.database ?? database!.client, options.now),
  );
  await registerSummaries(
    app,
    env,
    auth,
    new DailySummaryService(options.database ?? database!.client, options.now),
  );
  const client = options.database ?? database!.client;
  const clock = options.now ?? (() => new Date());
  await registerProgress(
    app,
    env,
    auth,
    new WeightService(client, clock),
    new ProgressService(client, clock),
  );
  return app;
}
