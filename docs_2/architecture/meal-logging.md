# Student meal logging and calorie intake

Phase 6 implements DFD 3.0, Log Meals & Calculate Calorie Intake, using the existing
PostgreSQL MealRecord, MealRecordItem and IdempotencyRecord schema. No migration,
stored daily summary, workout service, balance calculation or product UI is added.

## DFD 3.1–3.5

| Process                       | Implementation                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 3.1 Select Logged Meals       | Strict date, occurredAt, mealPeriod and menuItemIds contract; authenticated STUDENT identity               |
| 3.2 Retrieve Menu & Nutrition | Selected active mess/hostel; published dated menu; period/ID validation; immutable trusted revision lookup |
| 3.3 Calculate Calories        | Pure domain exact decimal aggregation of one configured portion per item                                   |
| 3.4 Aggregate Daily Intake    | Owner-scoped sums/counts over saved snapshots, never current menus                                         |
| 3.5 Save Meal Record & Intake | Atomic parent, all snapshot items and actor-scoped idempotency receipt                                     |

## API and accepted input

All routes require an ACTIVE STUDENT with a live session:

- POST /api/v1/meals
- GET /api/v1/meals?from=YYYY-MM-DD&to=YYYY-MM-DD
- GET /api/v1/meals/:id
- DELETE /api/v1/meals/:id
- GET /api/v1/meals/daily-intake?date=YYYY-MM-DD

Creation accepts exactly date, occurredAt (UTC ISO with milliseconds and Z),
mealPeriod and menuItemIds (1–100 distinct UUIDs). The client must supply the real
occurrence instant rather than relying on invented breakfast/lunch timestamps.
No owner, calorie, name, source, revision, quantity, role or snapshot field is accepted.
Invalid selection sets are rejected together; no item is silently dropped or fixed.

Every selected ID must belong to the requested period and date of the selected
mess's currently PUBLISHED menu. Active hostel and mess are required. The lookup
uses the same effective interval and day-capacity rules as student menu reads.
Unknown, mismatched, cross-mess, draft and archived selections return a safe
MENU_ITEM_MISMATCH without exposing hidden menu details. Inactive food catalogue
entries do not invalidate an existing published immutable revision, matching Phase 5.

## Portions, arithmetic and missing nutrition

V1 logs exactly one configured revision portion for each selected item, storing
quantity 1.000. No free-form multiplier or gram conversion is accepted. The stored
portion description, quantity and unit describe that configured serving. Distinct
requests with new keys allow repeated consumption, including another serving of the
same food; a retry key suppresses network duplicates only.

The domain operates on bigint hundredths of kcal. Revision values already have at
most two decimal places and are preserved exactly; addition performs no rounding.
API calorie values are fixed two-decimal **strings**, avoiding a second binary
floating-point calculation or frontend rounding policy. Portion quantities are
three-decimal strings. There is no calorie-target comparison.

COMPLETE means every logged item has calories. PARTIAL means both known and unknown
items exist. UNAVAILABLE means none has calories. knownCalories is the sum of known
values only, or null if no item has a known value. PARTIAL is a successful log, not
an HTTP failure. Example: 280 + 210 + unknown yields knownCalories "490.00", PARTIAL,
missingNutritionItemCount 1. Known zero remains "0.00"; unknown remains null.

Daily responses include localDate, energyUnit KCAL, hasLogs, mealCount,
loggedItemCount, missingNutritionItemCount, calculationStatus and knownCalories.
No-log days have hasLogs false, mealCount 0 and knownCalories null. A genuinely
known-zero logged day has hasLogs true and knownCalories "0.00". Legacy empty meal
rows, if present, remain distinguishable by mealCount; this API never creates them.

## Trusted snapshots and lifecycle

Only database-loaded nutrition is authoritative. Each snapshot retains immutable
MenuItem and FoodNutritionRevision references; revision name, portion description,
portion unit/quantity; serving quantity; nullable per-portion and final kcal;
estimated flag; and source. The referenced immutable revision retains detailed
source timestamps. Safe DTOs omit internal owner/revision IDs and admin notes.

Food rename, a new nutrition revision, menu archival and current profile changes
cannot alter saved item values. The mandatory integration test logs Revision A at
125 kcal, creates B at 250 through the admin service, renames the food and archives
the menu, then verifies history and daily intake still return "125.00".

No snapshots can be patched. Owner-only hard deletion removes the meal and cascades
only its items. Menus/revisions remain intact. DELETE requires an empty JSON body
and returns 204 for owned, missing or foreign IDs, preserving safe repeatability
without disclosing another student's record. Future daily reads exclude the meal.
GET of missing or foreign meals returns the same MEAL_NOT_FOUND.

Correction means delete then create with a new key. It is not an atomic replacement;
a failed re-log leaves the original deleted. Archived-menu creation is unsupported
in v1, including corrections to meals whose menus have since been archived. Users
must account for eligibility and the backdating limit before deleting to correct.
Existing meals remain readable after archival/deactivation. No archived student menu
route or unrestricted nutrition lookup was introduced.

