BEGIN;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('STUDENT', 'ADMIN');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('PENDING', 'ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "FitnessGoalKind" AS ENUM ('WEIGHT_LOSS', 'MUSCLE_GAIN', 'GENERAL_FITNESS');

-- CreateEnum
CREATE TYPE "MenuStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MealPeriod" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK');

-- CreateEnum
CREATE TYPE "PortionUnit" AS ENUM ('SERVING', 'GRAM', 'MILLILITRE', 'PIECE');

-- CreateEnum
CREATE TYPE "EnergyUnit" AS ENUM ('KCAL');

-- CreateEnum
CREATE TYPE "IdempotencyStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ResultType" AS ENUM ('MEAL', 'WORKOUT', 'WEIGHT', 'MENU');

-- CreateEnum
CREATE TYPE "AdminAction" AS ENUM ('CREATE', 'UPDATE', 'PUBLISH', 'ARCHIVE', 'NUTRITION_REVISION');

-- CreateEnum
CREATE TYPE "AdminTargetType" AS ENUM ('HOSTEL', 'MESS', 'MENU', 'NUTRITION');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "normalizedEmail" VARCHAR(320) NOT NULL,
    "passwordHash" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'STUDENT',
    "status" "AccountStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "familyId" UUID NOT NULL,
    "credentialHash" CHAR(64) NOT NULL,
    "previousSessionId" UUID,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserProfile" (
    "userId" UUID NOT NULL,
    "displayName" VARCHAR(80),
    "birthYear" INTEGER,
    "heightCm" DECIMAL(6,2),
    "timezone" VARCHAR(100) NOT NULL DEFAULT 'UTC',
    "currentMessId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "FitnessGoal" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "FitnessGoalKind" NOT NULL,
    "effectiveAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FitnessGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalorieTargetEstimate" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "goalId" UUID NOT NULL,
    "targetKcal" DECIMAL(10,2) NOT NULL,
    "unit" "EnergyUnit" NOT NULL DEFAULT 'KCAL',
    "estimatorName" VARCHAR(100) NOT NULL,
    "estimatorVersion" VARCHAR(40) NOT NULL,
    "assumptionsVersion" VARCHAR(40) NOT NULL,
    "ageYears" INTEGER,
    "heightCm" DECIMAL(6,2),
    "weightKg" DECIMAL(7,3),
    "calculatedAt" TIMESTAMPTZ(3) NOT NULL,
    "localDate" DATE NOT NULL,
    "timezone" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalorieTargetEstimate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Hostel" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Hostel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mess" (
    "id" UUID NOT NULL,
    "hostelId" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "timezone" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Mess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodItem" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "FoodItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodNutritionRevision" (
    "id" UUID NOT NULL,
    "foodItemId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "caloriesKcal" DECIMAL(10,2),
    "portionDescription" VARCHAR(240) NOT NULL,
    "portionQuantity" DECIMAL(10,3) NOT NULL,
    "portionUnit" "PortionUnit" NOT NULL,
    "estimated" BOOLEAN NOT NULL DEFAULT true,
    "source" VARCHAR(240) NOT NULL,
    "sourceUpdatedAt" TIMESTAMPTZ(3),
    "notes" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FoodNutritionRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MenuVersion" (
    "id" UUID NOT NULL,
    "messId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "status" "MenuStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMPTZ(3),
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MenuVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MenuDay" (
    "id" UUID NOT NULL,
    "menuId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MenuDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MenuItem" (
    "id" UUID NOT NULL,
    "menuDayId" UUID NOT NULL,
    "mealPeriod" "MealPeriod" NOT NULL,
    "nutritionRevisionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MenuItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealRecord" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "mealPeriod" "MealPeriod" NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "localDate" DATE NOT NULL,
    "timezone" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MealRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MealRecordItem" (
    "id" UUID NOT NULL,
    "mealRecordId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "menuItemId" UUID,
    "nutritionRevisionId" UUID,
    "itemNameSnapshot" VARCHAR(160) NOT NULL,
    "portionDescriptionSnapshot" VARCHAR(240) NOT NULL,
    "portionUnitSnapshot" "PortionUnit" NOT NULL,
    "portionQuantitySnapshot" DECIMAL(10,3) NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL,
    "caloriesPerPortionSnapshot" DECIMAL(10,2),
    "caloriesKcalSnapshot" DECIMAL(10,2),
    "estimatedSnapshot" BOOLEAN NOT NULL,
    "sourceSnapshot" VARCHAR(240) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MealRecordItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityDefinition" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ActivityDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkoutRecord" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "activityDefinitionId" UUID NOT NULL,
    "activityNameSnapshot" VARCHAR(160) NOT NULL,
    "durationMinutes" DECIMAL(10,2) NOT NULL,
    "expenditureKcalSnapshot" DECIMAL(10,2),
    "estimatorName" VARCHAR(100),
    "estimatorVersion" VARCHAR(40),
    "assumptionsVersion" VARCHAR(40),
    "weightKgSnapshot" DECIMAL(7,3),
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "localDate" DATE NOT NULL,
    "timezone" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WorkoutRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeightEntry" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "weightKg" DECIMAL(7,3) NOT NULL,
    "measuredAt" TIMESTAMPTZ(3) NOT NULL,
    "localDate" DATE NOT NULL,
    "timezone" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WeightEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "operation" VARCHAR(80) NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "requestFingerprint" CHAR(64) NOT NULL,
    "status" "IdempotencyStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "resultType" "ResultType",
    "resultId" UUID,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditEvent" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" "AdminAction" NOT NULL,
    "targetType" "AdminTargetType" NOT NULL,
    "targetId" UUID NOT NULL,
    "requestId" UUID,
    "reasonCode" VARCHAR(64),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_normalizedEmail_key" ON "User"("normalizedEmail");

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_credentialHash_key" ON "AuthSession"("credentialHash");

-- CreateIndex
CREATE INDEX "AuthSession_userId_familyId_idx" ON "AuthSession"("userId", "familyId");

-- CreateIndex
CREATE INDEX "AuthSession_expiresAt_idx" ON "AuthSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_id_userId_familyId_key" ON "AuthSession"("id", "userId", "familyId");

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_previousSessionId_userId_familyId_key" ON "AuthSession"("previousSessionId", "userId", "familyId");

-- CreateIndex
CREATE INDEX "UserProfile_currentMessId_idx" ON "UserProfile"("currentMessId");

-- CreateIndex
CREATE UNIQUE INDEX "FitnessGoal_id_userId_key" ON "FitnessGoal"("id", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "FitnessGoal_userId_effectiveAt_key" ON "FitnessGoal"("userId", "effectiveAt");

-- CreateIndex
CREATE INDEX "CalorieTargetEstimate_userId_calculatedAt_idx" ON "CalorieTargetEstimate"("userId", "calculatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Hostel_code_key" ON "Hostel"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Mess_hostelId_code_key" ON "Mess"("hostelId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "FoodItem_code_key" ON "FoodItem"("code");

-- CreateIndex
CREATE UNIQUE INDEX "FoodNutritionRevision_foodItemId_revision_key" ON "FoodNutritionRevision"("foodItemId", "revision");

-- CreateIndex
CREATE INDEX "MenuVersion_messId_status_startsOn_idx" ON "MenuVersion"("messId", "status", "startsOn");

-- CreateIndex
CREATE UNIQUE INDEX "MenuVersion_messId_version_key" ON "MenuVersion"("messId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "MenuDay_menuId_date_key" ON "MenuDay"("menuId", "date");

-- CreateIndex
CREATE INDEX "MenuItem_nutritionRevisionId_idx" ON "MenuItem"("nutritionRevisionId");

-- CreateIndex
CREATE UNIQUE INDEX "MenuItem_id_nutritionRevisionId_key" ON "MenuItem"("id", "nutritionRevisionId");

-- CreateIndex
CREATE UNIQUE INDEX "MenuItem_menuDayId_mealPeriod_position_key" ON "MenuItem"("menuDayId", "mealPeriod", "position");

-- CreateIndex
CREATE UNIQUE INDEX "MenuItem_menuDayId_mealPeriod_nutritionRevisionId_key" ON "MenuItem"("menuDayId", "mealPeriod", "nutritionRevisionId");

-- CreateIndex
CREATE INDEX "MealRecord_userId_localDate_idx" ON "MealRecord"("userId", "localDate");

-- CreateIndex
CREATE INDEX "MealRecord_userId_occurredAt_idx" ON "MealRecord"("userId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "MealRecord_id_userId_key" ON "MealRecord"("id", "userId");

-- CreateIndex
CREATE INDEX "MealRecordItem_mealRecordId_userId_idx" ON "MealRecordItem"("mealRecordId", "userId");

-- CreateIndex
CREATE INDEX "MealRecordItem_menuItemId_nutritionRevisionId_idx" ON "MealRecordItem"("menuItemId", "nutritionRevisionId");

-- CreateIndex
CREATE INDEX "MealRecordItem_nutritionRevisionId_idx" ON "MealRecordItem"("nutritionRevisionId");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityDefinition_code_key" ON "ActivityDefinition"("code");

-- CreateIndex
CREATE INDEX "WorkoutRecord_userId_localDate_idx" ON "WorkoutRecord"("userId", "localDate");

-- CreateIndex
CREATE INDEX "WorkoutRecord_userId_occurredAt_idx" ON "WorkoutRecord"("userId", "occurredAt");

-- CreateIndex
CREATE INDEX "WorkoutRecord_activityDefinitionId_idx" ON "WorkoutRecord"("activityDefinitionId");

-- CreateIndex
CREATE INDEX "WeightEntry_userId_localDate_idx" ON "WeightEntry"("userId", "localDate");

-- CreateIndex
CREATE UNIQUE INDEX "WeightEntry_userId_measuredAt_key" ON "WeightEntry"("userId", "measuredAt");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_actorId_operation_key_key" ON "IdempotencyRecord"("actorId", "operation", "key");

-- CreateIndex
CREATE INDEX "AdminAuditEvent_actorId_createdAt_idx" ON "AdminAuditEvent"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminAuditEvent_targetType_targetId_createdAt_idx" ON "AdminAuditEvent"("targetType", "targetId", "createdAt");

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_previousSessionId_userId_familyId_fkey" FOREIGN KEY ("previousSessionId", "userId", "familyId") REFERENCES "AuthSession"("id", "userId", "familyId") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_currentMessId_fkey" FOREIGN KEY ("currentMessId") REFERENCES "Mess"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FitnessGoal" ADD CONSTRAINT "FitnessGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalorieTargetEstimate" ADD CONSTRAINT "CalorieTargetEstimate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalorieTargetEstimate" ADD CONSTRAINT "CalorieTargetEstimate_goalId_userId_fkey" FOREIGN KEY ("goalId", "userId") REFERENCES "FitnessGoal"("id", "userId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mess" ADD CONSTRAINT "Mess_hostelId_fkey" FOREIGN KEY ("hostelId") REFERENCES "Hostel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodNutritionRevision" ADD CONSTRAINT "FoodNutritionRevision_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "FoodItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MenuVersion" ADD CONSTRAINT "MenuVersion_messId_fkey" FOREIGN KEY ("messId") REFERENCES "Mess"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MenuDay" ADD CONSTRAINT "MenuDay_menuId_fkey" FOREIGN KEY ("menuId") REFERENCES "MenuVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_menuDayId_fkey" FOREIGN KEY ("menuDayId") REFERENCES "MenuDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_nutritionRevisionId_fkey" FOREIGN KEY ("nutritionRevisionId") REFERENCES "FoodNutritionRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealRecord" ADD CONSTRAINT "MealRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealRecordItem" ADD CONSTRAINT "MealRecordItem_mealRecordId_userId_fkey" FOREIGN KEY ("mealRecordId", "userId") REFERENCES "MealRecord"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealRecordItem" ADD CONSTRAINT "MealRecordItem_menuItemId_nutritionRevisionId_fkey" FOREIGN KEY ("menuItemId", "nutritionRevisionId") REFERENCES "MenuItem"("id", "nutritionRevisionId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MealRecordItem" ADD CONSTRAINT "MealRecordItem_nutritionRevisionId_fkey" FOREIGN KEY ("nutritionRevisionId") REFERENCES "FoodNutritionRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkoutRecord" ADD CONSTRAINT "WorkoutRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkoutRecord" ADD CONSTRAINT "WorkoutRecord_activityDefinitionId_fkey" FOREIGN KEY ("activityDefinitionId") REFERENCES "ActivityDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeightEntry" ADD CONSTRAINT "WeightEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAuditEvent" ADD CONSTRAINT "AdminAuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PostgreSQL-only integrity rules; Prisma schema remains the relational source of truth.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "User" ADD CONSTRAINT "User_normalized_email_check" CHECK ("normalizedEmail" = lower(btrim(email)) AND length("normalizedEmail") > 0),
 ADD CONSTRAINT "User_password_hash_check" CHECK ("passwordHash" IS NULL OR "passwordHash" LIKE '$argon2id$%'),
 ADD CONSTRAINT "User_active_credential_check" CHECK (status <> 'ACTIVE' OR "passwordHash" IS NOT NULL);
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_credential_check" CHECK ("credentialHash" ~ '^[a-f0-9]{64}$'),
 ADD CONSTRAINT "AuthSession_lifecycle_check" CHECK ("expiresAt" > "createdAt" AND ("revokedAt" IS NULL OR "revokedAt" >= "createdAt") AND ("previousSessionId" IS NULL OR "previousSessionId" <> id));
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_inputs_check" CHECK (("heightCm" IS NULL OR "heightCm" > 0) AND ("birthYear" IS NULL OR "birthYear" BETWEEN 1 AND EXTRACT(YEAR FROM "createdAt" AT TIME ZONE 'UTC')));
ALTER TABLE "FitnessGoal" ADD CONSTRAINT "FitnessGoal_interval_check" CHECK ("endedAt" IS NULL OR "endedAt" > "effectiveAt");
ALTER TABLE "FitnessGoal" ADD CONSTRAINT "FitnessGoal_no_overlap" EXCLUDE USING gist ("userId" WITH =, tstzrange("effectiveAt", "endedAt", '[)') WITH &&);
ALTER TABLE "CalorieTargetEstimate" ADD CONSTRAINT "CalorieTargetEstimate_values_check" CHECK ("targetKcal" >= 0 AND ("ageYears" IS NULL OR "ageYears" >= 0) AND ("heightCm" IS NULL OR "heightCm" > 0) AND ("weightKg" IS NULL OR "weightKg" > 0)),
 ADD CONSTRAINT "CalorieTargetEstimate_metadata_check" CHECK (length(btrim("estimatorName")) > 0 AND length(btrim("estimatorVersion")) > 0 AND length(btrim("assumptionsVersion")) > 0);
ALTER TABLE "FoodNutritionRevision" ADD CONSTRAINT "FoodNutritionRevision_values_check" CHECK (revision > 0 AND ("caloriesKcal" IS NULL OR "caloriesKcal" >= 0) AND "portionQuantity" > 0),
 ADD CONSTRAINT "FoodNutritionRevision_provenance_check" CHECK (length(btrim(name)) > 0 AND length(btrim(source)) > 0 AND length(btrim("portionDescription")) > 0);
ALTER TABLE "MenuVersion" ADD CONSTRAINT "MenuVersion_dates_check" CHECK (version > 0 AND "endsOn" >= "startsOn"),
 ADD CONSTRAINT "MenuVersion_lifecycle_check" CHECK (
 (status = 'DRAFT' AND "publishedAt" IS NULL AND "archivedAt" IS NULL) OR
 (status = 'PUBLISHED' AND "publishedAt" IS NOT NULL AND "archivedAt" IS NULL) OR
 (status = 'ARCHIVED' AND "publishedAt" IS NOT NULL AND "archivedAt" >= "publishedAt"));
ALTER TABLE "MenuVersion" ADD CONSTRAINT "MenuVersion_published_no_overlap" EXCLUDE USING gist ("messId" WITH =, daterange("startsOn", "endsOn", '[]') WITH &&) WHERE (status = 'PUBLISHED');
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_position_check" CHECK (position >= 0);
ALTER TABLE "MealRecordItem" ADD CONSTRAINT "MealRecordItem_snapshot_check" CHECK (
 quantity > 0 AND "portionQuantitySnapshot" > 0 AND
 ("caloriesPerPortionSnapshot" IS NULL OR "caloriesPerPortionSnapshot" >= 0) AND
 ("caloriesKcalSnapshot" IS NULL OR "caloriesKcalSnapshot" >= 0) AND
 (("caloriesPerPortionSnapshot" IS NULL) = ("caloriesKcalSnapshot" IS NULL)) AND
 ("menuItemId" IS NULL OR "nutritionRevisionId" IS NOT NULL) AND
 length(btrim("itemNameSnapshot")) > 0 AND length(btrim("portionDescriptionSnapshot")) > 0 AND length(btrim("sourceSnapshot")) > 0);
ALTER TABLE "WorkoutRecord" ADD CONSTRAINT "WorkoutRecord_values_check" CHECK ("durationMinutes" > 0 AND ("expenditureKcalSnapshot" IS NULL OR "expenditureKcalSnapshot" >= 0) AND ("weightKgSnapshot" IS NULL OR "weightKgSnapshot" > 0)),
 ADD CONSTRAINT "WorkoutRecord_estimator_check" CHECK (
 ("expenditureKcalSnapshot" IS NULL AND "estimatorName" IS NULL AND "estimatorVersion" IS NULL AND "assumptionsVersion" IS NULL) OR
 ("expenditureKcalSnapshot" IS NOT NULL AND "estimatorName" IS NOT NULL AND length(btrim("estimatorName")) > 0 AND "estimatorVersion" IS NOT NULL AND length(btrim("estimatorVersion")) > 0 AND "assumptionsVersion" IS NOT NULL AND length(btrim("assumptionsVersion")) > 0));
ALTER TABLE "WeightEntry" ADD CONSTRAINT "WeightEntry_positive_check" CHECK ("weightKg" > 0);
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_request_check" CHECK (length(btrim(operation)) > 0 AND length(btrim(key)) > 0 AND "requestFingerprint" ~ '^[a-f0-9]{64}$' AND "expiresAt" > "createdAt"),
 ADD CONSTRAINT "IdempotencyRecord_result_check" CHECK ((status = 'IN_PROGRESS' AND "resultType" IS NULL AND "resultId" IS NULL) OR (status = 'COMPLETED' AND "resultType" IS NOT NULL AND "resultId" IS NOT NULL));
ALTER TABLE "AdminAuditEvent" ADD CONSTRAINT "AdminAuditEvent_reason_check" CHECK ("reasonCode" IS NULL OR "reasonCode" ~ '^[A-Z][A-Z0-9_]{0,63}$');

CREATE FUNCTION hostelfit_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION '% history is immutable', TG_TABLE_NAME USING ERRCODE = '23514';
END $$;
CREATE TRIGGER nutrition_immutable BEFORE UPDATE ON "FoodNutritionRevision" FOR EACH ROW EXECUTE FUNCTION hostelfit_immutable();
CREATE TRIGGER target_immutable BEFORE UPDATE ON "CalorieTargetEstimate" FOR EACH ROW EXECUTE FUNCTION hostelfit_immutable();
CREATE TRIGGER meal_snapshot_immutable BEFORE UPDATE ON "MealRecordItem" FOR EACH ROW EXECUTE FUNCTION hostelfit_immutable();
CREATE TRIGGER workout_snapshot_immutable BEFORE UPDATE ON "WorkoutRecord" FOR EACH ROW EXECUTE FUNCTION hostelfit_immutable();
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON "AdminAuditEvent" FOR EACH ROW EXECUTE FUNCTION hostelfit_immutable();

CREATE FUNCTION hostelfit_identity_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME = 'User' AND NEW.role <> OLD.role THEN
  RAISE EXCEPTION 'Identity roles cannot be reassigned' USING ERRCODE = '23514';
 ELSIF TG_TABLE_NAME = 'FitnessGoal' AND (to_jsonb(NEW) - 'endedAt' - 'updatedAt') <> (to_jsonb(OLD) - 'endedAt' - 'updatedAt') THEN
  RAISE EXCEPTION 'Goal identity and inputs are historical' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER user_role_immutable BEFORE UPDATE ON "User" FOR EACH ROW EXECUTE FUNCTION hostelfit_identity_history();
CREATE TRIGGER goal_history BEFORE UPDATE ON "FitnessGoal" FOR EACH ROW EXECUTE FUNCTION hostelfit_identity_history();

CREATE FUNCTION hostelfit_student_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_role "UserRole";
BEGIN
 SELECT role INTO owner_role FROM "User" WHERE id = NEW."userId" FOR SHARE;
 IF owner_role IS NOT NULL AND owner_role <> 'STUDENT' THEN
  RAISE EXCEPTION 'Private records require a student owner' USING ERRCODE = '23514';
 END IF;
 IF TG_OP = 'UPDATE' AND NEW."userId" <> OLD."userId" THEN
  RAISE EXCEPTION 'Private ownership cannot be reassigned' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER profile_owner BEFORE INSERT OR UPDATE ON "UserProfile" FOR EACH ROW EXECUTE FUNCTION hostelfit_student_owner();
CREATE TRIGGER goal_owner BEFORE INSERT OR UPDATE ON "FitnessGoal" FOR EACH ROW EXECUTE FUNCTION hostelfit_student_owner();
CREATE TRIGGER target_owner BEFORE INSERT OR UPDATE ON "CalorieTargetEstimate" FOR EACH ROW EXECUTE FUNCTION hostelfit_student_owner();
CREATE TRIGGER meal_owner BEFORE INSERT OR UPDATE ON "MealRecord" FOR EACH ROW EXECUTE FUNCTION hostelfit_student_owner();
CREATE TRIGGER meal_item_owner BEFORE INSERT OR UPDATE ON "MealRecordItem" FOR EACH ROW EXECUTE FUNCTION hostelfit_student_owner();
CREATE TRIGGER workout_owner BEFORE INSERT OR UPDATE ON "WorkoutRecord" FOR EACH ROW EXECUTE FUNCTION hostelfit_student_owner();
CREATE TRIGGER weight_owner BEFORE INSERT OR UPDATE ON "WeightEntry" FOR EACH ROW EXECUTE FUNCTION hostelfit_student_owner();

CREATE FUNCTION hostelfit_time_context() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE instant timestamptz;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN
  RAISE EXCEPTION 'Unknown timezone' USING ERRCODE = '23514';
 END IF;
 IF TG_NARGS > 0 THEN
  instant := (to_jsonb(NEW) ->> TG_ARGV[0])::timestamptz;
  IF NEW."localDate" <> (instant AT TIME ZONE NEW.timezone)::date THEN
   RAISE EXCEPTION 'Local date does not match event timezone' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER profile_timezone BEFORE INSERT OR UPDATE ON "UserProfile" FOR EACH ROW EXECUTE FUNCTION hostelfit_time_context();
CREATE TRIGGER mess_timezone BEFORE INSERT OR UPDATE ON "Mess" FOR EACH ROW EXECUTE FUNCTION hostelfit_time_context();
CREATE TRIGGER meal_time BEFORE INSERT OR UPDATE ON "MealRecord" FOR EACH ROW EXECUTE FUNCTION hostelfit_time_context('occurredAt');
CREATE TRIGGER workout_time BEFORE INSERT OR UPDATE ON "WorkoutRecord" FOR EACH ROW EXECUTE FUNCTION hostelfit_time_context('occurredAt');
CREATE TRIGGER weight_time BEFORE INSERT OR UPDATE ON "WeightEntry" FOR EACH ROW EXECUTE FUNCTION hostelfit_time_context('measuredAt');
CREATE TRIGGER target_time BEFORE INSERT OR UPDATE ON "CalorieTargetEstimate" FOR EACH ROW EXECUTE FUNCTION hostelfit_time_context('calculatedAt');

CREATE FUNCTION hostelfit_menu_lifecycle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP = 'DELETE' THEN
  IF OLD.status <> 'DRAFT' THEN RAISE EXCEPTION 'Published menus must be archived' USING ERRCODE = '23514'; END IF;
  RETURN OLD;
 END IF;
 IF TG_OP = 'INSERT' AND NEW.status <> 'DRAFT' THEN
  RAISE EXCEPTION 'Menus must begin as drafts' USING ERRCODE = '23514';
 END IF;
 IF TG_OP = 'UPDATE' AND OLD.status <> 'DRAFT' THEN
  IF NOT (OLD.status = 'PUBLISHED' AND NEW.status = 'ARCHIVED' AND
   (to_jsonb(NEW) - 'status' - 'archivedAt' - 'updatedAt') = (to_jsonb(OLD) - 'status' - 'archivedAt' - 'updatedAt')) THEN
   RAISE EXCEPTION 'Published menu content is immutable' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF TG_OP = 'UPDATE' AND OLD.status = 'DRAFT' THEN
  IF NEW.status = 'ARCHIVED' THEN RAISE EXCEPTION 'Publish before archiving' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM "MenuDay" WHERE "menuId" = NEW.id AND (date < NEW."startsOn" OR date > NEW."endsOn")) THEN
   RAISE EXCEPTION 'Menu days outside effective dates' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'PUBLISHED' AND (
   NOT EXISTS (SELECT 1 FROM "MenuDay" WHERE "menuId" = NEW.id) OR
   EXISTS (SELECT 1 FROM "MenuDay" d WHERE d."menuId" = NEW.id AND NOT EXISTS (SELECT 1 FROM "MenuItem" i WHERE i."menuDayId" = d.id))) THEN
   RAISE EXCEPTION 'Published menus require nonempty scheduled days' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER menu_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON "MenuVersion" FOR EACH ROW EXECUTE FUNCTION hostelfit_menu_lifecycle();

-- Child changes lock the menu row, serializing them with publication.
CREATE FUNCTION hostelfit_menu_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_id uuid; menu_row "MenuVersion"; entry jsonb;
BEGIN
 entry := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 IF TG_TABLE_NAME = 'MenuDay' THEN
  parent_id := (entry ->> 'menuId')::uuid;
  IF TG_OP = 'UPDATE' AND NEW."menuId" <> OLD."menuId" THEN RAISE EXCEPTION 'Menu parent is immutable' USING ERRCODE = '23514'; END IF;
 ELSE
  SELECT "menuId" INTO parent_id FROM "MenuDay" WHERE id = (entry ->> 'menuDayId')::uuid;
  IF TG_OP = 'UPDATE' AND NEW."menuDayId" <> OLD."menuDayId" THEN RAISE EXCEPTION 'Menu day parent is immutable' USING ERRCODE = '23514'; END IF;
 END IF;
 SELECT * INTO menu_row FROM "MenuVersion" WHERE id = parent_id FOR UPDATE;
 IF FOUND THEN
  IF menu_row.status <> 'DRAFT' THEN RAISE EXCEPTION 'Published menu children are immutable' USING ERRCODE = '23514'; END IF;
  IF TG_TABLE_NAME = 'MenuDay' AND TG_OP <> 'DELETE' AND ((entry ->> 'date')::date < menu_row."startsOn" OR (entry ->> 'date')::date > menu_row."endsOn") THEN
   RAISE EXCEPTION 'Scheduled date outside menu range' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER menu_day_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON "MenuDay" FOR EACH ROW EXECUTE FUNCTION hostelfit_menu_child();
CREATE TRIGGER menu_item_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON "MenuItem" FOR EACH ROW EXECUTE FUNCTION hostelfit_menu_child();

CREATE FUNCTION hostelfit_audit_actor() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor_role "UserRole";
BEGIN
 SELECT role INTO actor_role FROM "User" WHERE id = NEW."actorId" FOR SHARE;
 IF actor_role IS NOT NULL AND actor_role <> 'ADMIN' THEN RAISE EXCEPTION 'Audit actor must be an administrator' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER audit_actor BEFORE INSERT ON "AdminAuditEvent" FOR EACH ROW EXECUTE FUNCTION hostelfit_audit_actor();

COMMIT;
