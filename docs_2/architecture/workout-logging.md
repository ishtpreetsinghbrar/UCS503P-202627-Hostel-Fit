# Student workout logging and expenditure

Phase 7 implements DFD 4.0, Log Workout & Calculate Calorie Expenditure. The use cases
are Log Workout / Activity and Estimate Calorie Expenditure. There is no balance,
progress analytics or polished workout frontend.

## Workflow and API

| Method | Path                               | Behavior                                                          |
| ------ | ---------------------------------- | ----------------------------------------------------------------- |
| GET    | /api/v1/activities                 | STUDENT-only active catalogue; UUID keyset pagination             |
| POST   | /api/v1/workouts                   | Idempotent creation from activityId, durationMinutes, occurredAt  |
| GET    | /api/v1/workouts                   | Owner history, required from/to, optional activityId/limit/cursor |
| GET    | /api/v1/workouts/:id               | Owner detail; foreign and missing IDs both 404                    |
| DELETE | /api/v1/workouts/:id               | Empty JSON body; uniform 204, owner-only deletion                 |
| GET    | /api/v1/workouts/daily-expenditure | Required date; snapshot-only expenditure                          |

Thin routes parse strict Zod contracts and enforce live session, STUDENT role and
mutation browser protections. WorkoutService handles catalogue, logging, history,
deletion and daily reads. The framework-independent ActivityExpenditureEstimator
uses the [documented MET method](workout-expenditure-estimator.md).

Only activityId, durationMinutes and occurredAt are accepted for creation. Duration
is positive minutes, maximum 1440, with at most two decimal places. occurredAt is a
UTC ISO timestamp with milliseconds and Z. No userId, weight, MET, coefficient,
estimator/version, calorie output, timezone or intensity multiplier can be submitted.
The selected stored activity and current profile supply trusted calculation values.

Catalogue responses expose ID, code, precise name and provenance; MET/internal state
is omitted there. Own-workout responses intentionally include snapshotted MET and
calculation weight for transparency, alongside duration, result, versions, source,
activity name/code, timestamps and an estimate notice. They omit user/session IDs,
locking state and current private profile fields. History never joins current activity
values to reconstruct the displayed result.

## Persistence and atomicity

Migration `20260910000100_workout_met_snapshots` adds active/MET/source/sourceCode
to ActivityDefinition and coefficient/code/provenance snapshots to WorkoutRecord.
Legacy activities default inactive; old workouts keep nullable metadata. No
historical backfill, table replacement or speculative index is added.

Active activities require nonempty source identity/code and MET in (0,99.99].
V1 workout inserts require calculation weight, MET, code, provenance, estimator
version/assumptions and duration at most 1440. A PostgreSQL CHECK independently
verifies the exact half-up rounded equation. Existing positive/finite duration,
weight and expenditure checks, owner triggers, timezone checks and immutable UPDATE
trigger remain. Future algorithm versions must deliberately evolve the named v1
constraint/version policy through migration.

Workout creation and COMPLETED idempotency receipt share one transaction. A failure
leaves neither a workout nor a success receipt. The existing userId/localDate and
userId/occurredAt indexes support history/aggregation; activity FK remains restrictive.
Catalogue updates affect future snapshots only; no broad activity editing API exists.

## Ownership, concurrency and idempotency

Every service operation takes the existing User FOR UPDATE lock and rechecks live
session expiry/revocation, ACTIVE status and STUDENT role. ADMIN has no private
workout override. This serializes profile/security mutations, creates, deletes and
reads for the same owner. Creation then locks ActivityDefinition FOR SHARE before
reading its coefficient/source, so a concurrent catalogue edit cannot split inputs.
Different users can read the same activity concurrently. No distributed lock exists.

If revocation wins the user lock, logging fails. If logging wins, it can commit
before revocation; later requests fail. Profile weight changes must follow the
existing user-lock protocol. Catalogue row updates naturally conflict with the
shared activity lock. Controlled race tests cover both snapshots and safe read/delete
outcomes; authorized direct database access remains privileged.

