# Student profiles, goals and estimated targets

Phase 4 implements DFD 1.0 / D1 only. API transport uses strict shared contracts;
ProfileGoalService coordinates ownership, Prisma transactions and history;
packages/domain supplies CalorieTargetEstimator and MifflinStJeorEstimator without
Fastify, Prisma, Next.js or React dependencies.

## Profile fields and units

| Field         | Purpose and storage                                                  |
| ------------- | -------------------------------------------------------------------- |
| displayName   | Optional private display label, trimmed 1–80 characters; nullable    |
| birthYear     | Optional coarse age input; no exact date of birth                    |
| heightCm      | Optional Decimal(6,2), canonical centimeters                         |
| weightKg      | Optional Decimal(7,3), current self-reported calculation input       |
| estimatorSex  | Optional MALE_COEFFICIENT or FEMALE_COEFFICIENT; equation input only |
| activityLevel | Optional SEDENTARY_LIGHT, MODERATE or VIGOROUS                       |
| timezone      | IANA identifier validated by Node ICU and PostgreSQL; initial UTC    |

No medical history or broader identity information is collected. Existing
currentMessId remains in persistence but is not writable or returned by Phase 4.
No weight-history entry is implicitly created: updating the calculation input is
not the later D5 measurement workflow. There is no lb/feet/inch conversion.
Nullable fields may be cleared. Empty PATCH and unknown keys fail. SQL still
enforces positive finite weight/height; age support is evaluated against the
current server year, not a time-dependent CHECK that would age stored rows.

## Ownership and security

Every route requires a live STUDENT session. No userId/ownerId comes from the
request. ADMIN has no override and no endpoint accepts a student identifier.
The service also calls requireStudentOwner and revalidates the session, current
role and active account under the same User row lock used by auth revocation.
Queries always constrain userId. This remains application authorization plus
database ownership integrity, not PostgreSQL row-level security.

PATCH/POST require allowed Origin, JSON, X-HostelFit-Request: 1 and the existing
session-bound X-CSRF-Token. CORS adds PATCH to the existing GET/POST allowlist.
DTOs expose no password, session details, owner ID, fingerprint, or Prisma object.
Operational logs omit request bodies, measurements, URL/query and credentials.
Safe errors contain request IDs, never SQL or raw input values.

## Goal lifecycle and transactions

Goals retain WEIGHT_LOSS, MUSCLE_GAIN and GENERAL_FITNESS. A new selection closes
the open interval and appends a new goal in one transaction. Re-selecting the
current kind reuses that goal. Existing GiST exclusion prevents overlapping
intervals; unique (userId,effectiveAt) protects temporal identity. History is never
overwritten. Phase 4 does not schedule future goals: current means the open-ended
selection. Within a millisecond collision or backward clock step, service event
timestamps advance by one millisecond after the preceding event to preserve
positive intervals. This logical ordering may run slightly ahead of wall time;
it does not represent user-supplied scheduling.

Profile changes, goal interval closure/creation, and any resulting estimate share
a transaction. Missing calculator fields or no goal allow incremental profile
setup/goal selection without a fabricated target. With complete inputs and a goal,
an invalid/unsupported calculation or failed target insert rolls back the entire
mutation. Same-user operations serialize using the User lock; different students
do not share an application lock. Reads revalidate within the same boundary so
a concurrent mutation cannot mix goal and profile states in a returned target.

## Target history and reuse

CalorieTargetEstimate rows are immutable. SHA-256 of fixed-order canonical input,
goal ID, timezone and algorithm/assumptions versions forms a server fingerprint.
Unique (userId,inputFingerprint) prevents duplicates. This is deduplication, not
an anonymization guarantee; fingerprints are private and never returned.

Profile/goal mutations calculate when possible. An exact prior input state is
reused, including after A → B → A; returning to an older snapshot preserves its
original calculatedAt. Display-name changes do not create new estimates. Timezone
changes create a new snapshot context while preserving all old local dates.
GET /calorie-target is read-only: it validates the current inputs/version and
returns the matching stored snapshot. Repeated reads or protected recalculations
do not append duplicates. New Year, an algorithm upgrade, or a complete legacy
profile may require POST /calorie-target/recalculate; GET returns
TARGET_RECALCULATION_REQUIRED until that succeeds. No background job is needed.

Missing inputs return PROFILE_INCOMPLETE with allowlisted missingFields. A complete
profile without a goal returns GOAL_NOT_SET. Unsupported output returns
UNSUPPORTED_ESTIMATE; no average measurements, guessed activity or arbitrary
calorie values are supplied. See the [estimator specification](calorie-target-estimator.md).

## Schema, deletion and operational safety

Migration `20260909000100_profile_goal_estimator` adds profile weight/sex/activity,
matching target snapshots, maintenance/adjustment and fingerprint. No table is
replaced; legacy immutable rows retain NULL new fields. CHECKs protect finite
positive weight, finite maintenance/adjustment, snapshot completeness and sum
consistency, and v1 whole-kcal output/rejection/cap bounds. Fingerprints are unique
per owner; existing owner/time indexes support history reads.

Deletion rules are unchanged: user erasure cascades private history; deleting a
goal alone cannot erase referenced target history. No menu cascade is added.
UTC instants plus local DATE and IANA timezone preserve historical day grouping.
No schema reset or db push is used. Development seed still has disabled synthetic
users and supplies no fabricated personal calculation data. Real PostgreSQL tests
run in guarded, uniquely marked temporary databases reconstructed from migrations
and repeated seed, then remove only their own database.
