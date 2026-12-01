# Phase 6 final validation report

Date: 2026-09-10. Phase 6 implements student meal logging and calorie intake.
The Phase 5 report is preserved in [VALIDATION-PHASE-5.md](VALIDATION-PHASE-5.md).
Validation is local Windows/PostgreSQL; remote GitHub Actions execution is not claimed.

## 1–4. Endpoints and correction behavior

All endpoints require an ACTIVE STUDENT with a live opaque-cookie session:

| Method | Endpoint                                   | Behavior                                                          |
| ------ | ------------------------------------------ | ----------------------------------------------------------------- |
| POST   | /api/v1/meals                              | Idempotent creation, 201 safe snapshot DTO                        |
| GET    | /api/v1/meals                              | Required bounded from/to date range; optional period/limit/cursor |
| GET    | /api/v1/meals/:id                          | Owner-scoped detail; foreign/missing IDs both 404                 |
| DELETE | /api/v1/meals/:id                          | Empty JSON body; owner-scoped hard deletion; uniform 204          |
| GET    | /api/v1/meals/daily-intake?date=YYYY-MM-DD | Historical snapshot intake, counts and completeness               |

Correction is deletion and re-logging with a new idempotency key. There is no PATCH
of immutable nutrition. Deletion cascades only the meal's items; menus, revisions
and other students' records remain intact. Repeated/foreign/missing deletion returns
204 without revealing existence. Correction is not atomic: a failed re-log leaves
the old record deleted. New logging remains subject to eligibility/backdating rules.

## 5–7. Inputs and authoritative lookup

Creation accepts exactly date, occurredAt, mealPeriod and menuItemIds. The timestamp
must be UTC ISO with millisecond precision and Z. The selection is 1–100 distinct
UUIDs. Unknown fields, including userId, calories, totals, source, independent
revision ID, quantity, role, account status and snapshots, are rejected.

Identity comes only from the session. The server resolves the selected mess, checks
active mess/hostel state and finds the published menu day within its effective
interval. Every item must match that day and requested period. Revision, food,
portion, unit, name, calories, estimated flag and source come from trusted database
relations. Nothing supplied by the client becomes authoritative nutrition.

## 8–12. Completeness, portions and arithmetic

COMPLETE: every item has usable calories. PARTIAL: known and unknown items coexist.
UNAVAILABLE: no item has known calories. Partial logging succeeds; knownCalories is
explicitly a known-only subtotal, accompanied by missingNutritionItemCount.
280 + 210 + unknown therefore yields "490.00", PARTIAL and one missing item.

Known zero is "0.00"; unknown remains null. An all-unknown meal has null knownCalories,
not zero. A no-log day separately reports hasLogs false, mealCount zero and null
knownCalories; this does not claim zero consumption.

V1 logs exactly one configured portion per distinct selected item. It stores serving
quantity 1.000 and the revision's portion quantity/unit. No arbitrary multiplier,
free-form portion estimation or conversion is accepted. New keys permit genuine
repeated consumption; no user/date/food uniqueness blocks it.

The pure domain uses bigint hundredths of kcal. Trusted two-decimal revisions are
preserved exactly; no intermediate/final rounding is needed for addition. DTO kcal
values are two-decimal strings and portion quantities three-decimal strings, avoiding
binary floating-point re-aggregation or incompatible frontend rounding.

## 13–14. Snapshot fields and mandatory history proof

MealRecord stores owner, period, UTC occurrence, stable local date/timezone and creation
timestamps. MealRecordItem stores MenuItem/revision references, item-name snapshot,
portion description/unit/quantity, serving quantity, nullable per-portion and final
kcal snapshots, estimated flag and provenance source. The immutable revision retains
source-updated metadata. Safe responses exclude owner IDs, revision metadata and
admin notes. Existing database triggers prevent snapshot updates.

**PASS:** a student logs Revision A at 125 kcal; an administrator creates Revision B
at 250 kcal, food is renamed and the menu archived. GET meal detail/history remains
"125.00" and daily intake still aggregates "125.00". No current nutrition lookup
rewrites the old record. Existing Phase 5 historical-integrity tests also pass.

## 15–18. Mess, publication, archival and backdating