POST requires 16–128 letters/digits/hyphens/underscores in Idempotency-Key. Scope is
actor + workout.create + key. SHA-256 fingerprints contain activityId, normalized
duration text and occurrence instant. Current profile/definition values are not part
of client intent; an exact retry returns the original result despite later changes.
Different input conflicts. Another actor cannot replay this receipt. Identical
concurrent requests create one record; a new key allows legitimate repeated workouts.

Receipts replay for 24 hours, then reject with IDEMPOTENCY_EXPIRED and stay reserved.
Deleting a workout makes its original receipt return IDEMPOTENCY_RESULT_DELETED,
never recreate it. No private response body is retained, and no retention job is added.

## Time, history and correction

occurredAt denotes the workout start. The session must have ended by now, computed
from duration in exact centiminutes. Start dates may be today through seven calendar
days earlier in the trusted profile timezone. No timestamp is silently changed.
The workout stores UTC start, derived localDate and timezone; later timezone/profile
changes cannot rebucket it. Sessions crossing midnight belong to the start date;
v1 does not split their expenditure across days.

History requires from/to spanning at most 31 inclusive dates. It defaults to 20 and
caps at 100 rows/page; ordering is occurredAt descending then UUID descending.
The cursor holds both fields and survives anchor deletion. It is a traversal
position, not an ownership credential. Date/activity filters always scope the owner.
Live pagination may reflect concurrent changes. Activity lists default 20/max100,
ordered by ascending UUID rather than display name.

Correction is hard delete then new-key re-log. No PATCH rewrites calculated history.
Owner-scoped DELETE returns 204 for owned, foreign or missing IDs without disclosure.
It does not change activities; future history/daily reads exclude the workout.
Correction is not atomic: failed re-log leaves the old workout deleted. Re-log uses
current profile/definition values and current eligibility/backdating rules, so it
is not a historical-input restoration operation.

## Daily expenditure and legacy completeness

Daily reads use PostgreSQL NUMERIC sums over stored workout expenditure and duration,
never current weight, coefficients, intake or target. They return localDate, hasLogs,
workoutCount, durationMinutes, estimatedCaloriesBurned, completeness and
missingEstimateCount. No-workout days return hasLogs false and null expenditure,
not a claim of zero daily activity. Rounded-zero logged workouts retain hasLogs true.

Nullable legacy rows are preserved: all unknown means UNAVAILABLE/null; mixed known
and unknown means PARTIAL with a known-only subtotal; all known means COMPLETE.
The subtotal must not be displayed as a complete total when estimates are missing.
Every new v1 workout has a calculated snapshot. Different historical estimator
methods are preserved in detail rather than relabeled or recalculated.

These values cover logged workouts only. Gross estimates include resting energy
within those intervals and can overlap one another if a user logs overlapping
sessions. V1 does not infer or deduplicate intentional overlaps. They are not total
daily expenditure. See the mandatory Phase 8 double-counting note in the estimator
document; no balance equation is implemented here.

## Security and testing

POST/DELETE require exact allowed Origin, JSON, X-HostelFit-Request and session-bound
CSRF. Existing exact-origin credentialed CORS, 16 KiB body limit, 100/minute/IP throttle,
transaction timeout and logging redaction are unchanged. Safe errors omit SQL/Prisma
internals. Logs omit bodies, weight, activity choices, cookies and CSRF credentials.
Strict contracts prevent mass assignment. Missing profile weight exposes only its
allowlisted field name. No new health attributes are collected.

Unit tests cover reference calculations, half-up rounding, units and technical bounds.
Real PostgreSQL tests cover catalogue access, all security boundaries, historical
weight/coefficient changes, retries/rollback, pagination, deletion, local dates,
legacy unknowns, constraints and concurrency. The guarded harness adds a fourth
marked suite database, applies all migrations, seeds twice and drops only its own
database. Previous suites and triggers are preserved; no SQLite or db push is used.

The development seed retains disabled identities and the inactive legacy activity,
and adds three manually verified 2024 reference activities. No new runtime dependency,
external ingestion, mobile/native app or frontend route is added. Phase 8 has not started.
