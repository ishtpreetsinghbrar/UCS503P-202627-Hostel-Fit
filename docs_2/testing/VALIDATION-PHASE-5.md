# Phase 5 final validation report

Date: 2026-09-09. Phase 5 is complete. Phase 6 has not started.
The prior report is preserved in [VALIDATION-PHASE-4.md](VALIDATION-PHASE-4.md).

This report records the completed implementation and validation run. The resumed
closeout inspected the current repository and documentation, confirmed the temporary
smoke server is stopped and PostgreSQL remains healthy, and checked final document
formatting. It did not repeat the implementation or claim a new full test run.
Local environment: Windows, Node 24.18.0, pnpm 11.19.0, Prisma 7.10.0 and Docker
PostgreSQL 17.11. Remote GitHub Actions execution is not claimed.

## 1–5. Student discovery, selection, menu reads and unavailable nutrition

All routes below use `/api/v1` and require an authenticated STUDENT.

| Method | Path                | Behavior                                                                            |
| ------ | ------------------- | ----------------------------------------------------------------------------------- |
| GET    | /hostels            | Paginated active hostel discovery                                                   |
| GET    | /hostels/:id/messes | Paginated active mess discovery within an active hostel                             |
| GET    | /mess-selection     | Current selection and availability                                                  |
| PUT    | /mess-selection     | Select an active mess under an active hostel                                        |
| GET    | /messes/:id/menu    | Published menu for optional YYYY-MM-DD date; defaults to today in the mess timezone |

Selection accepts only messId and derives the owner from the live session. It
upserts only currentMessId, preserving profile fields and private history. Repeating
a selection is naturally idempotent; serialized valid changes leave the last
selection current. Later deactivation retains the selection but reports available
false. No selection-history table is added. Menu discovery does not require changing
the current selection.

Student menu responses contain all four periods: BREAKFAST, LUNCH, DINNER and SNACK.
Absent periods are empty arrays. Items use the published revision's name, portion,
quantity/unit, nullable caloriesKcal, KCAL energy unit, estimated flag, provenance
and source-updated time. NULL is UNAVAILABLE; genuine zero is AVAILABLE. Missing
nutrition is never replaced with zero or guessed. Revision IDs, administrative
notes, edit tokens, audit actors and draft details are excluded.

## 6–10. Administrator catalogue, revisions and authoring endpoints

All routes below use `/api/v1/admin` and require an authenticated ADMIN.

| Area                | Methods and paths                                     |
| ------------------- | ----------------------------------------------------- |
| Hostels             | GET/POST /hostels; PATCH /hostels/:id                 |
| Messes              | GET/POST /messes; PATCH /messes/:id                   |
| Food catalogue      | GET/POST /foods; PATCH /foods/:id                     |
| Nutrition revisions | GET/POST /foods/:id/nutrition-revisions               |
| Menu versions       | GET/POST /menu-versions; GET/PATCH /menu-versions/:id |
| Menu days           | GET/POST /menu-versions/:id/days                      |
| Menu items          | GET/POST /menu-days/:id/items; PATCH /menu-items/:id  |
| Publication         | POST /menu-versions/:id/publish                       |
| Archival            | POST /menu-versions/:id/archive                       |
| Audit reads         | GET /audit-events                                     |

Catalogue edits permit name and active state. Codes, mess hostel association and
operational timezone are stable through this API. Nutrition revisions are appended
with server-assigned revision numbers and include a name snapshot, portion,
quantity/unit, nullable kcal, estimated flag, required source and optional source
time/notes. No endpoint overwrites a revision or retrieves external nutrition.

Menu version numbers are server-assigned per mess. Only drafts can change title,
inclusive date interval, days or items. Days must fit the interval; range edits
cannot exclude existing days. Items reference one nutrition revision, which already
identifies its food, and have a constrained meal period and position. Parent
reassignment, client publication state and arbitrary fields are rejected.

## 11–13. Publication, archive and immutability

Publication requires a current draft, active hostel/mess, at least one scheduled
day, at least one item per scheduled day and no overlapping published effective
interval for the mess. It does not require every day or all four periods to be
populated, or enforce exactly fourteen days. PostgreSQL exclusion and lifecycle
constraints provide independent protection. Publication, audit and idempotency
receipt commit together or roll back together.

Lifecycle is DRAFT → PUBLISHED → ARCHIVED. Published content and its child rows
cannot be edited. Nutrition revisions are immutable independently of menu status.
Only a published version can be archived, including after mess deactivation.

**Deliberate limitation:** archived menus remain visible to ADMIN through metadata,
day and item reads, but are hidden from student reads, including historical dates.
Absent, draft and archived student menu reads share MENU_NOT_PUBLISHED.

**Deliberate limitation:** correcting a published menu requires a new draft version
and separate archive and publish transactions. Each transition is atomic, but the
cross-version replacement is not. A visibility gap is possible; if new publication
fails, the old version remains archived. This preserves history and is accepted for
Phase 5. A combined atomic replacement operation is not implemented.

## 14. Optimistic concurrency