New logs must use the currently selected active mess under an active hostel. Foreign
mess, wrong day/period, mixed, absent, draft and archived item selections are rejected
with a safe conflict. Eligibility matches the Phase 5 student published-menu model.
Inactive foods already referenced by a published immutable menu remain usable,
consistent with Phase 5; inactive hostel/mess prevents new logging.

Archived menus cannot be used for new logs, including historical correction. Their
existing logged meals remain readable and contribute unchanged to daily intake.
No archived student-menu route was added.

Allowed dates are today through seven calendar days earlier in the mess timezone.
The occurrence instant must match that local date and cannot be in the future.
The seven-day window is an explicit modest product policy; history reads are not
restricted to it. No missing or invalid date is silently replaced.

## 19–20. Idempotency, transactions and concurrency

POST requires a 16–128-character ASCII letter/digit/hyphen/underscore key. Scope is
actor + meal.create + key. SHA-256 fingerprints cover date, occurrence, period and
sorted selected IDs. Reordered identical selections replay the original result.
Different input returns IDEMPOTENCY_CONFLICT; other actors cannot replay the receipt.
A retry returns the original owned meal even if selection/menu eligibility changed.

The existing 24-hour replay policy applies. Expired keys remain reserved and return
IDEMPOTENCY_EXPIRED. A deleted original returns IDEMPOTENCY_RESULT_DELETED and cannot
be resurrected. Receipts retain IDs/fingerprints, not private response bodies. A new
key is needed for an intentional replacement or repeated consumption.

One transaction creates the parent, every snapshot item and the COMPLETED receipt.
Failure rolls all of them back. The User lock serializes same-actor requests with
selection/security changes; shared Hostel/Mess/MenuVersion locks serialize menu
archival and deactivation with logging. Status is rechecked under the menu lock.
The transaction uses the same lock order as Phase 5. No distributed lock is added.

If revocation wins the user lock, the mutation fails. If the logging transaction
wins, it may commit first; subsequent requests fail after revocation. New nutrition
revisions do not change an already selected immutable revision. Race tests pass for
identical retries, archive, selection changes, new revisions and revocation.

## 21–24. Ownership, CSRF, dates and daily aggregation

Every read/write, including intake and deletion, is owner-scoped and revalidates
STUDENT, ACTIVE state, session expiry and revocation. ADMIN has no meal-data override.
Strict contracts reject mass assignment. POST and DELETE require exact allowed
Origin, JSON, X-HostelFit-Request and session-bound CSRF. DELETE is included in
credentialed exact-origin CORS; existing controls remain intact.

Meal localDate is the menu date in the mess operational IANA timezone. occurredAt is
UTC. The stored local date/timezone never follows subsequent profile/selection
changes. Existing PostgreSQL triggers verify consistency. Daily reads group stored
localDate, including records from different historical mess timezones bearing that
date; they do not re-bucket using the current profile or imply one UTC-day interval.

Daily intake uses owner-scoped NUMERIC sums and counts over MealRecordItem snapshots,
plus meal count. Completeness propagates from all logged items. Deleted meals are
excluded. No current menu values, calorie target, workout expenditure, balance
algorithm, DailySummary table or materialized cache participates.

History spans at most 31 inclusive dates, defaults to 20 meals/page and caps at 100.
It orders occurredAt descending then UUID descending. Cursors encode that pair and
survive anchor deletion; queries remain owner-scoped. Pagination follows live data
semantics. Request bodies retain the 16 KiB cap and global 100/minute/IP throttle.

## 25–27. Contracts, services, domain and migration

Added strict contracts: mealCreateRequestSchema, mealResponseSchema,
mealItemResponseSchema, mealListQuerySchema, mealListResponseSchema,
dailyIntakeQuerySchema and dailyIntakeResponseSchema, plus ID/key validation.
DELETE reuses the strict empty-body contract and returns 204.

MealService covers logging, history, deletion and daily intake behind thin routes.
Pure domain functions calculateMealIntake, intakeSummary, calorieCents,
calorieDecimal, mealLocalDate and mealDateAllowed have no Prisma/Fastify/React/Next
runtime dependency. Existing packages and security infrastructure are reused.

**No migration required.** Existing MealRecord, immutable MealRecordItem and
IdempotencyRecord fields/constraints express the feature. Completeness and totals
are derived rather than duplicated. All five existing migrations are current,
Prisma generation/validation succeeded and schema drift is absent. Development seed
succeeds with disabled synthetic users. The three guarded suite databases each
reconstruct all migrations and seed twice, then remove only their own marked database.

