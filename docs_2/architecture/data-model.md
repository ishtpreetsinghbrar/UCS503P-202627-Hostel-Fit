# Persistence model

HostelFit uses PostgreSQL 17 and Prisma 7. This is a persistence foundation for the
responsive student website, administrator website and Fastify backend. Phase 3 adds authentication routes/services using these identity/session tables.
Phase 4 adds private profile/goal APIs and a pure calorie-target engine. Phase 5 adds
hostel/mess/menu/nutrition services. Phase 6 adds meal logging and snapshot-derived intake. Phase 7 adds workout snapshots and expenditure. The earlier phase migrations
remain in place. Phase 8 records target activations and Phase 9 derives private progress from authoritative records. Prisma describes relations and types; committed PostgreSQL migrations
also enforce checks, exclusion constraints and history triggers.

## Entities and cardinalities

Phase 5 adds active flags to Hostel, Mess and FoodItem and FOOD to AdminTargetType
through migration `20260909000200_menu_catalogue_lifecycle`. These permit safe
deactivation and food-catalogue audits without deleting history. All existing
relations, indexes and historical constraints remain. MenuService supplies
transactional publication, immutable revision authoring, optimistic updatedAt
tokens, private selected-mess updates and typed audits. See [menu management](menu-management.md).

Phase 4 extends UserProfile with nullable weightKg (Decimal 7,3), EstimatorSex and
ActivityLevel. CalorieTargetEstimate gains the matching enum snapshots,
maintenanceKcal/goalAdjustmentKcal (Decimal 10,2), and private inputFingerprint.
Unique (userId,inputFingerprint) deduplicates exact server calculations. Existing
owner/time indexes and immutable history triggers remain in force. New CHECKs
reject nonpositive/nonfinite profile weight, incomplete fingerprinted snapshots,
inconsistent target sums and unsupported v1 values. No new table or deletion
cascade is added. Nullable new columns preserve existing historical rows.
See [profile architecture](profile-and-goals.md) and [estimator specification](calorie-target-estimator.md).