Admin responses expose an editToken containing a quoted ISO updatedAt timestamp.
If-Match is required for catalogue/menu edits, revision creation, day/item writes,
publication and archive. Nutrition creation uses the food token; child menu writes
use the parent menu token. Missing/malformed tokens return 428 EDIT_TOKEN_REQUIRED;
stale tokens return 409 STALE_UPDATE.

Successful edits advance updatedAt by at least one millisecond under a row lock.
Day/item changes advance the parent menu token, so publication detects intervening
child edits. Historical version numbers are distinct from concurrency tokens.

## 15. Idempotency

Publish/archive require a 16–128-character Idempotency-Key. Actor, operation and key
are unique together. A SHA-256 fingerprint covers menu ID, transition and If-Match;
request bodies must be empty JSON objects. An identical retry returns the original
menuId/status receipt without repeating the write or audit. The receipt describes
that operation, not necessarily the menu's current state after later transitions.

Different fingerprints return IDEMPOTENCY_CONFLICT. Replay expires after 24 hours;
expired keys return IDEMPOTENCY_EXPIRED and remain reserved. There is no automatic
receipt deletion or unsafe reprocessing. Live authorization precedes replay. Other
draft creates are not automatically replayable; clients must reconcile uncertain
results. No HTTP-wide idempotency middleware was introduced.

## 16. Audit events

Every implemented administrative mutation creates an append-only AdminAuditEvent
in the same transaction. Typed actions cover creation, update, publication, archive
and nutrition revision; targets cover HOSTEL, MESS, FOOD, MENU and NUTRITION.
Server-selected reason codes distinguish operations. Events contain actor, target,
action, request ID and timestamp, not request bodies, notes, credentials or private
student records. Replay creates no duplicate event. Reads are bounded and support
target filtering. Audit mutation/deletion is blocked and actor deletion restricted.

## 17–19. Dates, historical nutrition and deletion

Menu dates are PostgreSQL DATE values returned unchanged as YYYY-MM-DD. UTC midnight
is only Prisma's DATE transport representation. The default date uses the mess's
IANA timezone, not the student's timezone. Mess timezone is fixed at creation
through this API. Audit/event instants remain UTC; existing private event
local-date/timezone snapshots are unchanged.

Menu items point to immutable FoodNutritionRevision rows. Student reads use that
specific revision, never the latest revision or mutable catalogue name. The real
PostgreSQL historical-integrity test publishes Revision A at 125 kcal, adds Revision
B at 250 kcal and proves both the published A response and a stored meal snapshot
remain 125 kcal. It also verifies archival and attempted destructive deletion do
not erase the historical fixture. Meal fixtures are test-only persistence setup,
not an implemented meal-logging feature.

No DELETE endpoints exist. Catalogue deactivation and menu archive preserve history.
Published menu deletion is blocked by triggers; restrictive references protect food
and nutrition history. No new cascade was added. Existing draft references to a
subsequently inactive food remain traceable and may still be published, while new
references/revisions are blocked. Hostel/mess deactivation hides student discovery
and reads without deleting student records.

## 20–21. Contracts, services and domain rules

packages/contracts/src/menu.ts adds strict request/query/response contracts for
hostel/mess discovery and creation/update, selection, food creation/update, nutrition
revisions, menu versions/days/items, transitions, audit pagination and safe student
menu DTOs. Unknown fields and mutation query parameters are rejected. Shared exports
make these contracts available without exposing Prisma models.

MenuService implements live authorization, owner-derived selection, catalogue and
revision persistence, draft authoring, publication/archive, optimistic concurrency,
idempotent transition receipts and transactional audits. Thin routes apply guards
and contracts. packages/domain/src/menu.ts provides pure date validation, allowed
lifecycle transitions, meal-period definitions and nutrition availability. No meal
calorie aggregation or new expenditure/progress algorithm was added.

## 22. Migration and database verification

Applied migration: **20260909000200_menu_catalogue_lifecycle**.
It adds active BOOLEAN NOT NULL DEFAULT true to Hostel, Mess and FoodItem, and FOOD
to AdminTargetType. Existing tables, timestamps, indexes, ownership, numeric checks,
uniqueness, foreign keys, exclusion and immutability constraints are preserved.
No new table or speculative index set was needed.

All five migrations are current. Prisma client generation and schema validation
passed; migrate diff reported No difference detected. Development seed succeeded
with disabled synthetic users and explicitly synthetic nutrition. Both integration
suite groups reconstructed separate marked local PostgreSQL databases, applied all
migrations and seeded twice. Cleanup removes only each harness-owned database.
No SQLite substitution, db push or development database reset was used.

## 23. Security controls

Server-enforced STUDENT/ADMIN guards and transaction-level session revalidation
check account state, role, expiry and revocation under the existing user lock.
Selection ownership cannot be supplied by clients. ADMIN remains menu administration
and has no implicit access to private profiles, goals, targets, meals or workouts.

