# Requirement traceability

Phase 2 persistence, Phase 3 authentication and Phase 4 DFD 1.0 services are implemented.
Phase 5 implements DFD 2.0 and Phase 6 implements DFD 3.0 meal logging/intake. Phase 7 implements DFD 4.0 workout logging/expenditure. Product UI and DFD 5.0–6.0 remain deferred.

| Requirement / process                  | Store                 | Implemented persistence or foundation                                                                              | Verification                                                                   | Deferred                                                    |
| -------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Safe liveness and server configuration | None                  | Existing Fastify platform/security                                                                                 | API/config unit tests                                                          | No database dependency added to health                      |
| Student/admin responsive shells        | None                  | Existing Next.js shells and shared packages                                                                        | Browser smoke/responsive tests                                                 | Product UI flows                                            |
| Identity/session foundation            | Supporting            | User, AuthSession                                                                                                  | Email/role/hash/rotation/ownership constraints                                 | Recovery, verification and authenticated product UI         |
| 1.0 Profile & Fitness Goals            | D1                    | Private profile/goal/target APIs, UserProfile, FitnessGoal, CalorieTargetEstimate, pure Mifflin estimator          | Reference tests, PostgreSQL ownership/history, concurrent workflows, CSRF      | Student frontend; population-specific estimator evaluation  |
| 2.0 Hostel / Mess Menu                 | D2                    | Hostel/mess discovery, private selection, menu/nutrition ADMIN APIs, audited publication                           | Lifecycle, immutable revisions, retry/concurrency and privacy tests            | Polished selection/menu/editor UI                           |
| 3.0 Meal Logging & Intake              | D3                    | MealService, trusted snapshots, intake, MealRecord, MealRecordItem                                                 | Owner-scoped reads, composite FKs, NULL snapshots, history and deletion checks | Polished meal UI, quantity scaling                          |
| 4.0 Workout Logging & Expenditure      | D4                    | WorkoutService, MET estimator, ActivityDefinition, WorkoutRecord                                                   | Duration/expenditure checks, estimator metadata, owner queries                 | Workout UI and catalogue management                         |
| 5.0 Daily Calorie Balance              | Derived D1/D3/D4      | Authoritative dated records and nullable nutrition; no DailySummary table                                          | Stable local-date context and NULL semantics                                   | Completeness states, balance algorithm and summary endpoint |
| 6.0 Weight & Progress Insights         | D5 plus derived reads | WeightEntry                                                                                                        | Positive canonical kg, precision, owner/time uniqueness, erasure               | Weight API/UI and progress analytics                        |
| Retry-safe persistence                 | Supporting D1-D5      | Actor-scoped meal/workout-create and publish/archive receipts with fingerprints; atomic audits for admin mutations | Duplicate retries, changed context, actor separation, expiry                   | Other write idempotency and retention jobs                  |
| Safe menu administration evidence      | D2                    | Atomic typed AdminAuditEvent writes and ADMIN read API                                                             | Audit/privacy/rollback/pagination tests                                        | Production audit retention operations                       |
| Database operational safety            | All                   | Guarded migration/seed, temporary PostgreSQL reconstruction harness                                                | Unsafe URL unit tests; fresh migrations + repeated seed + database tests       | Production migration/backup/retention operations            |

Database assertions live in `packages/db/test/persistence.db.test.ts`; operational
guard tests live in `packages/db/test/local-guard.test.ts`. They exercise PostgreSQL
constraints and Prisma persistence, not unimplemented authorization endpoints.
See [data model](data-model.md) for the ER diagram, indexes and lifecycle decisions.

## Phase 3 authentication mapping

