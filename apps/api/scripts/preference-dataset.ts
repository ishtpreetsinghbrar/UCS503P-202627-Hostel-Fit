import { createHash, createHmac } from 'node:crypto';
import { mkdir, mkdtemp, writeFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { researchObservation } from '@hostelfit/contracts';
import type { Prisma } from '@hostelfit/db';
type Row = {
  owner: string;
  menuDayId: string;
  timezone: string;
  menuItemId: string;
  foodId: string;
  revisionId: string;
  date: string;
  period: string;
  position: number;
  rating: string;
  recordedAt: Date;
  nutritionMissing: boolean;
};
export async function dataset(
  tx: Prisma.TransactionClient,
  secret: Buffer,
  source: 'SYNTHETIC_TEST' | 'PARTICIPANT_DERIVED',
  exportedAt: Date,
) {
  if (secret.length < 32)
    throw Error('A private research key of at least 32 bytes is required');
  const rows = await tx.$queryRaw<Row[]>`
    SELECT p."userId" AS owner,i.id AS "menuItemId", n."foodItemId" AS "foodId",n.id AS "revisionId", d.id AS "menuDayId",m.timezone,to_char(d.date,'YYYY-MM-DD') AS date,
      i."mealPeriod"::text AS period,i.position,p.rating::text AS rating,p."recordedAt", n."caloriesKcal" IS NULL AS "nutritionMissing"
    FROM "FoodPreference" p JOIN "PreferenceConsent" c ON c."userId"=p."userId"
    JOIN "User" u ON u.id=c."userId" JOIN "MenuItem" i ON i.id=p."menuItemId" JOIN "MenuDay" d ON d.id=i."menuDayId"
    JOIN "MenuVersion" v ON v.id=d."menuId" JOIN "Mess" m ON m.id=v."messId" JOIN "FoodNutritionRevision" n ON n.id=i."nutritionRevisionId"
    WHERE c.research AND p.research AND c.version=1 AND p."schemaVersion"=1 AND u.role='STUDENT' AND u.status='ACTIVE'
    ORDER BY p."recordedAt",i.id,p."userId" FOR SHARE OF u,c,p`;
  const jsonl = rows
    .map(
      ({ owner, recordedAt, ...row }) =>
        JSON.stringify(
          researchObservation.parse({
            ...row,
            recordedAt: recordedAt.toISOString(),
            participant: createHmac('sha256', secret)
              .update('hostelfit/preferences/v1/' + owner)
              .digest('hex'),
          }),
        ) + '\n',
    )
    .join('');
  return {
    jsonl,
    manifest: {
      schemaVersion: 1,
      consentVersion: 1,
      featureVersion: 'preference-v1',
      exportedAt: exportedAt.toISOString(),
      eligibleRecords: rows.length,
      source,
      provenance: 'Explicit student rating of published menu item',
      sha256: createHash('sha256').update(jsonl).digest('hex'),
    },
  };
}
export async function writeDataset(
  root: string,
  result: Awaited<ReturnType<typeof dataset>>,
) {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const staging = await mkdtemp(join(root, '.pending-'));
  const final = join(root, 'dataset-' + staging.slice(-6));
  try {
    await writeFile(join(staging, 'observations.jsonl'), result.jsonl, {
      mode: 0o600,
      flag: 'wx',
    });
    await writeFile(
      join(staging, 'manifest.json'),
      JSON.stringify(result.manifest, null, 2) + '\n',
      { mode: 0o600, flag: 'wx' },
    );
    await rename(staging, final);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}