| Entity                | Purpose, owner and lifecycle                                                                                                                                                                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User                  | UUID identity; one normalized email; STUDENT or ADMIN; PENDING/ACTIVE/DISABLED. Optional Argon2id password hash, required for ACTIVE. No plaintext password. Role assignment is trusted; Phase 3 permits only privacy-consistent changes and revokes sessions.                                               |
| AuthSession           | User 1:N sessions. Unique SHA-256 hex digest of a future high-entropy opaque credential, expiry, revocation, family UUID and optional predecessor. Each predecessor has at most one successor in the same user/family. Phase 3 issues opaque credentials using these rows.                                   |
| UserProfile           | User 1:0..1, STUDENT only. Optional display name, birth year, cm height, kg weight, equation coefficient and activity; timezone and optional current mess. No exact birth date, diagnoses, medications or medical history.                                                                                   |
| FitnessGoal           | Student 1:N historical goal intervals. WEIGHT_LOSS, MUSCLE_GAIN or GENERAL_FITNESS. Half-open effective/ended intervals cannot overlap. Close the current interval before inserting its successor in one transaction. Goal identity and kind cannot be rewritten.                                            |
| CalorieTargetEstimate | Student 1:N, goal 1:N. Composite goal/owner FK prevents cross-student links. Immutable kcal target, estimator name/version, assumptions version, optional age/height/weight input snapshots and calculation time context. Phase 4 calculates complete versioned snapshots; no personal estimates are seeded. |
| TargetActivation      | Append-only owner-scoped applicability event. The target can be null when an estimate becomes unavailable. Local date, timezone, timestamp and sequence preserve reactivation history.                                                                                                                       |
| Hostel                | Multi-hostel catalogue, unique stable code, 1:N messes.                                                                                                                                                                                                                                                      |
| Mess                  | Belongs to one hostel; code unique within hostel, name and timezone. 1:N menu versions; 0:N selected student profiles. Profile stores only currentMessId, so hostel is derived without duplicated authority.                                                                                                 |
| FoodItem              | Stable food catalogue identity and code. 1:N nutrition revisions. Display-name edits do not alter revision names.                                                                                                                                                                                            |
| FoodNutritionRevision | Immutable name, revision number, nullable kcal per described portion, portion quantity/unit, estimated flag, source, optional source-updated instant and short notes. Unique food/revision.                                                                                                                  |
| MenuVersion           | One mess, numbered schedule, inclusive effective date range, title and DRAFT/PUBLISHED/ARCHIVED lifecycle. Cycle length is unrestricted. Published ranges cannot overlap for one mess.                                                                                                                       |
| MenuDay               | One concrete date within one menu's effective range. Unique menu/date. A published menu has at least one scheduled day and every included day has an item; gaps are permitted.                                                                                                                               |
| MenuItem              | A position in a day's BREAKFAST/LUNCH/DINNER/SNACK period; references one immutable nutrition revision. Unique day/period/position and day/period/revision.                                                                                                                                                  |
| MealRecord            | Student 1:N meals; occurrence instant, frozen local-date/timezone context and meal period. 1:N items. No stored daily or meal aggregate that could drift from its items.                                                                                                                                     |
| MealRecordItem        | Belongs to one meal and the same student via composite FK. Immutable item/portion/source/estimation and calorie snapshots. Optional menu and nutrition links; a supplied menu link must match that item's revision.                                                                                          |
| ActivityDefinition    | Stable activity code/name; 1:N workouts. No calorie coefficient or unimplemented estimator formula.                                                                                                                                                                                                          |
| WorkoutRecord         | Student-owned activity-name/duration and nullable expenditure snapshot, estimator/assumption versions and optional kg calculation input. Immutable after insertion; correction replaces the record in a future authorized transaction.                                                                       |
| WeightEntry           | Student-owned positive decimal kilograms, measurement instant and day/timezone context. Unique owner/measurement instant. No medical interpretation.                                                                                                                                                         |
| IdempotencyRecord     | Actor-owned unique operation/key claim, SHA-256 request fingerprint, IN_PROGRESS/COMPLETED, optional typed result identifier and expiry. Retention and replay behavior belong to later application services.                                                                                                 |
| AdminAuditEvent       | Append-only admin actor, enumerated action and catalogue target type/UUID, timestamp, optional request UUID and machine reason code. Targets remain logical references so catalogue changes cannot erase audit history.                                                                                      |

```mermaid
erDiagram
  User ||--o| UserProfile : owns
  User ||--o{ AuthSession : has
  AuthSession o|--o| AuthSession : precedes
  User ||--o{ FitnessGoal : owns
  User ||--o{ TargetActivation : records
  CalorieTargetEstimate o|--o{ TargetActivation : becomes_applicable
  User ||--o{ CalorieTargetEstimate : owns
  FitnessGoal ||--o{ CalorieTargetEstimate : informs
  Hostel ||--o{ Mess : contains
  Mess o|--o{ UserProfile : selected_by
  Mess ||--o{ MenuVersion : schedules
  MenuVersion ||--o{ MenuDay : contains
  MenuDay ||--o{ MenuItem : offers
  FoodItem ||--o{ FoodNutritionRevision : versions
  FoodNutritionRevision ||--o{ MenuItem : describes
  User ||--o{ MealRecord : owns
  MealRecord ||--o{ MealRecordItem : contains
  MenuItem o|--o{ MealRecordItem : source
  FoodNutritionRevision o|--o{ MealRecordItem : provenance
  User ||--o{ WorkoutRecord : owns
  ActivityDefinition ||--o{ WorkoutRecord : identifies
  User ||--o{ WeightEntry : owns
  User ||--o{ IdempotencyRecord : claims
  User ||--o{ AdminAuditEvent : administers
```

## Historical correctness and nutrition

The simplest robust separation is a stable FoodItem with immutable numbered
FoodNutritionRevision rows, plus a draft-editable MenuVersion that becomes immutable
at publication. Updating nutrition inserts a new revision; a subsequent menu version
selects it. Published or archived menu children cannot be edited or deleted. Archiving
is the only update allowed after publication. Child mutations lock their parent menu
row, serializing them with publication. PostgreSQL's GiST exclusion constraint,
provided by btree_gist, prevents concurrent overlapping published schedules.