| Requirement                       | Contract                                       | API / trusted entry point                                                | Persistence                       | Security verification                                                               |
| --------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------- | ----------------------------------------------------------------------------------- |
| Student registration              | registerRequestSchema, sessionResponseSchema   | POST /api/v1/auth/register                                               | User                              | Strict privileged-field rejection, STUDENT assignment, normalized-email race        |
| Login                             | loginRequestSchema, sessionResponseSchema      | POST /api/v1/auth/login                                                  | User, AuthSession                 | Argon2id, generic failures, fresh credentials, cookie flags, fixation, throttling   |
| Current identity                  | sessionResponseSchema                          | GET /api/v1/auth/session                                                 | Live User/AuthSession             | Expiry, revocation, disabled status, safe DTO, no-store                             |
| CSRF                              | csrfResponseSchema, strict POST bodies         | GET /api/v1/auth/csrf and authenticated mutations                        | Session UUID and live state       | HMAC binding, wrong/missing token and Origin, real Chromium/CORS tests              |
| Logout                            | emptyAuthRequestSchema, authSuccessSchema      | POST /api/v1/auth/logout                                                 | AuthSession                       | Server revocation, replay failure, absent-cookie clearing                           |
| Logout-all                        | emptyAuthRequestSchema, authSuccessSchema      | POST /api/v1/auth/logout-all                                             | Actor-owned AuthSession rows      | All sessions invalidated, other actor unaffected, stale context rejected            |
| Password change                   | changePasswordRequestSchema, authSuccessSchema | POST /api/v1/auth/change-password                                        | User + revocation trigger         | Current password, atomic revoke-all, concurrent changes, login/password race        |
| Administrator provisioning        | emailSchema, passwordSchema                    | Interactive auth:provision-admin CLI only                                | New User                          | Creation-only, Argon2id, duplicate refusal, absent public admin registration        |
| Authorization                     | Minimal trusted AuthContext                    | requireAuthenticatedUser, requireRole, requireAdmin, requireStudentOwner | Live session/user role and status | Test-only guard routes, disabled/admin/role-change and independent ownership checks |
| Configuration and resource safety | Validated server-only env                      | API startup, AuthThrottle, bounded Argon2 work                           | No extra tables                   | Unsafe cookie/secret/lifetime rejection, rolling windows, log redaction             |

Auth API/database regressions are in apps/api/test/auth.db.test.ts. Real browser
security is in auth-browser.db.test.ts. Policy tests are in
apps/api/src/modules/auth/security.test.ts alongside preserved API/config tests.
No production test endpoint is added. Phase 4 separately implements profiles and goals;
Phase 5 separately implements menus; workouts remain deferred.

## Phase 4 D1 / process 1.0

| Requirement                 | Contract / implementation                                                                                                        | Verification                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Private profile             | profileResponseSchema, profileUpdateRequestSchema; ProfileGoalService; GET/PATCH /profile                                        | Strict fields, units, timezone/age checks, ownership, ADMIN denial                   |
| Temporal goals              | fitnessGoalCreateRequestSchema, fitnessGoalResponseSchema, fitnessGoalHistoryResponseSchema; GET/POST /goals, GET /goals/current | All kinds, same-kind reuse, preserved intervals, concurrent changes                  |
| Estimated target/history    | calorieTargetResponseSchema, calorieTargetHistoryResponseSchema; GET /calorie-target and /history; POST /recalculate             | Pure reference cases, missing data, version preservation, deduplication, cursor ties |
| Atomic security/persistence | User lock and live session; immutable snapshot and server fingerprint                                                            | Revocation, failure rollback, safe errors/logs, CSRF/preflight                       |

Tests: packages/domain/src/calorie-target.test.ts and apps/api/test/profile.db.test.ts.
See [profile architecture](profile-and-goals.md) and [estimator](calorie-target-estimator.md).
This Phase 4 mapping does not claim meal, workout, balance, progress or polished frontend features.

## Phase 5 D2 / process 2.0

| Use case / requirement         | Implementation                                                                   | Evidence                                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Select Hostel/Mess             | STUDENT discovery and private GET/PUT mess-selection; active catalogue lifecycle | Ownership, inactive parents, injection and selection races                                      |
| View Pre-loaded Mess Menu      | Published date-only mess/day/period/item DTO with immutable linked nutrition     | Draft/archive hiding, four periods, ordering, NULL versus zero, timezone and cross-mess tests   |
| Manage Mess Menu               | ADMIN catalogue, nutrition revisions, draft days/items, publish/archive          | Live ADMIN guard, strict requests, If-Match stale-edit and publication races                    |
| Sensitive publication retries  | Actor/operation/key IdempotencyRecord, canonical context fingerprint             | Replay, changed context, actor isolation, expiry, atomic receipt/audit rollback                 |
| Administrative evidence        | Typed AdminAuditEvent in every mutation transaction; bounded ADMIN reads         | Audit fields/pagination, student denial, failure rollback, no credential/private-profile fields |
| Historical nutrition integrity | Revision A remains linked after Revision B; archive preserves contents           | Published menu and test-only meal snapshot remain unchanged; unsafe deletion rejected           |

