# Phase 4 final validation report

Date: 2026-09-09. Local Windows validation with Node 24.18.0, pnpm 11.19.0,
Prisma 7.10.0 and Docker PostgreSQL 17.11. Remote GitHub Actions execution is not
claimed. The previous report is preserved in [VALIDATION-PHASE-3.md](VALIDATION-PHASE-3.md).

Phase 4 is complete: private student profiles, temporal goals, deterministic
estimated calorie targets and immutable target history. Phase 5 has not started.

## 1–4. Profile, privacy, units and goals

Implemented profile fields: displayName, birthYear, heightCm, weightKg,
estimatorSex, activityLevel and timezone. All except timezone can be unset/cleared.
The display name is optional; birth year avoids collecting an exact birthday;
sex coefficient is explicitly an estimator input, not gender identity. Height,
weight and activity are needed by this model. No diagnoses, medications, medical
history, ethnicity or unrelated sensitive information was added. Existing mess
selection remains stored but is not managed by these endpoints.

Canonical units are cm (two decimal places), kg (three decimal places), and kcal
(whole numbers for new estimates). No implicit conversion or input rounding.
Current calculation weight is not automatically a D5 weight-history measurement.

FitnessGoal preserves WEIGHT_LOSS, MUSCLE_GAIN and GENERAL_FITNESS in non-overlapping
historical intervals. Selecting another kind closes the current interval and adds
its successor. Re-selecting the current kind reuses its record. The service does
not implement future scheduling. Same-user changes serialize and use monotonic
millisecond timestamps when wall-clock values collide.

## 5–10. Formula, sources, version, factors, adjustments and rounding

Mifflin–St Jeor simplified resting-energy equation:

`REE = 10 × kg + 6.25 × cm − 5 × ageYears + coefficient`