POST/PATCH/PUT require an allowed Origin, JSON, X-HostelFit-Request and session-bound
CSRF. CORS adds PUT, If-Match and Idempotency-Key while retaining exact origins and
credential rules. Strict allowlists prevent mass assignment. SQL values are
parameterized; internal lock table names are fixed allowlisted identifiers. Safe
DTOs/errors and existing log redaction avoid bodies, secrets and private notes.
Existing body limits, throttling, authentication and guarded local database workflow
remain intact. Collections default to 50 and cap at 100, using UUID keyset cursors.
Operational bounds are 366 scheduled days/version and 100 items/period/day.

## 24–25. Tests added and totals

Phase 5 adds **121 tests**: 20 pure domain tests and 101 menu PostgreSQL integration
tests. Coverage includes catalogue scoping, selection ownership, all periods,
NULL/zero nutrition, strict contracts, CSRF/roles/live sessions, concurrency,
publication overlap and rollback, idempotent replay/conflicts, immutable history,
archive visibility, deactivation, audits and historical meal-snapshot preservation.

| Suite                                         | Passing |
| --------------------------------------------- | ------: |
| Existing unit/policy/domain tests             |     101 |
| New menu domain tests                         |      20 |
| Existing persistence tests                    |      53 |
| Existing authentication/security tests        |      48 |
| Existing real Chromium authentication test    |       1 |
| Existing profile/goal/target PostgreSQL tests |      99 |
| New menu PostgreSQL tests                     |     101 |
| Student/admin Playwright tests                |       6 |
| Total                                         |     429 |

The database harness isolates menu fixtures in a second marked database because
append-only audits intentionally prevent ordinary actor cleanup. Existing tests and
seed-count assertions were preserved; no integrity triggers were disabled.

## 26. Validation results

These are the completed Phase 5 run's results. The resumed closeout only rechecks
formatting and runtime cleanup, because functionality has not changed.

| Command / verification                            | Result                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------ |
| pnpm format:check                                 | PASS; final documentation checked again during closeout                  |
| pnpm lint                                         | PASS                                                                     |
| pnpm typecheck                                    | PASS                                                                     |
| pnpm test                                         | PASS: 121 unit + 201 existing PostgreSQL/security + 101 menu tests = 423 |
| pnpm build                                        | PASS: API, student web, admin web and shared packages                    |
| pnpm test:e2e                                     | PASS: 6 browser tests; overall total 429                                 |
| pnpm db:validate                                  | PASS                                                                     |
| pnpm db:status                                    | PASS: five migrations current                                            |
| pnpm db:smoke                                     | PASS: PostgreSQL reachable                                               |
| pnpm audit --json                                 | PASS: zero advisories at every severity                                  |
| pnpm db:seed                                      | PASS: synthetic development seed                                         |
| Prisma migrate diff                               | PASS: no schema drift                                                    |
| Fresh PostgreSQL reconstruction and repeated seed | PASS for both isolated suite groups                                      |
| pnpm why expo / pnpm why react-native             | No dependency chains                                                     |
| Built API smoke                                   | Health 200; protected hostel read with invalid session 401               |

On closeout, hostelfit-postgres-1 remains healthy. The temporary API smoke process
31424 is stopped and no listener remains on port 3101. No unrelated process was
terminated or configured application port changed.

## 27–33. Limitations, deferred work and stop condition

- Archived menus are visible to ADMIN but hidden from student reads, including
  historical dates. This is intentional for current scope.
- Published-menu correction uses separate archive and publish transactions, with a
  possible visibility gap; there is no cross-version atomic correction transaction.
- Nutrition provenance is a trusted administrator assertion, not independently
  verified nutrition. No external ingestion or automatic verification is provided.
- Other draft creates lack automatic idempotent replay. Receipt retention jobs,
  bulk editing, deletion and combined correction workflows are not implemented.
- UUID pagination is stable identifier order, not alphabetical/chronological order,
  and follows live data semantics. ADMIN is not yet scoped to a specific hostel.
- Existing production operational requirements remain: TLS, least-privilege database
  roles, backups, monitoring, retention and shared throttling before multiple replicas.
  No PostgreSQL row-level security or production deployment is claimed.
- Phase 6 meal logging, trusted snapshot creation through application services and
  intake calculations remain deferred. Workout logging, daily balance and progress
  functionality also remain future work. Test fixtures do not implement these APIs.
- **ADMIN still does not imply private student-data access.**
- **Meal logging has NOT been implemented.**
- **No polished frontend has been built.** Existing student/admin websites still build.
- **No mobile/native infrastructure, Expo or React Native was introduced.** React and
  React DOM remain for Next.js. The architecture remains apps/api, apps/admin, apps/web.
- **Phase 6 HAS NOT started.** No functionality changed during resumed closeout.

Git retains the pre-existing untracked foundation; this is not a committed release.
Unrelated output files were preserved. No revert, global pnpm-store operation or
unrelated implementation work was performed.

See [menu architecture](../architecture/menu-management.md),
[API documentation](../api/API.md), [data model](../architecture/data-model.md),
[traceability](../architecture/TRACEABILITY.md) and [test workflow](TESTING.md).