## Timezone and backdating

The request date is the mess-operational calendar date, not the current profile's
calendar. occurredAt must map to that date in the mess's IANA timezone and must not
be in the future. Accepted dates are today through seven calendar days earlier in
that timezone. This modest v1 correction window is a product policy, not a medical
threshold; historical reads have no seven-day restriction.

The meal stores occurredAt UTC, the supplied validated localDate, and the mess
timezone. Existing PostgreSQL triggers enforce instant/date/timezone consistency.
Changing a profile timezone or selected mess does not regroup old records. Daily
aggregation groups the stored localDate; meals logged in different mess timezones
but bearing the same local date contribute to that date. No silent rebucketing or
claim that such a day is one uniform UTC interval is made.

History requires from/to dates spanning at most 31 inclusive calendar dates, with
an optional mealPeriod. Pages default to 20 and cap at 100 records. Ordering is
occurredAt descending then UUID descending; cursors carry that pair and are
URL-encoded. They are traversal positions, not authorization credentials. All queries
remain owner-scoped and cursors continue after deletion of their anchor row.
Concurrent inserts follow live pagination semantics. Each newly created meal has
at most 100 items; no unlimited history endpoint is provided.

## Transactions, concurrency and idempotency

All meal operations use the same User FOR UPDATE lock as session security and mess
selection, then revalidate the live session, ACTIVE state and STUDENT role. If a
revocation wins that lock, logging fails; if logging wins, it may commit before the
revocation, after which new requests fail. No already-authorized in-flight rollback
promise is made. Daily count/sum reads are coherent with application writes under
that user lock.

Creation additionally locks Hostel and Mess FOR SHARE, then the selected MenuVersion
FOR SHARE, following the existing menu lock ordering. It rechecks published status
under the menu lock. Archive/deactivation either precedes lookup and rejects it or
waits for the coherent snapshot transaction to finish. New immutable revisions and
catalogue renames cannot change a selected revision. No distributed locks are used.

Creation requires a 16–128 ASCII letter/digit/hyphen/underscore key. The receipt scope
is actor + meal.create + key. SHA-256 fingerprints include the explicit date,
occurrence instant, period and sorted item IDs; ordering a selection differently is
the same request. The selected mess is resolved only for a new operation: retries
return the original meal even after selection or menu eligibility changes.

Parent, nested items and COMPLETED MEAL receipt commit in one transaction. The user
lock plus database uniqueness prevents duplicate concurrent creates. A changed
payload yields IDEMPOTENCY_CONFLICT. The existing 24-hour retention semantics apply:
expired keys return IDEMPOTENCY_EXPIRED and stay reserved. No cleanup job exists.
If an original meal was deleted, replay returns IDEMPOTENCY_RESULT_DELETED and never
resurrects it or creates a second meal. Receipts store IDs/fingerprints, not retained
private response bodies. Another actor cannot replay the first actor's result.

## Security and resource review

Every route is STUDENT-only; ADMIN has no private meal access. Mutations require
exact allowed Origin, JSON, X-HostelFit-Request and session-bound CSRF. DELETE is
added to existing credentialed exact-origin CORS. No existing protections are relaxed.
Input is mapped field by field; no untrusted object is spread into Prisma data.

Requests retain the 16 KiB body limit, 100 requests/minute/IP throttle and transaction
timeout. Selection and pagination have explicit bounds. Daily aggregation uses
PostgreSQL NUMERIC sums/counts, not unbounded transfer of item rows. Existing indexes
(userId, localDate), (userId, occurredAt) and item/owner relations support access.
A large legacy per-meal import is outside this API's bounded authoring model.

Logs contain request ID and safe outcome only, never consumption bodies, item IDs,
raw credentials, CSRF tokens or private nutrition. Safe error envelopes omit SQL and
Prisma internals. Review coverage includes IDOR, mass assignment, calorie injection,
cross-mess/hidden menus, retries, stale sessions, malformed cursors, Origin/CSRF/CORS,
resource limits, deletion scope and snapshot immutability.

## Verification and deferred work

Pure tests live in packages/domain/src/meals.test.ts and PostgreSQL API/concurrency
tests in apps/api/test/meals.db.test.ts. The guarded harness gives baseline, menu
and meal suites separate freshly migrated, twice-seeded marked local databases;
it drops only its own database and retains any failed suite exit status. No
SQLite, db push, trigger disabling or production-like database reset is used.

No new migration is needed: completeness/totals are derived from existing nullable
snapshots; quantity, references, history guards, owner indexes and cascade behavior
already exist. No DailySummary table or cached total is added.

Quantity scaling, atomic correction, archived-menu re-logging, automated receipt
retention and polished UI remain deferred. Phase 7 has not started. Workout logging,
expenditure, daily calorie balance and progress analytics are not implemented.
