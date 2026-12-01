import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/index.js';
import { Prisma } from '../src/generated/prisma/client.js';
import { verifyTestDatabase } from '../scripts/local-guard.js';
import { fixtureId as id } from '../scripts/seed-data.js';

let db: ReturnType<typeof createDatabase>;
const instant = new Date('2026-09-07T20:00:00Z');
const context = {
  occurredAt: instant,
  localDate: new Date('2026-09-08'),
  timezone: 'Asia/Kolkata',
};
const rollback = new Error('intentional test rollback');
type Tx = Prisma.TransactionClient;
async function isolated(body: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await db.client.$transaction(
      async (tx) => {
        await body(tx);
        throw rollback;
      },
      { timeout: 10000 },
    );
  } catch (error) {
    if (error !== rollback) throw error;
  }
}
async function rejected(
  operation: Promise<unknown>,
  code?: string,
): Promise<void> {
  try {
    await operation;
  } catch (error) {
    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect([code ?? 'P2039']).toContain(
      (error as Prisma.PrismaClientKnownRequestError).code,
    );
    return;
  }
  throw new Error('Expected PostgreSQL to reject the invalid write');
}
const userData = (n: number) => ({
  id: id(n),
  email: `fixture-${n}@example.invalid`,
  normalizedEmail: `fixture-${n}@example.invalid`,
});
const mealData = (n = 500, userId = id(2)) => ({
  id: id(n),
  userId,
  mealPeriod: 'DINNER' as const,
  ...context,
});
const snapshotData = (mealRecordId = id(500), userId = id(2)) => ({
  id: id(501),
  mealRecordId,
  userId,
  menuItemId: id(200),
  nutritionRevisionId: id(40),
  itemNameSnapshot: 'Synthetic dish 1',
  portionDescriptionSnapshot: 'One synthetic serving',
  portionUnitSnapshot: 'SERVING' as const,
  portionQuantitySnapshot: 1,
  quantity: 2,
  caloriesPerPortionSnapshot: 100,
  caloriesKcalSnapshot: 200,
  estimatedSnapshot: true,
  sourceSnapshot: 'Development synthetic fixture',
});
const workoutData = () => ({
  userId: id(2),
  activityDefinitionId: id(60),
  activityNameSnapshot: 'Walking',
  durationMinutes: 30,
  ...context,
});

beforeAll(async () => {
  db = createDatabase(await verifyTestDatabase());
  await db.connect();
});
afterAll(async () => {
  await db?.disconnect();
});