Phase 6 MealService selects published menu data and copies the exact
revision's name, portion description, portion quantity/unit, source and estimation
flag, along with the number of portions and trusted calculated kcal into MealRecordItem.
The reference and snapshot serve different purposes: provenance versus the actual
historical calculation inputs/result. Both are retained. A later food rename, revised
nutrition or menu archive cannot rewrite these snapshots. No client-submitted calorie
total is authoritative. Database integrity does not replace this trusted service boundary.

Calories use NUMERIC(10,2), portion counts/quantities NUMERIC(10,3), height cm
NUMERIC(6,2), and kg NUMERIC(7,3). Values are finite. Unknown kcal are NULL, never zero;
zero means a known zero. Snapshot per-portion and total kcal must either both be NULL
or both be known. No COMPLETE/PARTIAL/UNAVAILABLE column is stored: Phase 6 services
derive completeness from nullable item snapshots, including mixed meals and the
empty-record case. See [meal logging](meal-logging.md) for exact decimal intake calculation.

Target records retain the original goal and estimator/assumption versions; future
estimator contracts can add typed inputs with additive migrations. Optional birth
year avoids collecting exact birth dates. V1's adult-only eligibility is an application
policy; no invented medical limits are imposed by these structural checks. Inputs
actually used by an estimator must be snapshotted by that future trusted service.

## Time and units

Event instants and lifecycle timestamps are TIMESTAMPTZ(3), representing UTC instants.
Meals, workouts, weight measurements and target calculations also require a DATE
localDate and a PostgreSQL-recognized timezone identifier. Triggers validate that
localDate equals the instant in that timezone. Profile/mess timezones are validated
against pg_timezone_names. Applications should offer IANA names such as Asia/Kolkata.
Menu dates use the mess's calendar and are date-only, not midnight UTC events.

Historical event context is stored on the event rather than read from the current
profile. A September 8 Asia/Kolkata meal remains grouped on September 8 after a
profile timezone change. Timezone database updates do not automatically rewrite
stored dates. A future explicit event correction must supply consistent context.
Weight is always kg and height always cm; a future UI supporting lb must explicitly
convert to kg before persistence. Energy is kcal throughout; targets also expose a
single-value KCAL enum for explicit estimator output semantics.

## Ownership, identity and privacy

Every private root record has userId and an explicit user FK. Student-owner triggers
reject ADMIN owners and prohibit reassignment. Meal items and target estimates use
composite FKs so parent and child owners cannot disagree. ADMIN is only a menu-management
role; no relation grants it access to student meals, workouts, weight, profiles or goals.
Phase 3 supplies authentication and authorization guards; PostgreSQL row-level security
is not implemented. Future business services must scope every query and mutation to the authenticated student,
reject client-owned role/userId fields and deny private-data access to menu admins.
An unscoped database client is privileged, not a tenant-isolated public interface.

Email normalization is lower(btrim(email)), enforced in PostgreSQL, with a unique
normalizedEmail index. This is an explicit case-insensitive product policy, not
provider-specific dot/plus alias rewriting. Future validation must define accepted
email syntax and use the same normalization. ACTIVE requires a password hash; a
prefix check rejects plaintext but is not an Argon2id verifier. Phase 3 produces and verifies proper Argon2id hashes with a fixed reviewed profile. Disabled synthetic identities
have NULL hashes and cannot log in. Phase 3 trusted provisioning creates ADMIN identities; promotion is not exposed.
Migration 20260908000300_auth_security_state permits direct trusted role changes only
when student ownership and audit history remain coherent, revoking all sessions.

AuthSession stores only a digest of a future high-entropy token, never a raw token.
User/family and expiry indexes support revocation and cleanup. Composite predecessor
FKs and uniqueness support rotation without cross-user chains or two successors.
Phase 3 implements issuance, expiry checks, revocation and logout-all without refresh
rotation. See the authentication policy for current behavior.

## Idempotency and auditing

