# Phase 7 final validation report

Date: 2026-09-10. Phase 7 implements STUDENT workout logging and estimated expenditure.
The Phase 6 report is preserved in [VALIDATION-PHASE-6.md](VALIDATION-PHASE-6.md).
Validation is local Windows/PostgreSQL; no remote CI or production deployment is claimed.

## 1–5. Endpoints and correction

| Method | Endpoint                                           | Behavior                                                    |
| ------ | -------------------------------------------------- | ----------------------------------------------------------- |
| GET    | /api/v1/activities                                 | Authenticated STUDENT active reference catalogue            |
| POST   | /api/v1/workouts                                   | Idempotent workout creation, 201                            |
| GET    | /api/v1/workouts                                   | Bounded owner history with date/activity filters and cursor |
| GET    | /api/v1/workouts/:id                               | Private detail; foreign/missing IDs share 404               |
| DELETE | /api/v1/workouts/:id                               | Empty JSON {}; owner-only hard delete; uniform 204          |
| GET    | /api/v1/workouts/daily-expenditure?date=YYYY-MM-DD | Stored logged-workout expenditure only                      |

Correction is delete then re-log with a new key. There is no PATCH of historical
calculations. Deletion never changes the activity definition, excludes the workout
from subsequent history/daily results, and is safe to repeat without revealing foreign
record existence. Replacement is not atomic and uses current profile/catalogue inputs
and backdating policy; it does not restore old calculation inputs automatically.

## 6–14. Inputs, method, sources, units and rounding

Creation accepts exactly activityId, durationMinutes and occurredAt. Identity,
profile weight/timezone, activity coefficient/source, estimated calories, estimator
identity/version and snapshot metadata are server-authoritative. Strict contracts
reject extra fields including caloriesBurned, MET, coefficient, weight, owner, role,
account state and timestamps other than the supplied occurrence instant.

Method: **Standard MET gross**, version **1.0.0**, assumptions
**standard-met-gross-v1**. Formula:

```text
estimated gross kcal = MET × trusted profile weightKg × durationMinutes / 60
```