MALE_COEFFICIENT is +5; FEMALE_COEFFICIENT is −161.
[Original publication](https://pubmed.ncbi.nlm.nih.gov/2305711/) (1990), DOI
10.1093/ajcn/51.2.241. The study's age range was 19–78. The profile adapter uses
current UTC year minus birth year minus one, requiring a calendar-year difference
of 20–78 so both possible completed ages stay in that study range. This is narrower
than HostelFit's 18+ product assumption, and actual age may be one year higher.

Version: Mifflin-St Jeor **1.0.0**, assumptions **hostelfit-adult-v1**.

| Activity enum   | Factor |
| --------------- | ------ |
| SEDENTARY_LIGHT | 1.55   |
| MODERATE        | 1.75   |
| VIGOROUS        | 2.20   |

The factors are product representatives of the
[FAO/WHO/UNU lifestyle PAL ranges](https://www.fao.org/4/y5686e/y5686e07.htm),
not individually validated Mifflin multipliers. Applying BMR-based population PAL
categories to individual estimated REE is explicitly an approximation.

GENERAL_FITNESS equals estimated maintenance. WEIGHT_LOSS subtracts 10% capped at
250 kcal. MUSCLE_GAIN adds 5% capped at 150 kcal. These are conservative product
assumptions, not clinical prescriptions or guaranteed outcomes. BigInt fixed-point
arithmetic computes the equation and factors exactly, maintenance rounds to whole
kcal half upward, adjustment rounds the same way, and final target is their sum.
The manual synthetic reference gives REE 1805 and maintenance 2797.75 → 2798 kcal.

## 11–12. Missing inputs, recalculation and history

PROFILE_INCOMPLETE lists only missing allowlisted field names. GOAL_NOT_SET covers
a complete profile without a goal. No average measurements, default activity or
guessed calorie values are fabricated. Partial setup can be saved without an
estimate. Complete-input mutations calculate and persist in the same transaction;
unsupported calculations or failed insertions roll back the mutation.

Every new snapshot stores owner, goal, age, cm/kg inputs, coefficient, activity,
maintenance, adjustment, target, estimator/assumptions versions, UTC timestamp,
local day and timezone. A private SHA-256 canonical-input fingerprint and unique
(userId,inputFingerprint) deduplicate exact states. Returning to a prior state
reuses its original snapshot and calculatedAt. Display name does not affect targets.
Historical rows are not updated. Legacy missing metadata remains NULL.

GET reads never append targets. A missing current-version snapshot returns
TARGET_RECALCULATION_REQUIRED; protected POST recalculates/reuses it. Relevant
profile/goal changes calculate automatically when complete. UTC New Year and
future algorithm changes can require explicit refresh. Timezone changes preserve
all old local dates. Histories use bounded owner-scoped keyset cursors; timestamp
and ID ordering handles legacy target timestamp ties.

## 13–15. Endpoints, contracts and services

All under /api/v1, authenticated STUDENT only:

- GET /profile
- PATCH /profile
- GET /goals
- GET /goals/current
- POST /goals
- GET /calorie-target
- POST /calorie-target/recalculate
- GET /calorie-target/history

Strict contracts: profileUpdateRequestSchema, profileResponseSchema,
fitnessGoalCreateRequestSchema, fitnessGoalResponseSchema,
currentGoalResponseSchema, fitnessGoalHistoryResponseSchema,
calorieTargetResponseSchema, calorieTargetHistoryResponseSchema and historyQuerySchema.
Common safe errors now optionally include allowlisted missingFields.

ProfileGoalService handles authorization, transactions, Prisma persistence and
history. CalorieTargetEstimator, MifflinStJeorEstimator, calculation types,
activity factors, goal adjustments and pure validation live in packages/domain.
Routes orchestrate guards/contracts/services, without embedding the formula.

## 16. Migration and PostgreSQL evidence

Applied **20260909000100_profile_goal_estimator** using the existing guarded workflow.
It adds profile weight/sex/activity and complete target snapshots, two enums,
maintenance/adjustment fields and fingerprint uniqueness. CHECKs protect finite
positive values, complete fingerprinted snapshots, target/maintenance/adjustment
consistency and v1 whole-kcal/rejection/adjustment bounds. Existing history
immutability, ownership, FK, timezone and interval constraints remain.

Docker container hostelfit-postgres-1 is healthy. All four migrations are current.
Prisma migrate diff reports **No difference detected**. Seed succeeds with the same
disabled synthetic users and no fabricated personal target. The real PostgreSQL
harness reconstructed a fresh marked database from every migration, seeded twice,
passed all tests and removed only its own database. No db push or destructive
reset was used. Existing local database safety guards were preserved.

## 17–18. Ownership, CSRF and logging

Every endpoint derives ownership from its live session, never a body/query userId.
ADMIN is denied, including application-service calls. Each workflow revalidates
session expiry/revocation and current STUDENT/ACTIVE state under the same User lock
used by authentication security changes. Queries and cursor lookups scope userId.

PATCH/POST require exact allowed Origin, JSON, X-HostelFit-Request: 1 and the existing
session-bound X-CSRF-Token. CORS now includes PATCH. Strict fields reject role,
accountStatus, passwordHash, owner IDs, timestamps, permissions, multipliers and
calorie totals. DTOs omit database models, credentials and fingerprints. Request
logs omit bodies, private measurements and raw exceptions. All errors are sanitized.

## 19–20. Tests

**308 passing tests total**, including all 155 prior-phase tests:

| Suite                                      | Passing |
| ------------------------------------------ | ------: |
| Existing unit/policy tests                 |      47 |
| New domain calculation/validation tests    |      54 |
| Existing Phase 2 persistence tests         |      53 |
| Existing Phase 3 API/security tests        |      48 |
| Existing real Chromium authentication test |       1 |
| New profile/goal/target PostgreSQL tests   |      99 |
| Existing student/admin Playwright tests    |       6 |
| Total                                      |     308 |

New coverage includes formula references, deterministic rounding, all factors and
goals, missing/invalid inputs, canonical units, birth-year bounds, IANA zones,
unknown/privileged fields, ADMIN denial, two-owner isolation, CSRF/preflight,
same-user concurrency, no duplicate estimates, historical versions, legacy cursor
ties, stale session rejection, private logs, SQL constraints and atomic rollback
both for unsupported calculation and unexpected insertion failure.

## 21. Health-safety review

The [NIDDK planner](https://www.niddk.nih.gov/bwp.) rejects goals below 1000 kcal/day;
HostelFit adopts that rejection boundary without clamping. This does **not** prove
that 1000 or any higher value is adequate for an individual. Nonpositive REE and
unsupported inputs are rejected. Measurements have finite/precision/storage bounds,
not invented medical classifications. Results explicitly say estimated and include
limitations. No pregnancy, breastfeeding or clinical-use screening data is collected;
the model is not designed for those uses. No guaranteed weight or muscle change,
medical advice, extreme fixed deficit or exercise double-counting is introduced.

## 22. Required validation gates

| Command / verification                          | Result                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| pnpm install                                    | PASS; links domain workspace; no new third-party runtime dependency |
| pnpm format:check                               | PASS                                                                |
| pnpm lint                                       | PASS                                                                |
| pnpm typecheck                                  | PASS                                                                |
| pnpm test                                       | PASS: 101 unit + 201 PostgreSQL/security tests                      |
| pnpm build                                      | PASS: apps/api, apps/web, apps/admin and shared packages            |
| pnpm test:e2e                                   | PASS: 6 browser tests                                               |
| pnpm db:validate                                | PASS                                                                |
| pnpm db:status                                  | PASS: all four migrations current                                   |
| pnpm db:smoke                                   | PASS: PostgreSQL reachable                                          |
| pnpm audit --json                               | PASS: zero info/low/moderate/high/critical advisories               |
| pnpm why expo                                   | No dependency chain                                                 |
| pnpm why react-native                           | No dependency chain                                                 |
| Prisma migrate diff                             | PASS: no difference detected                                        |
| Development migration and seed                  | PASS                                                                |
| Fresh PostgreSQL reconstruction + repeated seed | PASS                                                                |
| Built API smoke                                 | PASS on loopback 3101: health 200; invalid session/profile 401      |

An initial unit run timed out during the existing five-second API/password-verifier
startup test; subsequent full runs passed without weakening production Argon2
settings or altering that test timeout. One lint escape was corrected. A built API
attempt on 3001 encountered an already occupied port; the unrelated process was
preserved, validation used 3101, and only the temporary smoke process was stopped.
No configured project port was changed.

## 23–28. Limitations, deferred work and stop condition

- Estimates use self-reported measurements, coarse birth-year age and approximate
  lifestyle factors. They are not validated clinical recommendations or calibrated
  to this student population. Technical numeric bounds do not establish biological
  plausibility or dietary adequacy. Future UI must present the documented limitations.
- The coefficient choices reflect the source equation; there is no fabricated
  alternative or identity inference. Unset coefficient means incomplete estimation.
- New Year and estimator upgrades may need protected recalculation. No background
  refresh or target-retention job is implemented. Exact-state reuse retains old dates.
- Same-user operations serialize through PostgreSQL; this is not a distributed
  queue. No PostgreSQL row-level security is claimed. Existing production deployment
  needs (TLS, least-privilege DB roles, backups, monitoring, retention and shared
  throttling before multiple replicas) remain from Phase 3.
- Phase 5 work is deferred: no hostel/mess/menu services, meal logging, workouts,
  daily balance or progress implementation was added. No polished profile page,
  goal wizard, target dashboard or administrator feature was built.
- ADMIN still does not imply private student profile, goal or target access.
- Authentication remains the existing Phase 3 implementation; it was preserved,
  not replaced or weakened.
- No Expo, React Native, native SDK, mobile application or related project
  infrastructure was introduced. React/React DOM remain for both Next.js websites.
- **Phase 5 has not started.** No commits, reverts, global pnpm-store pruning or
  unrelated-process termination occurred. Git still reports the pre-existing
  untracked foundation; this report does not imply a committed release.

See [profile architecture](../architecture/profile-and-goals.md),
[formula and references](../architecture/calorie-target-estimator.md),
[API contracts](../api/API.md), [data model](../architecture/data-model.md) and
[traceability](../architecture/TRACEABILITY.md).