A unique (actorId, operation, key) claims one operation scope. The fingerprint permits
Phase 5 detection of a different publication/archive context using the same key. Store the claim, mutation,
audit event when applicable, and typed result in a single transaction. COMPLETED
requires resultType/resultId; IN_PROGRESS has neither. Result IDs are logical references,
not a polymorphic FK. Phase 5 verifies target/context on receipt replay. No private
response bodies or secrets are stored. Publish/archive receipts replay for 24 hours;
expired keys remain reserved and are refused, not silently reused. Cleanup and
weight operation idempotency remains deferred. Phase 7 implements workout.create receipts. Phase 6 additionally implements meal.create receipts.

Audit actions are CREATE, UPDATE, PUBLISH, ARCHIVE and NUTRITION_REVISION; target types
are HOSTEL, MESS, MENU, NUTRITION and FOOD. Actors must be ADMIN. Immutable audit rows retain
actors with RESTRICT. Typed requestId/reasonCode replace unnecessary free-form JSON:
no password hashes, tokens, authorization headers or private fitness payload fields.
Phase 5 maps server-selected safe reason codes and writes audit events in the same
transaction as each admin mutation. Triggers do not automatically generate audit events.

## Deletion and lifecycle

- Deleting a student cascades profiles, goals, target estimates, sessions, meals,
  meal items, workouts, weights and idempotency records. This is an explicit future
  account-erasure capability, not a public endpoint. Cascades across rotated sessions
  and goal/target ownership are integration-tested.
- A goal referenced by a target uses NO ACTION rather than cascading target deletion;
  deleting a goal alone cannot erase estimates. Whole-user erasure removes both in
  the same statement. Session predecessor links likewise use NO ACTION.
- Hostel deletion is restricted by messes. Mess deletion is restricted by menus;
  an otherwise unused deleted mess clears currentMessId on profiles.
- Unpublished, unused drafts can be hard-deleted with their days/items. Referenced
  items use RESTRICT, never a cascade to private records. Published and archived
  menus cannot be deleted; archive instead. Referenced nutrition and activities
  cannot be deleted. Unreferenced nutrition revisions may be hard-deleted.
- Nutrition revisions, target estimates, meal-item snapshots and workout snapshots
  reject UPDATE. Authorized correction can replace a private record; no soft-delete
  field is added everywhere. Weight measurements and profile data remain correctable.
- Audit events reject UPDATE/DELETE; an audited admin cannot be hard-deleted. Disable
  the account. A later retention/anonymization policy must explicitly address audit
  actor identity rather than silently dropping evidence.

## Constraints and indexes

All primary identifiers are UUIDs (Prisma generates UUID defaults). Required relations
are NOT NULL foreign keys; enums constrain roles, statuses, goals, meal periods, units
and audit/result types. Explicit unique keys cover normalized email, credential hash,
session predecessor/owner/family, profile owner, owner/goal-start, hostel/food/activity
codes, hostel/mess-code, food/revision, mess/menu-version, menu/date, item placement
and revision, owner/measurement-time, and actor/operation/idempotency-key. Additional
composite id/owner or id/revision keys support ownership/reference FKs.

Checks enforce positive weight, height, duration and portion amounts, nonnegative kcal,
finite decimals (including rejection of PostgreSQL NUMERIC NaN), nonempty nutrition
provenance/estimator fields, valid lifecycle intervals, consistent nullable snapshots,
hash/fingerprint shapes and typed idempotency result state. There are no undocumented
medical bounds. Exclusion constraints prevent overlapping goals and published menus.
Triggers enforce student/admin actor roles, immutable history, menu publication and
valid timezone/day context. PostgreSQL SQL is authoritative for these rules; a Prisma
schema diff alone cannot verify custom triggers or checks. Real database tests do.

Owner/date and owner/instant indexes support meals and workouts. Weight has owner/date
plus unique owner/measuredAt. Targets have owner/calculatedAt; goals have owner/effectiveAt.
Menu lookup uses mess/status/startsOn and unique menu/date. FK lookup indexes support
nutrition references, menu references, activity usage and current mess selection.
Session user/family and expiry indexes support revocation/retention; idempotency expiry
supports cleanup. Audit actor/time and target-type/target-id/time support menu mutation
investigation. Unique keys and exclusion constraints already provide indexes, so they
are not duplicated. No speculative aggregate or broad text-search indexes are added.

