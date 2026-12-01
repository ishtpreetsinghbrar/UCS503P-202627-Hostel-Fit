import type { PrismaClient } from '../src/generated/prisma/client.js';

export const fixtureId = (n: number): string =>
  `10000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;

/** Synthetic development fixtures only; disabled identities have NO usable login credentials. */
export async function seedDevelopment(client: PrismaClient): Promise<void> {
  await client.$transaction(
    async (tx) => {
      for (const [n, role] of [
        [1, 'ADMIN'],
        [2, 'STUDENT'],
      ] as const) {
        const email = `${role.toLowerCase()}@hostelfit.example.invalid`;
        await tx.user.upsert({
          where: { id: fixtureId(n) },
          update: {},
          create: {
            id: fixtureId(n),
            email,
            normalizedEmail: email,
            role,
            status: 'DISABLED',
          },
        });
      }
      for (let n = 0; n < 2; n++) {
        await tx.hostel.upsert({
          where: { id: fixtureId(10 + n) },
          update: {},
          create: {
            id: fixtureId(10 + n),
            code: `synthetic-hostel-${n + 1}`,
            name: `Synthetic Hostel ${n + 1}`,
          },
        });
        await tx.mess.upsert({
          where: { id: fixtureId(20 + n) },
          update: {},
          create: {
            id: fixtureId(20 + n),
            hostelId: fixtureId(10 + n),
            code: 'synthetic-mess',
            name: 'Synthetic Development Mess',
            timezone: 'Asia/Kolkata',
          },
        });
      }
      await tx.userProfile.upsert({
        where: { userId: fixtureId(2) },
        update: {},
        create: {
          userId: fixtureId(2),
          displayName: 'Synthetic Student',
          timezone: 'Asia/Kolkata',
          currentMessId: fixtureId(20),
        },
      });
      for (let n = 0; n < 5; n++) {
        await tx.foodItem.upsert({
          where: { id: fixtureId(30 + n) },
          update: {},
          create: {
            id: fixtureId(30 + n),
            code: `synthetic-food-${n}`,
            name: `Synthetic dish ${n + 1}`,
          },
        });
        await tx.foodNutritionRevision.upsert({
          where: { id: fixtureId(40 + n) },
          update: {},
          create: {
            id: fixtureId(40 + n),
            foodItemId: fixtureId(30 + n),
            revision: 1,
            name: `Synthetic dish ${n + 1}`,
            caloriesKcal: n === 4 ? null : 100 + n * 50,
            portionDescription: 'One synthetic serving',
            portionQuantity: 1,
            portionUnit: 'SERVING',
            estimated: true,
            source: 'Development synthetic fixture',
            sourceUpdatedAt: new Date('2026-09-08T00:00:00Z'),
            notes: 'Not verified nutrition; development demonstration only.',
          },
        });
      }
      const existing = await tx.menuVersion.findUnique({
        where: { id: fixtureId(50) },
      });
      if (!existing) {
        await tx.menuVersion.create({
          data: {
            id: fixtureId(50),
            messId: fixtureId(20),
            version: 1,
            title: 'Synthetic twelve-day development menu',
            startsOn: new Date('2026-09-08'),
            endsOn: new Date('2026-09-19'),
          },
        });
        for (let day = 0; day < 12; day++) {
          const date = new Date(Date.UTC(2026, 8, 8 + day));
          await tx.menuDay.create({
            data: { id: fixtureId(100 + day), menuId: fixtureId(50), date },
          });
          const periods = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const;
          for (const [index, mealPeriod] of periods.entries()) {
            await tx.menuItem.create({
              data: {
                id: fixtureId(200 + day * 4 + index),
                menuDayId: fixtureId(100 + day),
                mealPeriod,
                position: 0,
                nutritionRevisionId: fixtureId(
                  40 + (index === 3 && day % 2 === 1 ? 4 : index),
                ),
              },
            });
          }
        }
        await tx.menuVersion.update({
          where: { id: fixtureId(50) },
          data: {
            status: 'PUBLISHED',
            publishedAt: new Date('2026-09-08T00:00:00Z'),
          },
        });
      }
      // Small manually verified 2024 reference catalogue, installed only by guarded development seed.
      // Never overwrite centrally maintained coefficients on repeat seed.
      for (const [id, code, name, met, sourceCode, page] of [
        [
          61,
          'reference-walking-moderate',
          'Walking on firm level ground, 2.8–3.4 mph',
          '3.80',
          '17190',
          'walking',
        ],
        [
          62,
          'reference-cycling-moderate',
          'Cycling at 12–13.9 mph',
          '8.00',
          '01030',
          'bicycling',
        ],
        [
          63,
          'reference-resistance',
          'Resistance exercises, varied loads, 8–15 repetitions',
          '3.50',
          '02054',
          'conditioning-exercise',
        ],
      ] as const) {
        await tx.activityDefinition.upsert({
          where: { id: fixtureId(id) },
          update: {},
          create: {
            id: fixtureId(id),
            code,
            name,
            active: true,
            met,
            sourceCode,
            source:
              '2024 Adult Compendium; https://pacompendium.com/' + page + '/',
          },
        });
      }
      await tx.activityDefinition.upsert({
        where: { id: fixtureId(60) },
        update: {},
        create: { id: fixtureId(60), code: 'walking', name: 'Walking' },
      });
    },
    { timeout: 30000 },
  );
}
