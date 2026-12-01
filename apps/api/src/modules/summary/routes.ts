import type { FastifyInstance } from 'fastify';
import * as c from '@hostelfit/contracts';
import type { ServerEnv } from '../../config/env.js';
import type { AuthService } from '../auth/service.js';
import { requireAuthenticatedUser, requireRole } from '../auth/guards.js';
import type { DailySummaryService } from './service.js';
export async function registerSummaries(
  app: FastifyInstance,
  env: ServerEnv,
  auth: AuthService,
  service: DailySummaryService,
) {
  await app.register(
    async (routes) => {
      routes.addHook('onRequest', async (r, reply) => {
        reply.header('cache-control', 'private, no-store');
        await requireAuthenticatedUser(auth, env)(r);
        await requireRole('STUDENT')(r);
      });
      routes.get('/daily-summary', async (r) => {
        const q = c.dailySummaryQuery.safeParse(r.query);
        if (!q.success)
          throw Object.assign(new Error('Invalid date'), { statusCode: 400 });
        return c.dailySummaryResponse.parse(
          (await service.range(r.auth!, q.data.date, q.data.date))[0],
        );
      });
      routes.get('/daily-summaries', async (r) => {
        const q = c.dailySummaryRangeQuery.safeParse(r.query);
        if (!q.success)
          throw Object.assign(new Error('Invalid range'), { statusCode: 400 });
        return c.dailySummaryRangeResponse.parse({
          days: await service.range(r.auth!, q.data.from, q.data.to),
        });
      });
    },
    { prefix: '/api/v1' },
  );
}
