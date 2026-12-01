BEGIN;
-- Explicit branches avoid resolving a field absent from a different trigger table.
CREATE OR REPLACE FUNCTION hostelfit_identity_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME = 'User' THEN
  IF NEW.role <> OLD.role THEN RAISE EXCEPTION 'Identity roles cannot be reassigned' USING ERRCODE = '23514'; END IF;
 ELSE
  IF (to_jsonb(NEW) - 'endedAt' - 'updatedAt') <> (to_jsonb(OLD) - 'endedAt' - 'updatedAt') THEN
   RAISE EXCEPTION 'Goal identity and inputs are historical' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
ALTER TABLE "MenuVersion" DROP CONSTRAINT "MenuVersion_lifecycle_check";
ALTER TABLE "MenuVersion" ADD CONSTRAINT "MenuVersion_lifecycle_check" CHECK (
 (status = 'DRAFT' AND "publishedAt" IS NULL AND "archivedAt" IS NULL) OR
 (status = 'PUBLISHED' AND "publishedAt" IS NOT NULL AND "archivedAt" IS NULL) OR
 (status = 'ARCHIVED' AND "publishedAt" IS NOT NULL AND "archivedAt" IS NOT NULL AND "archivedAt" >= "publishedAt"));
-- PostgreSQL NUMERIC admits NaN: positivity alone does not reject it.
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_finite_check" CHECK ("heightCm" < 'Infinity'::numeric);
ALTER TABLE "CalorieTargetEstimate" ADD CONSTRAINT "CalorieTargetEstimate_finite_check" CHECK ("targetKcal" < 'Infinity'::numeric AND ("heightCm" IS NULL OR "heightCm" < 'Infinity'::numeric) AND ("weightKg" IS NULL OR "weightKg" < 'Infinity'::numeric));
ALTER TABLE "FoodNutritionRevision" ADD CONSTRAINT "FoodNutritionRevision_finite_check" CHECK (("caloriesKcal" IS NULL OR "caloriesKcal" < 'Infinity'::numeric) AND "portionQuantity" < 'Infinity'::numeric);
ALTER TABLE "MealRecordItem" ADD CONSTRAINT "MealRecordItem_finite_check" CHECK (quantity < 'Infinity'::numeric AND "portionQuantitySnapshot" < 'Infinity'::numeric AND ("caloriesPerPortionSnapshot" IS NULL OR "caloriesPerPortionSnapshot" < 'Infinity'::numeric) AND ("caloriesKcalSnapshot" IS NULL OR "caloriesKcalSnapshot" < 'Infinity'::numeric));
ALTER TABLE "WorkoutRecord" ADD CONSTRAINT "WorkoutRecord_finite_check" CHECK ("durationMinutes" < 'Infinity'::numeric AND ("expenditureKcalSnapshot" IS NULL OR "expenditureKcalSnapshot" < 'Infinity'::numeric) AND ("weightKgSnapshot" IS NULL OR "weightKgSnapshot" < 'Infinity'::numeric));
ALTER TABLE "WeightEntry" ADD CONSTRAINT "WeightEntry_finite_check" CHECK ("weightKg" < 'Infinity'::numeric);
COMMIT;