Daily/weekly summaries and progress views will derive from owned meal/workout/weight
records and historical targets. There is no DailySummary table or analytics algorithm.
Only measured workload would justify a later materialized/cache design.

## Development workflow and migration safety

Use the existing Docker PostgreSQL workflow, `pnpm db:deploy`, `pnpm db:seed` and
`pnpm test:db`. Migrations are `20260908000100_business_persistence` and
`20260908000200_integrity_hardening`. The latter fixes a shared trigger's field access
and explicitly closes SQL NULL/NaN edge cases; it preserves the already-applied initial
migration. Both run transactionally. No db push or development-volume reset is used.

Write commands require NODE_ENV development/test, HOSTELFIT_ALLOW_LOCAL_DATABASE_WRITES=1,
a literal loopback PostgreSQL URL on port 5432, hostelfit_dev role and database matching
the local Compose configuration, no URL query/fragment overrides, and a live database
identity check. DNS aliases, remote hosts, other ports/roles/databases and production
mode are refused. These are local tooling guards, not a production deployment system
or protection against a deliberately configured privileged local tunnel.

Tests create only internally named hostelfit_test_<random UUID> databases on the guarded
local instance, mark them with a per-run database comment, migrate and seed twice, then
run transaction-rolled-back tests. Cleanup checks the exact marker before dropping
only that run's database. Existing development rows are never cleared. Interrupted
runs can leave a temporary database for manual identification; cleanup is not a broad
prefix sweep. Seed is synthetic and repeatable: two disabled users, two hostels/messes,
five food revisions (one with unavailable kcal), one 12-day menu with 48 items across
all four periods, and a walking definition. Every nutrition source is explicitly
"Development synthetic fixture". No login, target or expenditure is fabricated.

Production deployment still needs separate migration/runtime database roles,
backup/restore, TLS, retention and authorization policy. The local Compose role is a
development database owner and must never be reused as an application production role.

## Phase 6 persistence use

MealService now writes the existing MealRecord/MealRecordItem schema and derives
COMPLETE/PARTIAL/UNAVAILABLE and known-only totals without duplicating authoritative
values on the parent. Snapshots are immutable; owner deletion cascades only items.
Actor-scoped meal.create receipts reuse IdempotencyRecord with ResultType MEAL.
Replay checks live STUDENT authorization and owned result existence; after deletion,
IDEMPOTENCY_RESULT_DELETED prevents resurrection. No receipt stores a private body.
The original schema, indexes and migrations are sufficient; no migration or daily
summary table is introduced. See [meal logging](meal-logging.md).

## Phase 7 workout persistence

Migration 20260910000100_workout_met_snapshots adds ActivityDefinition.active (false
for legacy unknown entries), nullable MET NUMERIC(5,2), source and sourceCode. Active
entries require complete provenance and positive bounded MET. WorkoutRecord gains
nullable metSnapshot, activityCodeSnapshot, sourceSnapshot and sourceCodeSnapshot;
legacy rows are preserved without invented backfill. V1 estimates require complete
metadata and the exact rounded MET × kg × minutes / 60 result by PostgreSQL CHECK.
Existing immutable workout UPDATE, ownership, finite/positive duration and weight,
timezone and restrictive activity FK rules remain.

WorkoutService reuses ResultType WORKOUT receipts and user locks. Historical weight,
activity, coefficients and sources are read from immutable snapshots. Owner deletion
removes only the workout, never its ActivityDefinition; a deleted create receipt
cannot resurrect it. Daily expenditure is derived from snapshots, not cached in a
summary table. Existing owner/date/time and activity FK indexes are sufficient.
See [workout logging](workout-logging.md) and [estimator](workout-expenditure-estimator.md).

## Phase 9 measurement lifecycle

WeightEntry provides student-owned canonical kilograms and historical calendar context. The existing owner/time uniqueness constraint, local-date index, ownership and time-context triggers are reused. Weight creation uses the existing WEIGHT result type and actor-scoped receipt. No migration or stored progress aggregate was needed. See [measurement lifecycle](weight-and-progress.md).
