import type { Prisma } from '@hostelfit/db';
import { preferenceFeatures } from '@hostelfit/domain';
import { AuthError } from '../auth/errors.js';
import { MenuError } from './errors.js';
import type * as c from '@hostelfit/contracts';
type Tx = Prisma.TransactionClient;
type Consent = ReturnType<typeof c.consentState.parse>;
type Update = ReturnType<typeof c.preferenceUpdate.parse>;
type Query = ReturnType<typeof c.candidateQuery.parse>;
export async function consent(tx: Tx, userId: string): Promise<Consent> {
  const current = await tx.preferenceConsent.findUnique({ where: { userId } });
  return {
    version: 1,
    revision: current?.revision ?? 0,
    personal: current?.personal ?? false,
    research: current?.research ?? false,
    personalChangedAt: current?.personalChangedAt?.toISOString() ?? null,
    researchChangedAt: current?.researchChangedAt?.toISOString() ?? null,
  };
}
export async function changeConsent(
  tx: Tx,
  userId: string,
  now: Date,
  input: ReturnType<typeof c.consentUpdate.parse>,
) {
  const old = await consent(tx, userId);
  if (old.personal === input.personal && old.research === input.research)
    return old;
  if (old.revision !== input.revision) throw new MenuError('STALE_UPDATE');
  const data = {
    personal: input.personal,
    research: input.research,
    revision: old.revision + 1,
    personalChangedAt:
      old.personal === input.personal ? old.personalChangedAt : now,
    researchChangedAt:
      old.research === input.research ? old.researchChangedAt : now,
  };
  await tx.preferenceConsent.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
  // Remove records whose last authorized purpose was withdrawn before clearing individual flags.
  await tx.foodPreference.deleteMany({
    where: {
      userId,
      ...(input.personal ? { personal: false } : {}),
      ...(input.research ? { research: false } : {}),
    },
  });
  if (!input.personal)
    await tx.foodPreference.updateMany({
      where: { userId },
      data: { personal: false },
    });
  if (!input.research)
    await tx.foodPreference.updateMany({
      where: { userId },
      data: { research: false },
    });
  return consent(tx, userId);
}
export async function candidates(
  tx: Tx,
  userId: string,
  query: Query,
  now: Date,
) {
  const permissions = await consent(tx, userId);
  const profile = await tx.userProfile.findUnique({
    where: { userId },
    select: {
      currentMess: {
        select: {
          id: true,
          timezone: true,
          active: true,
          hostel: { select: { active: true } },
        },
      },
    },
  });
  const mess = profile?.currentMess;
  const base = {
    featureVersion: 'preference-v1' as const,
    ...query,
    timezone: mess?.timezone ?? null,
    consent: permissions,
  };
  if (!mess?.active || !mess.hostel.active)
    return { ...base, reason: 'NO_SELECTED_MESS', items: [] };
  const date = new Date(query.date + 'T00:00:00Z');
  const rows = await tx.menuItem.findMany({
    where: {
      mealPeriod: query.period,
      day: {
        date,
        menu: {
          messId: mess.id,
          status: 'PUBLISHED',
          startsOn: { lte: date },
          endsOn: { gte: date },
        },
      },
      nutrition: { foodItem: { active: true } },
    },
    select: {
      id: true,
      position: true,
      nutrition: {
        select: {
          id: true,
          foodItemId: true,
          name: true,
          caloriesKcal: true,
          estimated: true,
        },
      },
    },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
  });
  const feedback =
    (permissions.personal || permissions.research) && rows.length
      ? await tx.foodPreference.findMany({
          where: { userId, menuItemId: { in: rows.map((r) => r.id) } },
          select: { menuItemId: true, rating: true },
        })
      : [];
  const ratings = new Map(feedback.map((r) => [r.menuItemId, r.rating]));
  const prior = new Map<string, Update['rating']>();
  if (permissions.personal && rows.length) {
    const ids = JSON.stringify(rows.map((row) => row.nutrition.foodItemId));
    const history = await tx.$queryRaw<
      { foodId: string; rating: NonNullable<Update['rating']> }[]
    >`SELECT DISTINCT ON (n."foodItemId") n."foodItemId" AS "foodId",p.rating
      FROM "FoodPreference" p JOIN "MenuItem" i ON i.id=p."menuItemId"
      JOIN "MenuDay" d ON d.id=i."menuDayId" JOIN "FoodNutritionRevision" n ON n.id=i."nutritionRevisionId"
      WHERE p."userId"=${userId}::uuid AND p.personal AND d.date<${query.date}::date
      AND p."recordedAt"<LEAST(${now}::timestamptz,${query.date}::date::timestamp AT TIME ZONE ${mess.timezone})
      AND n."foodItemId" IN (SELECT value::uuid FROM jsonb_array_elements_text(${ids}::jsonb))
      ORDER BY n."foodItemId",p."recordedAt" DESC,i.id`;
    for (const r of history) prior.set(r.foodId, r.rating);
  }
  return {
    ...base,
    reason: !rows.length
      ? 'NO_ELIGIBLE_ITEMS'
      : !permissions.personal
        ? 'CONSENT_OFF'
        : 'NO_APPROVED_MODEL',
    items: rows.map(({ id, position, nutrition: n }) => ({
      menuItemId: id,
      position,
      foodId: n.foodItemId,
      nutritionRevisionId: n.id,
      name: n.name,
      caloriesKcal: n.caloriesKcal?.toString() ?? null,
      nutritionMissing: n.caloriesKcal === null,
      estimated: n.estimated,
      rating: ratings.get(id) ?? null,
      features: preferenceFeatures(
        query.period,
        prior.get(n.foodItemId) ?? null,
      ),
    })),
  };
}
export async function rate(
  tx: Tx,
  userId: string,
  now: Date,
  menuItemId: string,
  input: Update,
) {
  const state = await consent(tx, userId);
  if (!state.personal && !state.research) throw new AuthError('FORBIDDEN');
  if (state.revision !== input.revision) throw new MenuError('STALE_UPDATE');
  const where = { userId_menuItemId: { userId, menuItemId } };
  const prior = await tx.foodPreference.findUnique({ where });
  if (input.rating !== null) {
    const eligible = await tx.$queryRaw<{ id: string }[]>`
      SELECT i.id FROM "MenuItem" i JOIN "MenuDay" d ON d.id=i."menuDayId"
      JOIN "MenuVersion" v ON v.id=d."menuId" JOIN "Mess" m ON m.id=v."messId"
      JOIN "Hostel" h ON h.id=m."hostelId" JOIN "UserProfile" p ON p."currentMessId"=m.id
      JOIN "FoodNutritionRevision" n ON n.id=i."nutritionRevisionId" JOIN "FoodItem" f ON f.id=n."foodItemId"
      WHERE p."userId"=${userId}::uuid AND i.id=${menuItemId}::uuid AND d.date=${input.date}::date
      AND d.date BETWEEN v."startsOn" AND v."endsOn" AND v.status='PUBLISHED' AND m.active AND h.active AND f.active
      FOR SHARE OF v,m,h,f`;
    if (!eligible.length) throw new MenuError('MENU_NOT_PUBLISHED');
  }
  if ((prior?.rating ?? null) === input.rating) return { ok: true };
  if ((prior?.rating ?? null) !== input.previous)
    throw new MenuError('STALE_UPDATE');
  if (input.rating === null) await tx.foodPreference.delete({ where });
  else {
    const data = {
      personal: state.personal,
      research: state.research,
      consentRevision: state.revision,
      recordedAt: now,
      rating: input.rating,
    };
    await tx.foodPreference.upsert({
      where,
      create: { userId, menuItemId, ...data },
      update: data,
    });
  }
  return { ok: true };
}
export async function history(tx: Tx, userId: string, cursor?: string) {
  const rows = await tx.foodPreference.findMany({
    where: { userId, ...(cursor ? { menuItemId: { gt: cursor } } : {}) },
    take: 21,
    orderBy: { menuItemId: 'asc' },
    select: {
      menuItemId: true,
      rating: true,
      item: {
        select: {
          mealPeriod: true,
          day: { select: { date: true } },
          nutrition: { select: { name: true } },
        },
      },
    },
  });
  const items = rows.slice(0, 20).map((r) => ({
    menuItemId: r.menuItemId,
    rating: r.rating,
    period: r.item.mealPeriod,
    date: r.item.day.date.toISOString().slice(0, 10),
    name: r.item.nutrition.name,
  }));
  return {
    items,
    nextCursor: rows.length > 20 ? items.at(-1)!.menuItemId : null,
  };
}
