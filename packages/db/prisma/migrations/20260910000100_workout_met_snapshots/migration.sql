-- Additive metadata only. Legacy unknown activities remain inactive; history is not rewritten.
ALTER TABLE "ActivityDefinition"
 ADD COLUMN active BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN met NUMERIC(5,2),
 ADD COLUMN source VARCHAR(240),
 ADD COLUMN "sourceCode" VARCHAR(40);
ALTER TABLE "ActivityDefinition" ADD CONSTRAINT "ActivityDefinition_met_check" CHECK (
 (met IS NULL OR (met > 0 AND met <= 99.99)) AND
 (NOT active OR (met IS NOT NULL AND source IS NOT NULL AND length(btrim(source)) > 0 AND "sourceCode" IS NOT NULL AND length(btrim("sourceCode")) > 0)));
ALTER TABLE "WorkoutRecord"
 ADD COLUMN "metSnapshot" NUMERIC(5,2),
 ADD COLUMN "activityCodeSnapshot" VARCHAR(80),
 ADD COLUMN "sourceSnapshot" VARCHAR(240),
 ADD COLUMN "sourceCodeSnapshot" VARCHAR(40);
ALTER TABLE "WorkoutRecord" ADD CONSTRAINT "WorkoutRecord_met_snapshot_check" CHECK (
 "metSnapshot" IS NULL OR ("metSnapshot" > 0 AND "metSnapshot" <= 99.99));
ALTER TABLE "WorkoutRecord" ADD CONSTRAINT "WorkoutRecord_met_v1_complete_check" CHECK (
 "estimatorName" IS DISTINCT FROM 'Standard MET gross' OR (
 "estimatorVersion" = '1.0.0' AND "assumptionsVersion" = 'standard-met-gross-v1' AND
 "metSnapshot" IS NOT NULL AND "weightKgSnapshot" IS NOT NULL AND "expenditureKcalSnapshot" IS NOT NULL AND
 "activityCodeSnapshot" IS NOT NULL AND length(btrim("activityCodeSnapshot")) > 0 AND
 "sourceSnapshot" IS NOT NULL AND length(btrim("sourceSnapshot")) > 0 AND
 "sourceCodeSnapshot" IS NOT NULL AND length(btrim("sourceCodeSnapshot")) > 0 AND
 "durationMinutes" <= 1440 AND
 "expenditureKcalSnapshot" = round("metSnapshot" * "weightKgSnapshot" * "durationMinutes" / 60, 2)));
