import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient } from '@hostelfit/db';
import {
  ageFromBirthYear,
  isIanaTimezone,
  scaledMeasurement,
  MifflinStJeorEstimator,
  EstimationError,
  estimatorName,
  estimatorVersion,
  assumptionsVersion,
  estimateAssumptions,
} from '@hostelfit/domain';
import type { GoalKind } from '@hostelfit/domain';
import {
  profileUpdateRequestSchema,
  fitnessGoalCreateRequestSchema,
} from '@hostelfit/contracts';
import type { HistoryQuery, ProfileUpdateRequest } from '@hostelfit/contracts';
import type { AuthContext } from '../auth/service.js';
import { requireStudentOwner } from '../auth/guards.js';
import { AuthError } from '../auth/errors.js';
import { ProfileError } from './errors.js';
import type { MissingField } from './errors.js';

type Tx = Prisma.TransactionClient;
type Profile = NonNullable<
  Awaited<ReturnType<Tx['userProfile']['findUnique']>>
>;
type Goal = NonNullable<Awaited<ReturnType<Tx['fitnessGoal']['findFirst']>>>;
type Target = NonNullable<
  Awaited<ReturnType<Tx['calorieTargetEstimate']['findFirst']>>
>;
const required: MissingField[] = [
  'birthYear',
  'heightCm',
  'weightKg',
  'estimatorSex',
  'activityLevel',
];
const profileDto = (p: Profile | null) => ({
  profile: p
    ? {
        displayName: p.displayName,
        birthYear: p.birthYear,
        heightCm: p.heightCm?.toNumber() ?? null,
        weightKg: p.weightKg?.toNumber() ?? null,
        estimatorSex: p.estimatorSex,
        activityLevel: p.activityLevel,
        timezone: p.timezone,
      }
    : null,
});
const goalDto = (g: Goal) => ({
  id: g.id,
  kind: g.kind,
  effectiveAt: g.effectiveAt.toISOString(),
  endedAt: g.endedAt?.toISOString() ?? null,
});
const targetDto = (t: Target, goal: GoalKind) => ({
  estimated: true as const,
  unit: 'KCAL' as const,
  estimatedTargetKcal: t.targetKcal.toNumber(),
  estimatedMaintenanceKcal: t.maintenanceKcal?.toNumber() ?? null,
  goalAdjustmentKcal: t.goalAdjustmentKcal?.toNumber() ?? null,
  goal,
  estimator: {
    name: t.estimatorName,
    version: t.estimatorVersion,
    assumptionsVersion: t.assumptionsVersion,
  },
  assumptions:
    t.assumptionsVersion === assumptionsVersion
      ? [...estimateAssumptions]
      : [
          'Historical estimate; consult the recorded estimator and assumptions version.',
        ],
  calculatedAt: t.calculatedAt.toISOString(),
  localDate: t.localDate.toISOString().slice(0, 10),
  timezone: t.timezone,
});
function localDate(instant: Date, timezone: string): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const part = (name: string) => parts.find((p) => p.type === name)!.value;
  return new Date(
    `${part('year')}-${part('month')}-${part('day')}T00:00:00.000Z`,
  );
}