Contracts: packages/contracts/src/menu.ts. Service: apps/api/src/modules/menu/service.ts.
Pure rules: packages/domain/src/menu.ts. Tests: menu.test.ts and menu.db.test.ts.
See [menu architecture](menu-management.md) and [actual API routes](../api/API.md).
Phase 6 implementation is mapped below.

## Phase 6 D3 / process 3.0

Use cases: Log Meal; Estimate Calorie Intake.

| Level-2 process                          | Implementation                                                 | Verification                                               |
| ---------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| 3.1 Select Logged Meals                  | mealCreateRequestSchema, strict period/date/IDs, selected mess | Mass assignment, cross-mess/date/period rejection          |
| 3.2 Retrieve Menu & Nutrition Details    | MealService published-day lookup and immutable revisions       | Draft/archive, deactivation, selection and archive races   |
| 3.3 Calculate Calories per Selected Meal | calculateMealIntake, exact bigint decimal arithmetic           | Known zero, unknown, partiality and exact decimal sums     |
| 3.4 Aggregate Daily Calorie Intake       | MealService.daily, owner-scoped snapshot NUMERIC sum/count     | Completeness, deletion, timezone, other-owner exclusion    |
| 3.5 Save Meal Record & Intake            | Atomic parent/items/idempotency receipt                        | Retry races, rollback and Revision A 125 → B 250 integrity |

Services/routes: apps/api/src/modules/meals. Contracts: packages/contracts/src/meals.ts.
Tests: packages/domain/src/meals.test.ts and apps/api/test/meals.db.test.ts.
History/deletion enforce STUDENT ownership; ADMIN is not a private-data superuser.
No expenditure, workouts, calorie balance, progress or polished frontend is claimed.

## Phase 7 D4 / process 4.0

| Use case / responsibility    | Implementation                                                     | Evidence                                                                          |
| ---------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Log Workout / Activity       | Strict request, active activity and profile lookup, WorkoutService | Student/owner guards, CSRF, bounded input and activity rules                      |
| Estimate Calorie Expenditure | ActivityExpenditureEstimator / StandardMetExpenditureEstimator     | Official 2024 reference mapping, deterministic units/half-up tests                |
| Preserve trusted history     | Immutable weight/MET/name/code/provenance and estimator snapshots  | 90→80 kg and coefficient 3.8→8 historical tests                                   |
| Daily logged expenditure     | Owner-scoped stored NUMERIC sums/counts                            | No-log/zero/legacy partiality, deletion and timezone tests                        |
| Retry/correct safely         | workout.create receipt, user/activity locks, owner DELETE          | Duplicate/replay/rollback and concurrent profile/activity/revocation/delete tests |

Contracts: packages/contracts/src/workouts.ts. Pure rules: packages/domain/src/workouts.ts.
Routes/services: apps/api/src/modules/workouts. Tests: workouts.test.ts and workouts.db.test.ts.
No Daily Calorie Balance or progress analytics is claimed. Phase 8 must first resolve
exercise/resting-energy overlap with Phase 4; see [expenditure estimator](workout-expenditure-estimator.md).

## HostelFit Intelligence design

Phase 8.5A proposes preference ranking over D2 published menus and intent routing to existing student reads. The [research design and readiness gates](../ai/PHASE-8.5A-READINESS.md) describe future work. Neither model is trained or deployed.

## Phase 9 · D5 weight history and DFD 6.0 progress

Student weight CRUD uses WeightEntry and receipt-backed creation. Weekly and monthly reads combine D5 measurements, D1 goal intervals and target activations, D3 meal snapshots and D4 workout snapshots. Real PostgreSQL tests exercise authorization, version conflicts, rollback, historical consistency and period completeness. See [weight and progress](weight-and-progress.md).
