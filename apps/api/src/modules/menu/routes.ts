import type { FastifyInstance, FastifyRequest } from 'fastify';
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
import * as pref from './preferences.js';
import { AuthError } from '../auth/errors.js';
import { MenuError } from './errors.js';
import type { MenuService } from './service.js';
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new MenuError('INVALID_MENU_INPUT');
  return parsed.data;
}
const id = (r: FastifyRequest) => parse(c.menuIdSchema, r.params).id;
const page = (r: FastifyRequest) => parse(c.menuPageQuerySchema, r.query);
const empty = (r: FastifyRequest) => parse(c.emptyAuthRequestSchema, r.query);
function edit(r: FastifyRequest) {
  const parsed = c.editTokenSchema.safeParse(r.headers['if-match']);
  if (!parsed.success) throw new MenuError('EDIT_TOKEN_REQUIRED');
  return parsed.data;
}
function key(r: FastifyRequest) {
  const parsed = c.menuIdempotencyKeySchema.safeParse(
    r.headers['idempotency-key'],
  );
  if (!parsed.success) throw new MenuError('IDEMPOTENCY_KEY_REQUIRED');
  return parsed.data;
}
export async function registerMenus(
  app: FastifyInstance,
  env: ServerEnv,
  auth: AuthService,
  service: MenuService,
) {
  const guards = (routes: FastifyInstance, role: 'STUDENT' | 'ADMIN') =>
    routes.addHook('onRequest', async (request) => {
      await requireAuthenticatedUser(auth, env)(request);
      await requireRole(role)(request);
      if (['POST', 'PATCH', 'PUT'].includes(request.method)) {
        requireBrowserMutation(request, env);
        requireCsrf(request, env);
        empty(request);
      }
    });
  await app.register(
    async (routes) => {
      guards(routes, 'STUDENT');
      routes.get('/preferences/consent', async (r) => {
        empty(r);
        return service.preferences(r.auth!, pref.consent);
      });
      routes.put('/preferences/consent', async (r) =>
        service.preferences(r.auth!, (tx, user, now) =>
          pref.changeConsent(tx, user, now, parse(c.consentUpdate, r.body)),
        ),
      );
      routes.get('/preferences/candidates', async (r) =>
        service.preferences(r.auth!, async (tx, user, now) =>
          c.preferenceCandidates.parse(
            await pref.candidates(
              tx,
              user,
              parse(c.candidateQuery, r.query),
              now,
            ),
          ),
        ),
      );
      routes.get('/preferences/history', async (r) => {
        const q = parse(c.menuPageQuerySchema, r.query);
        return service.preferences(r.auth!, (tx, user) =>
          pref.history(tx, user, q.cursor),
        );
      });
      routes.put('/preferences/items/:id', async (r) =>
        service.preferences(r.auth!, (tx, user, now) =>
          pref.rate(tx, user, now, id(r), parse(c.preferenceUpdate, r.body)),
        ),
      );
      routes.get('/hostels', async (r) =>
        c
          .menuPageResponse(c.hostelResponseSchema)
          .parse(await service.hostels(r.auth!, page(r))),
      );
      routes.get('/hostels/:id/messes', async (r) =>
        c
          .menuPageResponse(c.messResponseSchema)
          .parse(await service.messes(r.auth!, page(r), id(r))),
      );
      routes.get('/mess-selection', async (r) => {
        empty(r);
        return c.messSelectionResponseSchema.parse(
          await service.selection(r.auth!),
        );
      });
      routes.put('/mess-selection', async (r) =>
        c.messSelectionResponseSchema.parse(
          await service.selectMess(
            r.auth!,
            parse(c.messSelectionRequestSchema, r.body).messId,
          ),
        ),
      );
      routes.get('/messes/:id/menu', async (r) =>
        c.publishedMenuResponseSchema.parse(
          await service.published(
            r.auth!,
            id(r),
            parse(c.menuDateQuerySchema, r.query).date,
          ),
        ),
      );
    },
    { prefix: '/api/v1' },
  );
  await app.register(
    async (routes) => {
      guards(routes, 'ADMIN');
      const cloudLab =
        env.NODE_ENV === 'production' && env.HOSTELFIT_CLOUD_LAB === '1';

      const localLab =
        env.NODE_ENV === 'development' &&
        env.HOSTELFIT_MEALRANK_DEMO === '1' &&
        ['localhost', '127.0.0.1', '::1'].includes(env.API_HOST);

      if (localLab || cloudLab) {
        const localOnly = async (r: FastifyRequest) => {
          if (
            !cloudLab &&
            !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(r.ip)
          )
            throw new AuthError('FORBIDDEN');
        };
        routes.get('/ai-lab/research', { preHandler: localOnly }, async (r) => {
          empty(r);
          const { laboratory } = await import('../mealrank/laboratory.js');
          return c.labCatalogue.parse(await laboratory());
        });
        routes.post(
          '/ai-lab/simulate',
          {
            bodyLimit: 4096,
            preHandler: localOnly,
            config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
          },
          async (r) => {
            const input = parse(c.labInput, r.body);
            const { laboratory, simulate } =
              await import('../mealrank/laboratory.js');
            return c.labResult.parse(simulate(input, await laboratory()));
          },
        );
        routes.get('/ai-lab', { preHandler: localOnly }, async (r) => {
          empty(r);
          const { demo, fixtures } = await import('../mealrank/demo.js');
          const scenarios = await Promise.all(
            Object.entries(fixtures).map(async ([name, items]) => ({
              name,
              ...(await demo({
                source: 'SYNTHETIC_DATA',
                period: 'BREAKFAST',
                items: items.map((item) => ({ ...item, available: true })),
              })),
            })),
          );
          return c.mealRankLabResponse.parse({ scenarios });
        });
      }
      routes.get('/hostels', async (r) =>
        c
          .menuPageResponse(c.adminCatalogueResponseSchema)
          .parse(await service.hostels(r.auth!, page(r), true)),
      );
      routes.post('/hostels', async (r, reply) =>
        reply
          .code(201)
          .send(
            c.adminCatalogueResponseSchema.parse(
              await service.createHostel(
                r.auth!,
                parse(c.catalogueCreateSchema, r.body),
                r.id,
              ),
            ),
          ),
      );
      routes.patch('/hostels/:id', async (r) =>
        c.adminCatalogueResponseSchema.parse(
          await service.editCatalogue(
            r.auth!,
            'hostel',
            id(r),
            parse(c.catalogueUpdateSchema, r.body),
            edit(r),
            r.id,
          ),
        ),
      );
      routes.get('/messes', async (r) =>
        c
          .menuPageResponse(c.adminMessResponseSchema)
          .parse(await service.messes(r.auth!, page(r), undefined, true)),
      );
      routes.post('/messes', async (r, reply) =>
        reply
          .code(201)
          .send(
            c.adminMessResponseSchema.parse(
              await service.createMess(
                r.auth!,
                parse(c.messCreateSchema, r.body),
                r.id,
              ),
            ),
          ),
      );
      routes.patch('/messes/:id', async (r) =>
        c.adminMessResponseSchema.parse(
          await service.editCatalogue(
            r.auth!,
            'mess',
            id(r),
            parse(c.catalogueUpdateSchema, r.body),
            edit(r),
            r.id,
          ),
        ),
      );
      routes.get('/foods', async (r) =>
        c
          .menuPageResponse(c.adminCatalogueResponseSchema)
          .parse(await service.foods(r.auth!, page(r))),
      );
      routes.post('/foods', async (r, reply) =>
        reply
          .code(201)
          .send(
            c.adminCatalogueResponseSchema.parse(
              await service.createFood(
                r.auth!,
                parse(c.catalogueCreateSchema, r.body),
                r.id,
              ),
            ),
          ),
      );
      routes.patch('/foods/:id', async (r) =>
        c.adminCatalogueResponseSchema.parse(
          await service.editCatalogue(
            r.auth!,
            'foodItem',
            id(r),
            parse(c.catalogueUpdateSchema, r.body),
            edit(r),
            r.id,
          ),
        ),
      );
      routes.get('/foods/:id/nutrition-revisions', async (r) =>
        c
          .menuPageResponse(c.nutritionRevisionResponseSchema)
          .parse(await service.nutrition(r.auth!, id(r), page(r))),
      );
      routes.post('/foods/:id/nutrition-revisions', async (r, reply) =>
        reply
          .code(201)
          .send(
            c.nutritionMutationResponseSchema.parse(
              await service.createNutrition(
                r.auth!,
                id(r),
                parse(c.nutritionRevisionCreateSchema, r.body),
                edit(r),
                r.id,
              ),
            ),
          ),
      );
      routes.get('/menu-versions', async (r) =>
        c
          .menuPageResponse(c.adminMenuResponseSchema)
          .parse(
            await service.menus(r.auth!, parse(c.menuListQuerySchema, r.query)),
          ),
      );
      routes.get('/menu-versions/:id', async (r) => {
        empty(r);
        return c.adminMenuResponseSchema.parse(
          await service.menuDetail(r.auth!, id(r)),
        );
      });
      routes.post('/menu-versions', async (r, reply) =>
        reply
          .code(201)
          .send(
            c.adminMenuResponseSchema.parse(
              await service.createMenu(
                r.auth!,
                parse(c.menuVersionCreateSchema, r.body),
                r.id,
              ),
            ),
          ),
      );
      routes.patch('/menu-versions/:id', async (r) =>
        c.adminMenuResponseSchema.parse(
          await service.editMenu(
            r.auth!,
            id(r),
            parse(c.menuVersionUpdateSchema, r.body),
            edit(r),
            r.id,
          ),
        ),
      );
      routes.get('/menu-versions/:id/days', async (r) =>
        c
          .menuPageResponse(c.adminDayResponseSchema)
          .parse(await service.days(r.auth!, id(r), page(r))),
      );
      routes.post('/menu-versions/:id/days', async (r, reply) =>
        reply
          .code(201)
          .send(
            c.menuChildMutationResponseSchema.parse(
              await service.addDay(
                r.auth!,
                id(r),
                parse(c.menuDayCreateSchema, r.body).date,
                edit(r),
                r.id,
              ),
            ),
          ),
      );
      routes.get('/menu-days/:id/items', async (r) =>
        c
          .menuPageResponse(c.adminItemResponseSchema)
          .parse(await service.items(r.auth!, id(r), page(r))),
      );
      routes.post('/menu-days/:id/items', async (r, reply) =>
        reply
          .code(201)
          .send(
            c.menuChildMutationResponseSchema.parse(
              await service.addItem(
                r.auth!,
                id(r),
                parse(c.menuItemCreateSchema, r.body),
                edit(r),
                r.id,
              ),
            ),
          ),
      );
      routes.patch('/menu-items/:id', async (r) =>
        c.menuChildMutationResponseSchema.parse(
          await service.editItem(
            r.auth!,
            id(r),
            parse(c.menuItemUpdateSchema, r.body),
            edit(r),
            r.id,
          ),
        ),
      );
      for (const [path, status] of [
        ['publish', 'PUBLISHED'],
        ['archive', 'ARCHIVED'],
      ] as const)
        routes.post('/menu-versions/:id/' + path, async (r) => {
          parse(c.menuTransitionRequestSchema, r.body);
          return c.menuTransitionResponseSchema.parse(
            await service.transition(
              r.auth!,
              id(r),
              status,
              edit(r),
              key(r),
              r.id,
            ),
          );
        });
      routes.get('/audit-events', async (r) =>
        c
          .menuPageResponse(c.auditEventResponseSchema)
          .parse(
            await service.audits(r.auth!, parse(c.auditQuerySchema, r.query)),
          ),
      );
    },
    { prefix: '/api/v1/admin' },
  );
}
