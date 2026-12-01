CREATE TYPE "PreferenceRating" AS ENUM ('LIKE','NEUTRAL','DISLIKE');
CREATE TABLE "PreferenceConsent" (
  "userId" UUID PRIMARY KEY REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  personal BOOLEAN NOT NULL DEFAULT false, research BOOLEAN NOT NULL DEFAULT false,
  "personalChangedAt" TIMESTAMPTZ(3), "researchChangedAt" TIMESTAMPTZ(3),
  version INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE "FoodPreference" (
  "userId" UUID NOT NULL REFERENCES "PreferenceConsent"("userId") ON DELETE CASCADE ON UPDATE CASCADE,
  "menuItemId" UUID NOT NULL REFERENCES "MenuItem"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  rating "PreferenceRating" NOT NULL, personal BOOLEAN NOT NULL, research BOOLEAN NOT NULL,
  "consentRevision" INTEGER NOT NULL, "schemaVersion" INTEGER NOT NULL DEFAULT 1,
  "recordedAt" TIMESTAMPTZ(3) NOT NULL, PRIMARY KEY ("userId","menuItemId"),
  CHECK (personal OR research)
);
CREATE INDEX "FoodPreference_userId_recordedAt_idx" ON "FoodPreference" ("userId","recordedAt");