## 28–30. Tests and security review

Phase 6 adds **117 tests**: 22 pure domain tests and 95 real PostgreSQL integration
and security tests. Existing tests and integrity triggers were preserved.

| Suite                                    | Passing |
| ---------------------------------------- | ------: |
| Existing unit/policy/domain              |     121 |
| Phase 6 exact intake/date domain         |      22 |
| Existing Phase 2 persistence             |      53 |
| Existing Phase 3 authentication/security |      48 |
| Existing real Chromium authentication    |       1 |
| Existing Phase 4 profile/goal            |      99 |
| Existing Phase 5 menu integration        |     101 |
| Phase 6 meal integration/security        |      95 |
| Existing student/admin browser tests     |       6 |
| Total                                    |     546 |

Coverage includes all four periods, trusted/null/zero/partial calculations, snapshots,
Revision A/B history, selected-mess/menu consistency, backdating, replay and rollback,
owner isolation, ADMIN denial, disabled/revoked/expired sessions, pagination/filtering,
deletion effects, timezone stability, CSRF/CORS, payload bounds, sanitized errors,
private logging and concurrent mutations.

The review found and fixed a Prisma nested-write issue: child userId must inherit
through the composite parent relation rather than be supplied again in nested input.
The expiry test fixture was corrected to preserve the session lifetime constraint.
Malformed cursor UUIDs are rejected before database access. No unresolved HIGH or
CRITICAL findings were identified in this scoped review; this is not a claim of an
independent penetration test. API errors/logs never expose the debug failure details.

## 31. Validation gates

| Command / verification                | Result                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------- |
| pnpm format:check                     | PASS                                                                       |
| pnpm lint                             | PASS                                                                       |
| pnpm typecheck                        | PASS                                                                       |
| pnpm test                             | PASS: 143 unit + 201 existing database/security + 101 menu + 95 meal = 540 |
| pnpm build                            | PASS: API, student web, admin web and shared packages                      |
| pnpm test:e2e                         | PASS: 6 browser tests                                                      |
| pnpm db:validate                      | PASS                                                                       |
| pnpm db:status                        | PASS: five migrations current                                              |
| pnpm db:smoke                         | PASS                                                                       |
| pnpm db:seed                          | PASS: synthetic seed, disabled identities                                  |
| pnpm audit --json                     | PASS: zero advisories at every severity                                    |
| Prisma migrate diff                   | PASS: no difference detected                                               |
| Fresh reconstruction + repeated seed  | PASS in all three marked suite databases                                   |
| pnpm why expo / pnpm why react-native | No dependency chains                                                       |
| PostgreSQL container                  | Healthy                                                                    |

## 32–39. Limitations, deferred work and stop condition

- Only one configured portion per selected item is supported; quantity scaling and
  free-form food entry remain deferred. Repeated consumption uses separate new-key logs.
- Archived-menu creation is unsupported, and backdating is limited to seven local
  days. Old saved meals remain readable. Correction is delete/re-log, not atomic.
- Nutrition is administrator-sourced and may be estimated or unavailable. Known-only
  totals do not establish complete intake when data or unlogged consumption is missing.
- Receipt cleanup, automatic correction, bulk operations and polished frontend are
  deferred. Existing production deployment/retention/backup/shared-throttling needs
  remain; no production rollout or PostgreSQL row-level security is claimed.
- **ADMIN still cannot access private student meal data.**
- **Workout logging and calorie expenditure have NOT been implemented.**
- **Daily calorie balance and progress analytics have NOT been implemented.**
- **No polished frontend has been built.** Both existing Next.js websites still build.
- **No native/mobile infrastructure was introduced.** React/React DOM remain for Next.js;
  apps/api, apps/admin and apps/web remain the application architecture.
- **Phase 7 HAS NOT started.** Later workout/expenditure work remains deferred.

No existing changes were reverted, unrelated output files altered, global pnpm store
modified or destructive development reset performed. Git still reports the existing
untracked foundation; this report does not imply a committed release.

See [meal architecture](../architecture/meal-logging.md), [API](../api/API.md),
[data model](../architecture/data-model.md), [traceability](../architecture/TRACEABILITY.md)
and [security](../security/SECURITY.md).