describe('real PostgreSQL persistence invariants', () => {
  it('rejects NUMERIC NaN weight values at the SQL boundary', () =>
    isolated(async (tx) => {
      await rejected(
        tx.$executeRaw`INSERT INTO "WeightEntry" (id, "userId", "weightKg", "measuredAt", "localDate", timezone, "updatedAt") VALUES (${id(500)}::uuid, ${id(2)}::uuid, 'NaN'::numeric, ${instant}, ${context.localDate}, 'Asia/Kolkata', now())`,
        'P2010',
      );
    }));
  it('requires the archive timestamp instead of accepting SQL NULL', () =>
    isolated(async (tx) => {
      await rejected(
        tx.menuVersion.update({
          where: { id: id(50) },
          data: { status: 'ARCHIVED' },
        }),
      );
    }));
  it('prevents overlapping published schedules for the same mess', () =>
    isolated(async (tx) => {
      const menu = await tx.menuVersion.create({
        data: {
          messId: id(20),
          version: 2,
          title: 'Overlap',
          startsOn: context.localDate,
          endsOn: context.localDate,
        },
      });
      const day = await tx.menuDay.create({
        data: { menuId: menu.id, date: context.localDate },
      });
      await tx.menuItem.create({
        data: {
          menuDayId: day.id,
          mealPeriod: 'LUNCH',
          nutritionRevisionId: id(40),
          position: 0,
        },
      });
      await rejected(
        tx.menuVersion.update({
          where: { id: menu.id },
          data: { status: 'PUBLISHED', publishedAt: instant },
        }),
        'P2039',
      );
    }));
  it('prevents overlapping goal intervals', () =>
    isolated(async (tx) => {
      await tx.fitnessGoal.create({
        data: { userId: id(2), kind: 'GENERAL_FITNESS', effectiveAt: instant },
      });
      await rejected(
        tx.fitnessGoal.create({
          data: {
            userId: id(2),
            kind: 'WEIGHT_LOSS',
            effectiveAt: new Date('2026-09-09'),
          },
        }),
        'P2039',
      );
    }));
  it('prevents a second successor for the same session', () =>
    isolated(async (tx) => {
      const first = await tx.authSession.create({
        data: {
          userId: id(2),
          credentialHash: 'a'.repeat(64),
          expiresAt: new Date('2099-01-01'),
        },
      });
      const data = {
        userId: id(2),
        familyId: first.familyId,
        previousSessionId: first.id,
        expiresAt: new Date('2099-01-01'),
      };
      await tx.authSession.create({
        data: { ...data, credentialHash: 'b'.repeat(64) },
      });
      await rejected(
        tx.authSession.create({
          data: { ...data, credentialHash: 'c'.repeat(64) },
        }),
        'P2002',
      );
    }));
  it('freezes meal snapshots after insertion', () =>
    isolated(async (tx) => {
      await tx.mealRecord.create({ data: mealData() });
      await tx.mealRecordItem.create({ data: snapshotData() });
      await rejected(
        tx.mealRecordItem.update({
          where: { id: id(501) },
          data: { caloriesKcalSnapshot: 999 },
        }),
      );
    }));
  it('rejects a target estimate linked to another student’s goal', () =>
    isolated(async (tx) => {
      await tx.user.create({ data: userData(300) });
      const goal = await tx.fitnessGoal.create({
        data: {
          userId: id(300),
          kind: 'GENERAL_FITNESS',
          effectiveAt: instant,
        },
      });
      await rejected(
        tx.calorieTargetEstimate.create({
          data: {
            userId: id(2),
            goalId: goal.id,
            targetKcal: 1,
            estimatorName: 'test-only',
            estimatorVersion: '0',
            assumptionsVersion: '0',
            calculatedAt: instant,
            localDate: context.localDate,
            timezone: context.timezone,
          },
        }),
        'P2003',
      );
    }));
  it('rejects duplicate item placement within a draft meal period', () =>
    isolated(async (tx) => {
      const menu = await tx.menuVersion.create({
        data: {
          messId: id(21),
          version: 1,
          title: 'Draft',
          startsOn: context.localDate,
          endsOn: context.localDate,
        },
      });
      const day = await tx.menuDay.create({
        data: { menuId: menu.id, date: context.localDate },
      });
      const data = {
        menuDayId: day.id,
        mealPeriod: 'LUNCH' as const,
        nutritionRevisionId: id(40),
        position: 0,
      };
      await tx.menuItem.create({ data });
      await rejected(
        tx.menuItem.create({ data: { ...data, nutritionRevisionId: id(41) } }),
        'P2002',
      );
    }));
  it('cascades student erasure across targets and rotated sessions safely', () =>
    isolated(async (tx) => {
      const goal = await tx.fitnessGoal.create({
        data: { userId: id(2), kind: 'GENERAL_FITNESS', effectiveAt: instant },
      });
      await tx.calorieTargetEstimate.create({
        data: {
          userId: id(2),
          goalId: goal.id,
          targetKcal: 1,
          estimatorName: 'test-only',
          estimatorVersion: '0',
          assumptionsVersion: '0',
          calculatedAt: instant,
          localDate: context.localDate,
          timezone: context.timezone,
        },
      });
      const first = await tx.authSession.create({
        data: {
          userId: id(2),
          credentialHash: 'a'.repeat(64),
          expiresAt: new Date('2099-01-01'),
        },
      });
      await tx.authSession.create({
        data: {
          userId: id(2),
          familyId: first.familyId,
          previousSessionId: first.id,
          credentialHash: 'b'.repeat(64),
          expiresAt: new Date('2099-01-01'),
        },
      });
      await tx.user.delete({ where: { id: id(2) } });
      expect(await tx.calorieTargetEstimate.count()).toBe(0);
      expect(await tx.authSession.count()).toBe(0);
    }));
  it('reconstructs the synthetic menu with hostel/mess relationships and all periods', async () => {
    expect(await db.client.hostel.count()).toBe(2);
    expect(await db.client.mess.count()).toBe(2);
    const menu = await db.client.menuVersion.findUniqueOrThrow({
      where: { id: id(50) },
      include: {
        mess: { include: { hostel: true } },
        days: { include: { items: true } },
      },
    });
    expect(menu.status).toBe('PUBLISHED');
    expect(menu.days).toHaveLength(12);
    expect(
      menu.days.every(
        (day) => new Set(day.items.map((item) => item.mealPeriod)).size === 4,
      ),
    ).toBe(true);
    expect(menu.mess.hostel.id).toBe(id(10));
    expect(
      await db.client.user.count({
        where: { status: 'DISABLED', passwordHash: null },
      }),
    ).toBe(2);
  });
  it('enforces normalized email uniqueness across case and outer whitespace', () =>
    isolated(async (tx) => {
      await tx.user.create({
        data: {
          ...userData(300),
          email: 'Case@Example.invalid',
          normalizedEmail: 'case@example.invalid',
        },
      });
      await rejected(
        tx.user.create({
          data: {
            ...userData(301),
            email: ' CASE@example.invalid ',
            normalizedEmail: 'case@example.invalid',
          },
        }),
        'P2002',
      );
    }));
  it('rejects a mismatched normalized email', () =>
    isolated(async (tx) => {
      await rejected(
        tx.user.create({
          data: {
            ...userData(300),
            normalizedEmail: 'different@example.invalid',
          },
        }),
      );
    }));
  it('rejects invalid user roles at the database enum boundary', () =>
    isolated(async (tx) => {
      await rejected(
        tx.$executeRaw`UPDATE "User" SET role = 'SUPERUSER'::"UserRole" WHERE id = ${id(2)}::uuid`,
        'P2010',
      );
    }));
  it('defaults future identities to pending STUDENT without credentials', () =>
    isolated(async (tx) => {
      const user = await tx.user.create({ data: userData(300) });
      expect(user.role).toBe('STUDENT');
      expect(user.status).toBe('PENDING');
      expect(user.passwordHash).toBeNull();
    }));
  it('rejects plaintext password storage', () =>
    isolated(async (tx) => {
      await rejected(
        tx.user.create({
          data: { ...userData(300), passwordHash: 'plaintext-is-not-a-hash' },
        }),
      );
    }));
  it('rejects active users without a password hash', () =>
    isolated(async (tx) => {
      await rejected(
        tx.user.create({ data: { ...userData(300), status: 'ACTIVE' } }),
      );
    }));
  it('enforces one profile per student', () =>
    isolated(async (tx) => {
      await rejected(
        tx.userProfile.create({ data: { userId: id(2) } }),
        'P2002',
      );
    }));
  it('does not represent administrators as private fitness owners', () =>
    isolated(async (tx) => {
      await rejected(tx.userProfile.create({ data: { userId: id(1) } }));
    }));
  it('rejects orphaned hostel/mess relationships', () =>
    isolated(async (tx) => {
      await rejected(
        tx.mess.create({
          data: {
            hostelId: id(999),
            code: 'orphan',
            name: 'Orphan',
            timezone: 'UTC',
          },
        }),
        'P2003',
      );
    }));
  it('enforces mess code uniqueness within a hostel', () =>
    isolated(async (tx) => {
      await rejected(
        tx.mess.create({
          data: {
            hostelId: id(10),
            code: 'synthetic-mess',
            name: 'Duplicate',
            timezone: 'UTC',
          },
        }),
        'P2002',
      );
    }));
  it('preserves unavailable nutrition as NULL and allows genuine zero', () =>
    isolated(async (tx) => {
      expect(
        (
          await tx.foodNutritionRevision.findUniqueOrThrow({
            where: { id: id(44) },
          })
        ).caloriesKcal,
      ).toBeNull();
      const revision = await tx.foodNutritionRevision.create({
        data: {
          foodItemId: id(30),
          revision: 2,
          name: 'Zero fixture',
          caloriesKcal: 0,
          portionDescription: 'Synthetic serving',
          portionQuantity: 1,
          portionUnit: 'SERVING',
          estimated: true,
          source: 'Development synthetic fixture',
        },
      });
      expect(revision.caloriesKcal?.toString()).toBe('0');
      await tx.mealRecord.create({ data: mealData() });
      const item = await tx.mealRecordItem.create({
        data: {
          ...snapshotData(),
          menuItemId: null,
          nutritionRevisionId: id(44),
          caloriesPerPortionSnapshot: null,
          caloriesKcalSnapshot: null,
        },
      });
      expect(item.caloriesKcalSnapshot).toBeNull();
    }));
  it('rejects negative nutrition calories', () =>
    isolated(async (tx) => {
      await rejected(
        tx.foodNutritionRevision.create({
          data: {
            foodItemId: id(30),
            revision: 2,
            name: 'Invalid',
            caloriesKcal: -1,
            portionDescription: 'Serving',
            portionQuantity: 1,
            portionUnit: 'SERVING',
            source: 'Development synthetic fixture',
          },
        }),
      );
    }));
  it.each([0, -1])('rejects invalid workout duration %s', (durationMinutes) =>
    isolated(async (tx) => {
      await rejected(
        tx.workoutRecord.create({
          data: { ...workoutData(), durationMinutes },
        }),
      );
    }),
  );
  it('rejects negative expenditure', () =>
    isolated(async (tx) => {
      await rejected(
        tx.workoutRecord.create({
          data: {
            ...workoutData(),
            expenditureKcalSnapshot: -1,
            estimatorName: 'fixture',
            estimatorVersion: '1',
            assumptionsVersion: '1',
          },
        }),
      );
    }));
  it('requires estimator metadata for a known expenditure', () =>
    isolated(async (tx) => {
      await rejected(
        tx.workoutRecord.create({
          data: { ...workoutData(), expenditureKcalSnapshot: 10 },
        }),
      );
    }));
  it.each([0, -1])('rejects invalid weight %s', (weightKg) =>
    isolated(async (tx) => {
      await rejected(
        tx.weightEntry.create({
          data: {
            userId: id(2),
            weightKg,
            measuredAt: instant,
            localDate: context.localDate,
            timezone: context.timezone,
          },
        }),
      );
    }),
  );
  it('retains exact kg precision and scoped measurement uniqueness', () =>
    isolated(async (tx) => {
      const data = {
        userId: id(2),
        weightKg: '65.125',
        measuredAt: instant,
        localDate: context.localDate,
        timezone: context.timezone,
      };
      expect((await tx.weightEntry.create({ data })).weightKg.toString()).toBe(
        '65.125',
      );
      await rejected(tx.weightEntry.create({ data }), 'P2002');
    }));
  it('detects retry payload differences and rejects duplicate actor/operation/key', () =>
    isolated(async (tx) => {
      const data = {
        actorId: id(2),
        operation: 'meal.create',
        key: 'test-retry',
        requestFingerprint: 'a'.repeat(64),
        expiresAt: new Date('2099-01-01'),
      };
      const first = await tx.idempotencyRecord.create({ data });
      expect(first.requestFingerprint).not.toBe('b'.repeat(64));
      await tx.idempotencyRecord.create({
        data: { ...data, operation: 'workout.create' },
      });
      await rejected(
        tx.idempotencyRecord.create({
          data: { ...data, requestFingerprint: 'b'.repeat(64) },
        }),
        'P2002',
      );
    }));
  it('scopes private record queries to their owners', () =>
    isolated(async (tx) => {
      await tx.user.create({ data: userData(300) });
      await tx.mealRecord.create({ data: mealData() });
      await tx.mealRecord.create({ data: mealData(502, id(300)) });
      expect(
        await tx.mealRecord.count({
          where: { userId: id(2), localDate: context.localDate },
        }),
      ).toBe(1);
      expect(await tx.mealRecord.count({ where: { userId: id(1) } })).toBe(0);
      await tx.workoutRecord.create({ data: workoutData() });
      expect(await tx.workoutRecord.count({ where: { userId: id(300) } })).toBe(
        0,
      );
    }));
  it('rejects meal-item ownership crossing a student boundary', () =>
    isolated(async (tx) => {
      await tx.user.create({ data: userData(300) });
      await tx.mealRecord.create({ data: mealData() });
      await rejected(
        tx.mealRecordItem.create({ data: snapshotData(id(500), id(300)) }),
        'P2003',
      );
    }));
  it('rejects mismatched menu/nutrition references', () =>
    isolated(async (tx) => {
      await tx.mealRecord.create({ data: mealData() });
      await rejected(
        tx.mealRecordItem.create({
          data: { ...snapshotData(), nutritionRevisionId: id(41) },
        }),
        'P2003',
      );
    }));
  it('preserves historical snapshots after food changes and menu archival', () =>
    isolated(async (tx) => {
      await tx.mealRecord.create({ data: mealData() });
      await tx.mealRecordItem.create({ data: snapshotData() });
      await tx.foodItem.update({
        where: { id: id(30) },
        data: { name: 'Future name' },
      });
      await tx.foodNutritionRevision.create({
        data: {
          foodItemId: id(30),
          revision: 2,
          name: 'Future name',
          caloriesKcal: 999,
          portionDescription: 'New serving',
          portionQuantity: 1,
          portionUnit: 'SERVING',
          source: 'Development synthetic fixture',
        },
      });
      await tx.menuVersion.update({
        where: { id: id(50) },
        data: { status: 'ARCHIVED', archivedAt: new Date('2026-09-20') },
      });
      const item = await tx.mealRecordItem.findUniqueOrThrow({
        where: { id: id(501) },
      });
      expect(item.itemNameSnapshot).toBe('Synthetic dish 1');
      expect(item.caloriesKcalSnapshot?.toString()).toBe('200');
      expect(await tx.mealRecord.count()).toBe(1);
      await rejected(tx.menuVersion.delete({ where: { id: id(50) } }));
    }));
  it('prevents editing a nutrition revision already used by menus', () =>
    isolated(async (tx) => {
      await rejected(
        tx.foodNutritionRevision.update({
          where: { id: id(40) },
          data: { caloriesKcal: 999 },
        }),
      );
    }));
  it('prevents deletion of referenced nutrition history', () =>
    isolated(async (tx) => {
      await rejected(
        tx.foodNutritionRevision.delete({ where: { id: id(40) } }),
        'P2003',
      );
    }));
  it('freezes published menu children', () =>
    isolated(async (tx) => {
      await rejected(
        tx.menuItem.update({
          where: { id: id(200) },
          data: { nutritionRevisionId: id(41) },
        }),
      );
    }));
  it('rejects empty publication', () =>
    isolated(async (tx) => {
      const menu = await tx.menuVersion.create({
        data: {
          messId: id(21),
          version: 1,
          title: 'Empty',
          startsOn: context.localDate,
          endsOn: context.localDate,
        },
      });
      await rejected(
        tx.menuVersion.update({
          where: { id: menu.id },
          data: { status: 'PUBLISHED', publishedAt: instant },
        }),
      );
    }));
  it('rejects duplicate menu dates', () =>
    isolated(async (tx) => {
      const menu = await tx.menuVersion.create({
        data: {
          messId: id(21),
          version: 1,
          title: 'Draft',
          startsOn: context.localDate,
          endsOn: context.localDate,
        },
      });
      await tx.menuDay.create({
        data: { menuId: menu.id, date: context.localDate },
      });
      await rejected(
        tx.menuDay.create({
          data: { menuId: menu.id, date: context.localDate },
        }),
        'P2002',
      );
    }));
  it('rejects scheduled days outside effective dates', () =>
    isolated(async (tx) => {
      const menu = await tx.menuVersion.create({
        data: {
          messId: id(21),
          version: 1,
          title: 'Draft',
          startsOn: context.localDate,
          endsOn: context.localDate,
        },
      });
      await rejected(
        tx.menuDay.create({
          data: { menuId: menu.id, date: new Date('2026-09-09') },
        }),
      );
    }));
  it('hard deletes unused drafts and their children', () =>
    isolated(async (tx) => {
      const menu = await tx.menuVersion.create({
        data: {
          messId: id(21),
          version: 1,
          title: 'Draft',
          startsOn: context.localDate,
          endsOn: context.localDate,
        },
      });
      const day = await tx.menuDay.create({
        data: { menuId: menu.id, date: context.localDate },
      });
      const item = await tx.menuItem.create({
        data: {
          menuDayId: day.id,
          mealPeriod: 'LUNCH',
          nutritionRevisionId: id(40),
          position: 0,
        },
      });
      await tx.menuVersion.delete({ where: { id: menu.id } });
      expect(
        await tx.menuItem.findUnique({ where: { id: item.id } }),
      ).toBeNull();
    }));
  it('retains historical local days when the profile timezone changes', () =>
    isolated(async (tx) => {
      await tx.mealRecord.create({ data: mealData() });
      await tx.userProfile.update({
        where: { userId: id(2) },
        data: { timezone: 'America/New_York' },
      });
      const meal = await tx.mealRecord.findUniqueOrThrow({
        where: { id: id(500) },
      });
      expect(meal.localDate.toISOString()).toBe('2026-09-08T00:00:00.000Z');
      expect(meal.occurredAt.toISOString()).toBe('2026-09-07T20:00:00.000Z');
      expect(meal.timezone).toBe('Asia/Kolkata');
    }));
  it('rejects an inconsistent local date', () =>
    isolated(async (tx) => {
      await rejected(
        tx.mealRecord.create({
          data: { ...mealData(), localDate: new Date('2026-09-07') },
        }),
      );
    }));
  it('rejects unknown timezones', () =>
    isolated(async (tx) => {
      await rejected(
        tx.mealRecord.create({
          data: { ...mealData(), timezone: 'Unknown/Zone' },
        }),
      );
    }));
  it('requires a non-null event timezone and local date at the SQL boundary', () =>
    isolated(async (tx) => {
      await rejected(
        tx.$executeRaw`INSERT INTO "MealRecord" (id, "userId", "mealPeriod", "occurredAt", "updatedAt") VALUES (${id(500)}::uuid, ${id(2)}::uuid, 'LUNCH', now(), now())`,
        'P2010',
      );
    }));
  it('supports session families, rotation references and revocation', () =>
    isolated(async (tx) => {
      const first = await tx.authSession.create({
        data: {
          userId: id(2),
          credentialHash: 'a'.repeat(64),
          expiresAt: new Date('2099-01-01'),
        },
      });
      const second = await tx.authSession.create({
        data: {
          userId: id(2),
          familyId: first.familyId,
          previousSessionId: first.id,
          credentialHash: 'b'.repeat(64),
          expiresAt: new Date('2099-01-01'),
        },
      });
      expect(second.previousSessionId).toBe(first.id);
      expect(
        (
          await tx.authSession.updateMany({
            where: { userId: id(2), familyId: first.familyId },
            data: { revokedAt: new Date() },
          })
        ).count,
      ).toBe(2);
    }));
  it('rejects session rotation across owners/families', () =>
    isolated(async (tx) => {
      const first = await tx.authSession.create({
        data: {
          userId: id(2),
          credentialHash: 'a'.repeat(64),
          expiresAt: new Date('2099-01-01'),
        },
      });
      await rejected(
        tx.authSession.create({
          data: {
            userId: id(1),
            familyId: first.familyId,
            previousSessionId: first.id,
            credentialHash: 'b'.repeat(64),
            expiresAt: new Date('2099-01-01'),
          },
        }),
        'P2003',
      );
    }));
  it('rejects plaintext session credentials', () =>
    isolated(async (tx) => {
      await rejected(
        tx.authSession.create({
          data: {
            userId: id(2),
            credentialHash: 'plaintext',
            expiresAt: new Date('2099-01-01'),
          },
        }),
      );
    }));
  it('preserves target estimates when a later goal starts', () =>
    isolated(async (tx) => {
      const first = await tx.fitnessGoal.create({
        data: { userId: id(2), kind: 'GENERAL_FITNESS', effectiveAt: instant },
      });
      // Synthetic invariant fixture, never seeded or presented as an actual recommendation.
      const estimate = await tx.calorieTargetEstimate.create({
        data: {
          userId: id(2),
          goalId: first.id,
          targetKcal: 1,
          estimatorName: 'test-only',
          estimatorVersion: '0',
          assumptionsVersion: '0',
          calculatedAt: instant,
          localDate: context.localDate,
          timezone: context.timezone,
        },
      });
      const later = new Date('2026-10-01');
      await tx.fitnessGoal.update({
        where: { id: first.id },
        data: { endedAt: later },
      });
      await tx.fitnessGoal.create({
        data: { userId: id(2), kind: 'MUSCLE_GAIN', effectiveAt: later },
      });
      expect(
        (
          await tx.calorieTargetEstimate.findUniqueOrThrow({
            where: { id: estimate.id },
          })
        ).goalId,
      ).toBe(first.id);
      await rejected(
        tx.fitnessGoal.delete({ where: { id: first.id } }),
        'P2003',
      );
    }));
  it('records admin menu audit events and restricts audited actor deletion', () =>
    isolated(async (tx) => {
      const event = await tx.adminAuditEvent.create({
        data: {
          actorId: id(1),
          action: 'PUBLISH',
          targetType: 'MENU',
          targetId: id(50),
          reasonCode: 'SYNTHETIC_TEST',
        },
      });
      expect(event.targetId).toBe(id(50));
      await rejected(tx.user.delete({ where: { id: id(1) } }), 'P2003');
    }));
  it('rejects student admin-audit actors', () =>
    isolated(async (tx) => {
      await rejected(
        tx.adminAuditEvent.create({
          data: {
            actorId: id(2),
            action: 'PUBLISH',
            targetType: 'MENU',
            targetId: id(50),
          },
        }),
      );
    }));
  it('makes admin audit events append-only', () =>
    isolated(async (tx) => {
      const event = await tx.adminAuditEvent.create({
        data: {
          actorId: id(1),
          action: 'CREATE',
          targetType: 'MENU',
          targetId: id(50),
        },
      });
      await rejected(tx.adminAuditEvent.delete({ where: { id: event.id } }));
    }));
  it('deletes student-owned records without deleting menu history', () =>
    isolated(async (tx) => {
      await tx.mealRecord.create({ data: mealData() });
      await tx.mealRecordItem.create({ data: snapshotData() });
      await tx.workoutRecord.create({ data: workoutData() });
      await tx.user.delete({ where: { id: id(2) } });
      expect(await tx.mealRecordItem.count()).toBe(0);
      expect(await tx.workoutRecord.count()).toBe(0);
      expect(await tx.menuVersion.count()).toBe(1);
    }));
});