export class ProfileGoalService {
  private readonly estimator = new MifflinStJeorEstimator();
  constructor(
    private readonly db: PrismaClient,
    private readonly now = () => new Date(),
  ) {}
  // Same user lock as authentication security changes. Revalidate after acquiring it.
  private async owned<T>(
    context: AuthContext,
    work: (tx: Tx, now: Date) => Promise<T>,
  ): Promise<T> {
    requireStudentOwner(context, context.userId);
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${context.userId}::uuid FOR UPDATE`;
        const now = this.now();
        const session = await tx.authSession.findFirst({
          where: {
            id: context.sessionId,
            userId: context.userId,
            revokedAt: null,
            expiresAt: { gt: now },
            user: { status: 'ACTIVE', role: 'STUDENT' },
          },
          select: { id: true },
        });
        if (!session) throw new AuthError('UNAUTHENTICATED');
        return work(tx, now);
      });
    } catch (error) {
      if (error instanceof EstimationError) throw new ProfileError(error.code);
      throw error;
    }
  }
  private current(tx: Tx, userId: string) {
    return tx.fitnessGoal.findFirst({
      where: { userId, endedAt: null },
      orderBy: { effectiveAt: 'desc' },
    });
  }
  private calculation(profile: Profile | null, goal: Goal | null, now: Date) {
    const missing = required.filter((key) => profile?.[key] == null);
    if (missing.length) throw new ProfileError('PROFILE_INCOMPLETE', missing);
    if (!goal) throw new ProfileError('GOAL_NOT_SET');
    const p = profile!;
    const input = {
      ageYears: ageFromBirthYear(p.birthYear!, now.getUTCFullYear()),
      heightCm: p.heightCm!.toNumber(),
      weightKg: p.weightKg!.toNumber(),
      estimatorSex: p.estimatorSex!,
      activityLevel: p.activityLevel!,
      goal: goal.kind,
    };
    const result = this.estimator.estimate(input);
    // Stable fixed-key serialization; no client fingerprints or calculated values.
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          goalId: goal.id,
          ...input,
          timezone: p.timezone,
          estimatorName,
          estimatorVersion,
          assumptionsVersion,
        }),
      )
      .digest('hex');
    return { input, result, fingerprint, profile: p, goal };
  }
  private async persist(
    tx: Tx,
    userId: string,
    now: Date,
    requiredResult = false,
  ) {
    const profile = await tx.userProfile.findUnique({ where: { userId } });
    const goal = await this.current(tx, userId);
    const activate = async (targetId: string | null) => {
      const previous = await tx.targetActivation.findFirst({
        where: { userId },
        orderBy: { sequence: 'desc' },
      });
      if ((previous?.targetId ?? null) === targetId) return;
      const timezone = profile?.timezone ?? 'UTC';
      await tx.targetActivation.create({
        data: {
          userId,
          targetId,
          activatedAt: now,
          localDate: localDate(now, timezone),
          timezone,
        },
      });
    };
    if (
      !requiredResult &&
      (!goal || required.some((key) => profile?.[key] == null))
    ) {
      await activate(null);
      return;
    }
    const c = this.calculation(profile, goal, now);
    const existing = await tx.calorieTargetEstimate.findUnique({
      where: {
        userId_inputFingerprint: { userId, inputFingerprint: c.fingerprint },
      },
    });
    if (existing) {
      await activate(existing.id);
      return targetDto(existing, c.goal.kind);
    }
    const latest = await tx.calorieTargetEstimate.findFirst({
      where: { userId },
      orderBy: { calculatedAt: 'desc' },
    });
    const calculatedAt = new Date(
      Math.max(
        now.getTime(),
        c.goal.effectiveAt.getTime(),
        (latest?.calculatedAt.getTime() ?? 0) + 1,
      ),
    );
    const target = await tx.calorieTargetEstimate.create({
      data: {
        userId,
        goalId: c.goal.id,
        targetKcal: c.result.estimatedTargetKcal,
        maintenanceKcal: c.result.maintenanceEstimateKcal,
        goalAdjustmentKcal: c.result.goalAdjustmentKcal,
        estimatorName,
        estimatorVersion,
        assumptionsVersion,
        ageYears: c.input.ageYears,
        heightCm: c.input.heightCm,
        weightKg: c.input.weightKg,
        estimatorSex: c.input.estimatorSex,
        activityLevel: c.input.activityLevel,
        inputFingerprint: c.fingerprint,
        calculatedAt,
        localDate: localDate(calculatedAt, c.profile.timezone),
        timezone: c.profile.timezone,
      },
    });
    await activate(target.id);
    return targetDto(target, c.goal.kind);
  }
  getProfile(context: AuthContext) {
    return this.owned(context, async (tx) =>
      profileDto(
        await tx.userProfile.findUnique({ where: { userId: context.userId } }),
      ),
    );
  }
  updateProfile(context: AuthContext, value: ProfileUpdateRequest) {
    const parsed = profileUpdateRequestSchema.safeParse(value);
    if (!parsed.success) throw new ProfileError('INVALID_PROFILE_INPUT');
    const input = parsed.data;
    return this.owned(context, async (tx, now) => {
      if (input.timezone !== undefined) {
        if (!isIanaTimezone(input.timezone))
          throw new ProfileError('INVALID_TIMEZONE');
        // Require support in both ICU and PostgreSQL, including accepted IANA aliases.
        const zones = await tx.$queryRaw<
          { name: string }[]
        >`SELECT name FROM pg_timezone_names WHERE name = ${input.timezone}`;
        if (!zones.length) throw new ProfileError('INVALID_TIMEZONE');
      }
      if (input.birthYear != null)
        ageFromBirthYear(input.birthYear, now.getUTCFullYear());
      if (input.heightCm != null) scaledMeasurement(input.heightCm, 2, 9999.99);
      if (input.weightKg != null)
        scaledMeasurement(input.weightKg, 3, 9999.999);
      const data = Object.fromEntries(
        Object.entries(input).filter(([, value]) => value !== undefined),
      ) as {
        [K in keyof ProfileUpdateRequest]?: Exclude<
          ProfileUpdateRequest[K],
          undefined
        >;
      };
      const p = await tx.userProfile.upsert({
        where: { userId: context.userId },
        create: { userId: context.userId, ...data },
        update: data,
      });
      await this.persist(tx, context.userId, now);
      return profileDto(p);
    });
  }
  currentGoal(context: AuthContext) {
    return this.owned(context, async (tx) => {
      const goal = await this.current(tx, context.userId);
      return { goal: goal ? goalDto(goal) : null };
    });
  }
  createGoal(context: AuthContext, kind: GoalKind) {
    if (!fitnessGoalCreateRequestSchema.safeParse({ kind }).success)
      throw new ProfileError('INVALID_GOAL');
    return this.owned(context, async (tx, now) => {
      const current = await this.current(tx, context.userId);
      if (current?.kind === kind) {
        await this.persist(tx, context.userId, now);
        return goalDto(current);
      }
      const effectiveAt = new Date(
        Math.max(now.getTime(), (current?.effectiveAt.getTime() ?? 0) + 1),
      );
      if (current)
        await tx.fitnessGoal.update({
          where: { id: current.id, userId: context.userId },
          data: { endedAt: effectiveAt },
        });
      const goal = await tx.fitnessGoal.create({
        data: { userId: context.userId, kind, effectiveAt },
      });
      await this.persist(tx, context.userId, now);
      return goalDto(goal);
    });
  }
  goalHistory(context: AuthContext, query: HistoryQuery) {
    return this.owned(context, async (tx) => {
      const cursor = query.cursor
        ? await tx.fitnessGoal.findFirst({
            where: { id: query.cursor, userId: context.userId },
          })
        : null;
      if (query.cursor && !cursor)
        throw new ProfileError('INVALID_PROFILE_INPUT');
      const goals = await tx.fitnessGoal.findMany({
        where: {
          userId: context.userId,
          ...(cursor ? { effectiveAt: { lt: cursor.effectiveAt } } : {}),
        },
        orderBy: { effectiveAt: 'desc' },
        take: query.limit + 1,
      });
      const page = goals.slice(0, query.limit);
      return {
        goals: page.map(goalDto),
        nextCursor: goals.length > query.limit ? page.at(-1)!.id : null,
      };
    });
  }
  target(context: AuthContext) {
    return this.owned(context, async (tx, now) => {
      const c = this.calculation(
        await tx.userProfile.findUnique({ where: { userId: context.userId } }),
        await this.current(tx, context.userId),
        now,
      );
      const target = await tx.calorieTargetEstimate.findUnique({
        where: {
          userId_inputFingerprint: {
            userId: context.userId,
            inputFingerprint: c.fingerprint,
          },
        },
      });
      if (!target) throw new ProfileError('TARGET_RECALCULATION_REQUIRED');
      return targetDto(target, c.goal.kind);
    });
  }
  recalculate(context: AuthContext) {
    return this.owned(
      context,
      async (tx, now) => (await this.persist(tx, context.userId, now, true))!,
    );
  }
  targetHistory(context: AuthContext, query: HistoryQuery) {
    return this.owned(context, async (tx) => {
      const cursor = query.cursor
        ? await tx.calorieTargetEstimate.findFirst({
            where: { id: query.cursor, userId: context.userId },
          })
        : null;
      if (query.cursor && !cursor)
        throw new ProfileError('INVALID_PROFILE_INPUT');
      const targets = await tx.calorieTargetEstimate.findMany({
        where: {
          userId: context.userId,
          ...(cursor
            ? {
                OR: [
                  { calculatedAt: { lt: cursor.calculatedAt } },
                  { calculatedAt: cursor.calculatedAt, id: { lt: cursor.id } },
                ],
              }
            : {}),
        },
        include: { goal: true },
        orderBy: [{ calculatedAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
      });
      const page = targets.slice(0, query.limit);
      return {
        estimates: page.map((t) => targetDto(t, t.goal.kind)),
        nextCursor: targets.length > query.limit ? page.at(-1)!.id : null,
      };
    });
  }
}
