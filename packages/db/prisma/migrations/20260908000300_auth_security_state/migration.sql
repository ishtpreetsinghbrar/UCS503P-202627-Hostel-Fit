BEGIN;
-- Trusted operations may change a role only when existing ownership/audit remains coherent.
CREATE OR REPLACE FUNCTION hostelfit_identity_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME = 'User' THEN
  IF NEW.role <> OLD.role THEN
   IF NEW.role = 'ADMIN' AND (
    EXISTS (SELECT 1 FROM "UserProfile" WHERE "userId" = OLD.id) OR
    EXISTS (SELECT 1 FROM "FitnessGoal" WHERE "userId" = OLD.id) OR
    EXISTS (SELECT 1 FROM "CalorieTargetEstimate" WHERE "userId" = OLD.id) OR
    EXISTS (SELECT 1 FROM "MealRecord" WHERE "userId" = OLD.id) OR
    EXISTS (SELECT 1 FROM "WorkoutRecord" WHERE "userId" = OLD.id) OR
    EXISTS (SELECT 1 FROM "WeightEntry" WHERE "userId" = OLD.id)) THEN
    RAISE EXCEPTION 'Role change conflicts with private ownership' USING ERRCODE = '23514';
   END IF;
   IF NEW.role = 'STUDENT' AND EXISTS (SELECT 1 FROM "AdminAuditEvent" WHERE "actorId" = OLD.id) THEN
    RAISE EXCEPTION 'Role change conflicts with audit history' USING ERRCODE = '23514';
   END IF;
  END IF;
 ELSE
  IF (to_jsonb(NEW) - 'endedAt' - 'updatedAt') <> (to_jsonb(OLD) - 'endedAt' - 'updatedAt') THEN
   RAISE EXCEPTION 'Goal identity and inputs are historical' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION hostelfit_revoke_on_security_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.role IS DISTINCT FROM OLD.role OR NEW.status IS DISTINCT FROM OLD.status OR NEW."passwordHash" IS DISTINCT FROM OLD."passwordHash" THEN
  UPDATE "AuthSession" SET "revokedAt" = greatest(clock_timestamp(), "createdAt"), "updatedAt" = clock_timestamp()
   WHERE "userId" = NEW.id AND "revokedAt" IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER user_security_revocation AFTER UPDATE ON "User" FOR EACH ROW EXECUTE FUNCTION hostelfit_revoke_on_security_change();
COMMIT;