The [Compendium definition](https://pacompendium.com/) uses approximately 1 kcal/kg/hour
for one standard MET. Activity values come from the manually reviewed
[2024 Adult Compendium](https://pacompendium.com/adult-compendium/), intended for the
19–59 adult reference population. The Compendium authors also explain adult calorie
conversion in their [2024 article](https://pmc.ncbi.nlm.nih.gov/articles/PMC11336313/).
See [estimator references and limitations](../architecture/workout-expenditure-estimator.md).
No bulk scraping or external runtime ingestion was implemented.

Duration is positive minutes, maximum 1440, with at most two decimal places. The
upper bound is a technical/product limit, not exercise safety advice. Activity
variants encode intensity; no arbitrary client multiplier is accepted. Profile
weightKg is required, without a fabricated default; missing weight returns
PROFILE_INCOMPLETE with only weightKg in missingFields. No sex/activity-level factor
is used and no new health information is collected.

MET, kg and minutes are parsed as exact scaled bigint values. The rational product
is rounded once, half upward, to hundredths of kcal. PostgreSQL NUMERIC(10,2) stores
the result and DTOs use two-decimal strings; kg snapshots use three decimals. Daily
sums add stored rounded values, not fresh estimates. Example: 3.8 × 90 × 30/60 =
171.00; exact 0.015 rounds to 0.02. Numerical precision does not establish accuracy.

## 15–18. Snapshots, historical tests and dates

Each new record preserves activity ID/name/code, MET, source/source code, duration,
profile weight, estimated expenditure, estimator/version/assumptions, UTC start,
localDate/timezone and creation timestamp. Existing immutable UPDATE triggers apply.
Detailed source identity is retained on the workout rather than read from mutable
catalogue metadata. Legacy missing snapshot fields remain nullable and unchanged.

**Historical weight test PASS:** 90 kg produces 171.00; changing the profile to 80 kg
leaves old history/daily expenditure at 171.00. A new workout produces 152.00.

**Historical activity test PASS:** changing MET from 3.8 to 8 and editing name/source
leaves the existing workout and its historical daily value unchanged; new workouts
use 8 and produce 360.00 for the same 90 kg/30 minutes.

occurredAt is UTC ISO with milliseconds and Z and denotes start. The session must
have finished by now. Allowed start dates are today through seven previous calendar
days in the trusted current profile timezone. Timestamp/local-date consistency is
checked by PostgreSQL. Cross-midnight sessions belong to their start day; v1 does
not split them across dates. Later profile timezone changes do not rebucket history.

## 19–23. Idempotency, transactions, ownership and browser security

Idempotency-Key is 16–128 ASCII letters/digits/hyphens/underscores. Scope is actor +
workout.create + key, with a SHA-256 fingerprint of activityId, normalized duration
and occurrence instant. Identical retries replay the original owned result, even
after profile/activity changes; different payloads return IDEMPOTENCY_CONFLICT.
Another actor cannot replay the original receipt. New keys allow repeated workouts.

The existing 24-hour replay window applies. Expired keys remain reserved and return
IDEMPOTENCY_EXPIRED. If the workout was deleted, IDEMPOTENCY_RESULT_DELETED prevents
resurrection. No private result body or new retention job is introduced.

Workout/snapshot and successful receipt commit atomically. The User FOR UPDATE lock
revalidates ACTIVE STUDENT and live session, and serializes profile/security changes,
creates, deletes and reads. ActivityDefinition FOR SHARE protects a coherent
coefficient/source snapshot against catalogue updates. No distributed locking is added.
If revocation wins, creation fails; otherwise already-authorized creation may commit
before revocation and subsequent requests fail. All race tests pass.

Every query/mutation is owner-scoped. ADMIN has no private-workout override. All
student catalogue and workout routes deny ADMIN. POST/DELETE preserve exact allowed
Origin, JSON, X-HostelFit-Request, session-bound CSRF and exact-origin credentialed
CORS. Existing body limits, throttles, safe error envelopes and body-free logs remain.
Weight, activity choices, cookies, CSRF and private history do not enter logs.

## 24–26. Daily expenditure and Phase 8 boundary

Daily reads sum stored NUMERIC expenditure/duration and counts scoped by owner and
stored localDate. They do not load current activity, weight, target or meal intake.
No-log days report hasLogs false and null expenditure. Tiny valid technical inputs
can round to 0.00 while hasLogs remains true. Neither outcome describes total daily
activity. Legacy unknown estimates propagate UNAVAILABLE or PARTIAL with a known-only
subtotal and missingEstimateCount; no unavailable value is fabricated as zero.

**Logged workout expenditure is NOT total daily energy expenditure.** V1 estimates
are gross, including resting energy during each logged interval. Overlapping logs
are not automatically detected or deduplicated; the result covers recorded intervals.

Phase 4's target is activity-adjusted estimated maintenance plus a goal adjustment;
its habitual activity multiplier may already include exercise. Adding Phase 7 gross
workout estimates mechanically risks double-counting exercise and resting energy.
Phase 8 must explicitly choose its baseline, overlap treatment and gross/net semantics.
Phase 7 does not decide the balance equation, combine the three streams or alter
Phase 4's estimator. No calorie-burning recommendation is given.

## 27–30. Contracts, services, migration and catalogue

Added activity list request/response contracts, workoutCreateRequestSchema,
workoutResponseSchema, workoutListQuerySchema, workoutListResponseSchema,
dailyExpenditureQuerySchema and dailyExpenditureResponseSchema, plus ID/key validation.
Responses omit unnecessary owner/session/admin fields. Own workout MET/weight snapshots
are intentionally exposed for transparency; the catalogue omits coefficient internals.

WorkoutService provides catalogue, logging, history, deletion and daily aggregation.
ActivityExpenditureEstimator and StandardMetExpenditureEstimator are framework-independent
with no Prisma/Fastify/Next/React dependency. Existing pure date and decimal helpers
are reused without changing meal calculation semantics.

Applied migration **20260910000100_workout_met_snapshots** adds active/MET/provenance
to ActivityDefinition and MET/activity-code/provenance snapshots to WorkoutRecord.
Defaults preserve unknown legacy entries as inactive. New constraints require complete
active metadata, bounded positive MET and complete v1 snapshots with the exact rounded
equation. Existing ownership, immutable history, FK, time and numeric checks remain.
No historical backfill, new table, daily cache or speculative index was added.

Development seed adds three manually verified reference variants:

| Variant                                            | 2024 source code |  MET |
| -------------------------------------------------- | ---------------- | ---: |
| Level firm-ground walking, 2.8–3.4 mph             | 17190            | 3.80 |
| Cycling, 12–13.9 mph                               | 01030            | 8.00 |
| Varied-load resistance exercises, 8–15 repetitions | 02054            | 3.50 |

The old generic walking fixture stays inactive with unknown coefficient. Existing
synthetic identities stay disabled. Repeated seed does not overwrite catalogue edits.
Catalogue maintenance remains trusted database/deployment work; no broad editing API
or administrator UI was added. New source-backed reference fixtures are distinguished
from synthetic integration-test coefficients.

## 31–33. Tests and review

Phase 7 adds **128 tests**: 28 pure estimator tests and 100 real PostgreSQL workout
integration/security tests. Existing assertions and database triggers were preserved.

| Suite                                | Passing |
| ------------------------------------ | ------: |
| Previous unit/domain/security tests  |     143 |
| New workout estimator tests          |      28 |
| Phase 2 persistence                  |      53 |
| Phase 3 authentication/security      |      48 |
| Phase 3 real Chromium authentication |       1 |
| Phase 4 profile/target               |      99 |
| Phase 5 menu                         |     101 |
| Phase 6 meals                        |      95 |
| New workout PostgreSQL tests         |     100 |
| Student/admin browser tests          |       6 |
| Total                                |     674 |

Coverage includes active/bounded catalogue, strict field rejection, missing profile,
trusted coefficients/weight, duration/reference/rounding, historical changes, retry
conflicts/expiry/deletion, rollback, owner/ADMIN isolation, stale sessions, pagination,
deletion effects, timezone/backdating, unknown/zero aggregation, CSRF/CORS, payload
limits, log privacy, sanitized failures, SQL constraints and concurrent operations.

Scoped security review found no unresolved HIGH/CRITICAL issues. Inputs cannot assign
expenditure/weight/coefficient or owner state. Snapshot UPDATE and destructive catalogue
deletion with history are rejected. Review is not an independent penetration test.
Fitness review documents source population limits, estimated precision, gross versus
net energy and the Phase 8 double-counting risk. No exercise recommendation, burn
quota, metabolic measurement or medical accuracy claim is made.

## 34. Validation gates

| Command / verification                            | Result                                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------- |
| pnpm format:check                                 | PASS                                                                      |
| pnpm lint                                         | PASS                                                                      |
| pnpm typecheck                                    | PASS                                                                      |
| pnpm test                                         | PASS: 171 unit + 201 baseline DB + 101 menu + 95 meal + 100 workout = 668 |
| pnpm build                                        | PASS: API, student web, admin web and shared packages                     |
| pnpm test:e2e                                     | PASS: 6 browser tests                                                     |
| pnpm db:validate                                  | PASS                                                                      |
| pnpm db:status                                    | PASS: six migrations current                                              |
| pnpm db:smoke                                     | PASS                                                                      |
| pnpm db:seed                                      | PASS: development/reference seed                                          |
| pnpm audit --json                                 | PASS: zero advisories at every severity                                   |
| Prisma migrate diff                               | PASS: no difference detected                                              |
| Fresh PostgreSQL reconstruction and repeated seed | PASS in all four marked suite databases                                   |
| pnpm why expo / pnpm why react-native             | No dependency chains                                                      |
| PostgreSQL                                        | Healthy local Docker container                                            |

## 35–42. Limitations, deferred work and stop condition

- Standard adult METs are population estimates, not individual measurements. No
  accuracy is claimed outside the 19–59 source population or for clinical/special
  populations. V1 does not implement age/special-population screening or calibration.
- Current profile weight is used even for backdated logs; historical weight lookup is
  not implemented. No arbitrary intensity or new weight field is accepted.
- Correction is non-atomic delete/re-log using current inputs and a seven-day window.
  Cross-midnight sessions are assigned wholly to their start date. Overlapping logs
  are not automatically detected. Rounded totals cover logged intervals only.
- Activity administration UI/API, automatic receipt cleanup, expanded reference
  catalogue and polished workout frontend are deferred. Production provisioning,
  retention, backups and shared throttling remain deployment responsibilities.
- **ADMIN still cannot access private student workout data.**
- **Daily calorie balance has NOT been implemented.** No target/intake/workout equation exists.
- **Progress analytics and weight-entry APIs have NOT been implemented.**
- **No polished frontend has been built.** Existing websites still build and retain their shells.
- **No native/mobile infrastructure was introduced.** React/React DOM remain for Next.js.
- **Phase 8 HAS NOT started.** Its balance and double-counting decisions remain deferred.

No existing changes were reverted or unrelated output files modified. No global pnpm
store operation, db push, production-like reset or new third-party runtime dependency
was introduced. Git retains the untracked foundation; this is not a committed release.

See [workout architecture](../architecture/workout-logging.md),
[estimator and scientific references](../architecture/workout-expenditure-estimator.md),
[API](../api/API.md), [data model](../architecture/data-model.md),
[traceability](../architecture/TRACEABILITY.md) and [security](../security/SECURITY.md).
