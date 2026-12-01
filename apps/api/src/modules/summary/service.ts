import type { Prisma, PrismaClient } from '@hostelfit/db';
import { intakeSummary, compareTarget } from '@hostelfit/domain';
import type { AuthContext } from '../auth/service.js';
import { studentTransaction } from '../auth/student-transaction.js';
interface Day {
  day: string;
  target: string | null;
  maintenance: string | null;
  kind: string | null;
  estimatorName: string | null;
  estimatorVersion: string | null;
  calculatedAt: Date | null;
  activatedAt: Date | null;
  meals: number;
  items: number;
  knownItems: number;
  kcal: string | null;
  workouts: number;
  knownWorkouts: number;
  expenditure: string | null;
  duration: string | null;
}
export class DailySummaryService {
  constructor(
    private db: PrismaClient,
    private now = () => new Date(),
  ) {}
  async range(context: AuthContext, from: string, to: string) {
    return studentTransaction(this.db, context, this.now, false, (tx, now) =>
      readSummaryDays(tx, context.userId, from, to, now),
    );
  }
}
export async function readSummaryDays(
  tx: Prisma.TransactionClient,
  id: string,
  from: string,
  to: string,
  now: Date,
) {
  const rows = await tx.$queryRaw<Day[]>`
 WITH days AS (SELECT ${from}::date + n AS d FROM generate_series(0,${to}::date-${from}::date) n),
 meals AS (SELECT m."localDate" d,count(DISTINCT m.id)::int meals,count(i.id)::int items,count(i."caloriesKcalSnapshot")::int AS "knownItems",sum(i."caloriesKcalSnapshot")::text kcal
 FROM "MealRecord" m LEFT JOIN "MealRecordItem" i ON i."mealRecordId"=m.id AND i."userId"=m."userId" WHERE m."userId"=${id}::uuid AND m."localDate" BETWEEN ${from}::date AND ${to}::date GROUP BY 1),
 workouts AS (SELECT "localDate" d,count(*)::int workouts,count("expenditureKcalSnapshot")::int AS "knownWorkouts",sum("expenditureKcalSnapshot")::text expenditure,sum("durationMinutes")::text duration
 FROM "WorkoutRecord" WHERE "userId"=${id}::uuid AND "localDate" BETWEEN ${from}::date AND ${to}::date GROUP BY 1)
 SELECT to_char(days.d,'YYYY-MM-DD') AS day,t."targetKcal"::text target,t."maintenanceKcal"::text maintenance,g.kind::text kind,t."estimatorName",t."estimatorVersion",t."calculatedAt",a."activatedAt",
 coalesce(m.meals,0) meals,coalesce(m.items,0) items,coalesce(m."knownItems",0) "knownItems",m.kcal,
 coalesce(w.workouts,0) workouts,coalesce(w."knownWorkouts",0) "knownWorkouts",w.expenditure,w.duration
 FROM days LEFT JOIN meals m USING(d) LEFT JOIN workouts w USING(d)
 LEFT JOIN LATERAL (SELECT "targetId","activatedAt" FROM "TargetActivation" WHERE "userId"=${id}::uuid AND "localDate"<=days.d AND "activatedAt"<=${now} ORDER BY sequence DESC LIMIT 1) a ON true
 LEFT JOIN "CalorieTargetEstimate" t ON t.id=a."targetId" AND t."userId"=${id}::uuid LEFT JOIN "FitnessGoal" g ON g.id=t."goalId" AND g."userId"=t."userId" ORDER BY days.d`;
  return rows.map((day) => {
    const intake = intakeSummary(day.kcal ?? '0', day.items, day.knownItems);
    const workout = intakeSummary(
      day.expenditure ?? '0',
      day.workouts,
      day.knownWorkouts,
    );
    return {
      localDate: day.day,
      target:
        day.target === null
          ? { available: false }
          : {
              available: true,
              estimatedTargetKcal: day.target,
              estimatedMaintenanceKcal: day.maintenance,
              goal: day.kind,
              estimatorName: day.estimatorName,
              estimatorVersion: day.estimatorVersion,
              calculatedAt: day.calculatedAt!.toISOString(),
              activatedAt: day.activatedAt!.toISOString(),
            },
      intake: {
        hasLogs: day.meals > 0,
        status: intake.calculationStatus,
        knownCaloriesKcal: intake.knownCalories,
        mealCount: day.meals,
        loggedItemCount: day.items,
        missingNutritionItemCount: intake.missingNutritionItemCount,
      },
      workout: {
        hasLogs: day.workouts > 0,
        status: workout.calculationStatus,
        estimatedExpenditureKcal: workout.knownCalories,
        durationMinutes: day.duration,
        workoutCount: day.workouts,
        missingEstimateCount: workout.missingNutritionItemCount,
      },
      targetComparison: compareTarget(day.target, intake, day.meals > 0),
      calculationPolicy: {
        workoutTreatment: 'REPORTED_SEPARATELY_NOT_ADDED_TO_TARGET',
      },
    };
  });
}
