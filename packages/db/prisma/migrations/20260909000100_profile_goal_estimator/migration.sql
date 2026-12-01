BEGIN;
CREATE TYPE "EstimatorSex" AS ENUM ('MALE_COEFFICIENT', 'FEMALE_COEFFICIENT');
CREATE TYPE "ActivityLevel" AS ENUM ('SEDENTARY_LIGHT', 'MODERATE', 'VIGOROUS');
ALTER TABLE "UserProfile"
 ADD COLUMN "weightKg" DECIMAL(7,3),
 ADD COLUMN "estimatorSex" "EstimatorSex",
 ADD COLUMN "activityLevel" "ActivityLevel",
 ADD CONSTRAINT "UserProfile_weight_check" CHECK ("weightKg" > 0 AND "weightKg" < 'Infinity'::numeric);
ALTER TABLE "CalorieTargetEstimate"
 ADD COLUMN "estimatorSex" "EstimatorSex",
 ADD COLUMN "activityLevel" "ActivityLevel",
 ADD COLUMN "maintenanceKcal" DECIMAL(10,2),
 ADD COLUMN "goalAdjustmentKcal" DECIMAL(10,2),
 ADD COLUMN "inputFingerprint" CHAR(64),
 ADD CONSTRAINT "CalorieTargetEstimate_calculation_check" CHECK (
  ("maintenanceKcal" IS NULL OR ("maintenanceKcal" > 0 AND "maintenanceKcal" < 'Infinity'::numeric)) AND
  ("goalAdjustmentKcal" IS NULL OR ("goalAdjustmentKcal" > '-Infinity'::numeric AND "goalAdjustmentKcal" < 'Infinity'::numeric)) AND
  ("inputFingerprint" IS NULL OR ("inputFingerprint" ~ '^[a-f0-9]{64}$' AND
    "ageYears" IS NOT NULL AND "heightCm" IS NOT NULL AND "weightKg" IS NOT NULL AND
    "estimatorSex" IS NOT NULL AND "activityLevel" IS NOT NULL AND
    "maintenanceKcal" IS NOT NULL AND "goalAdjustmentKcal" IS NOT NULL AND
    "targetKcal" = "maintenanceKcal" + "goalAdjustmentKcal")));
CREATE UNIQUE INDEX "CalorieTargetEstimate_userId_inputFingerprint_key" ON "CalorieTargetEstimate"("userId", "inputFingerprint");
ALTER TABLE "CalorieTargetEstimate" ADD CONSTRAINT "CalorieTargetEstimate_v1_check" CHECK (
 "assumptionsVersion" <> 'hostelfit-adult-v1' OR (
 "inputFingerprint" IS NOT NULL AND "ageYears" BETWEEN 19 AND 78 AND
 "targetKcal" >= 1000 AND "targetKcal" = trunc("targetKcal") AND
 "maintenanceKcal" = trunc("maintenanceKcal") AND "goalAdjustmentKcal" BETWEEN -250 AND 150));
COMMIT;
