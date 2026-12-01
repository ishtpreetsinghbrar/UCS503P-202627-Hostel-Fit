CREATE UNIQUE INDEX "CalorieTargetEstimate_id_userId_key" ON "CalorieTargetEstimate" ("id","userId");
CREATE TABLE "TargetActivation" (
 "sequence" BIGSERIAL PRIMARY KEY, "userId" UUID NOT NULL, "targetId" UUID,
 "activatedAt" TIMESTAMPTZ(3) NOT NULL, "localDate" DATE NOT NULL, "timezone" VARCHAR(100) NOT NULL,
 FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("targetId","userId") REFERENCES "CalorieTargetEstimate"("id","userId") ON DELETE NO ACTION ON UPDATE CASCADE,
 CHECK ("localDate" = ("activatedAt" AT TIME ZONE "timezone")::date)
);
CREATE INDEX "TargetActivation_userId_localDate_sequence_idx" ON "TargetActivation" ("userId","localDate","sequence");
CREATE TRIGGER activation_immutable BEFORE UPDATE ON "TargetActivation" FOR EACH ROW EXECUTE FUNCTION hostelfit_immutable();
