# Hostel, mess and pre-loaded menu management

Phase 5 implements DFD 2.0: Select Hostel/Mess, View Pre-loaded Mess Menu and Manage
Mess Menu. No meal logging, intake aggregation, workouts, progress or product UI
is implemented. Students discover a hostel, its messes and a dated published menu;
there is no external food search or internet nutrition ingestion.

## Persistence and lifecycle

Hostel 1:N Mess; each Mess has an immutable hostel association and operational IANA
timezone through this API. Codes are stable identifiers; administrators can change
names and deactivate/reactivate catalogue entries. FoodItem is reusable across
menus and has 1:N immutable FoodNutritionRevision records. A revision contains its
own display-name snapshot, portion, quantity/unit, nullable kcal, estimated flag,
provenance, optional source-updated timestamp and private administrative notes.

The only schema additions are active booleans on Hostel, Mess and FoodItem, default
true, plus FOOD in AdminTargetType. Migration: `20260909000200_menu_catalogue_lifecycle`.
Existing timestamps support optimistic concurrency, so no row-version column or
extra history table is needed. Existing FK, uniqueness, exclusion, numeric and
immutability constraints are preserved. The existing synthetic seed is unchanged.

```mermaid
flowchart LR
  Hostel --> Mess
  Mess --> Version[MenuVersion]
  Version --> Day[MenuDay: date only]
  Day --> Item[MenuItem: period and position]
  Item --> Revision[Immutable FoodNutritionRevision]
  Food[Reusable FoodItem] --> Revision
  Draft[DRAFT] --> Published[PUBLISHED]
  Published --> Archived[ARCHIVED]
```

MenuVersion has server-allocated sequential version numbers per mess and an
inclusive date interval of arbitrary length. Dates need not all be populated;
publication requires at least one day and at least one item in every scheduled
day. No exactly-fourteen-day assumption exists. Meal periods are BREAKFAST, LUNCH,
DINNER and SNACK; missing periods return empty arrays. A day cannot be outside its
version's interval. A revision identifies its food; requests do not supply a
second potentially inconsistent food ID.

## Draft authoring, publication and corrections

Only DRAFT menus can change title, date range, days or items. Changing a range
cannot exclude an existing day. Item updates can change period, position and
nutrition revision; parent menu/day reassignment is prohibited. Database uniqueness
rejects duplicate day dates, period/position collisions and repeated revision
within the same day/period. Nutrition revisions are always appended, never edited.

Publication locks and verifies the active hostel/mess and current draft, nonempty
days and nonoverlap with existing published effective intervals. Foreign keys and
PostgreSQL triggers independently validate relationships and lifecycle. One
transaction updates status/timestamps, creates the audit event and records the
idempotency result. A failure rolls everything back. PostgreSQL's exclusion
constraint remains the final overlap authority.

Published content and revisions remain immutable. Archive is permitted only from
PUBLISHED, including when its mess has since been deactivated. Archived versions
are retained but hidden from student menu reads, even for historical dates. ADMIN
can inspect them through metadata/day/item APIs. Corrections require authoring a
new version, archiving the old published version and publishing the correction.
Those two transitions are separately atomic, so there can be a brief visibility
gap; there is no combined replacement operation in Phase 5. Old published items
remain linked to their original revisions. Future meal snapshots remain independent.

## Optimistic concurrency and locking

Admin metadata responses contain editToken, a quoted ISO updatedAt timestamp. Send
that exact value in If-Match when updating hostel/mess/food/menu, adding a nutrition
revision, editing a menu item, adding a day/item, publishing or archiving. Nutrition
creation uses the food token; all day/item mutations use the **parent menu** token.
The mutation response supplies the next token. Missing/malformed tokens return
428 EDIT_TOKEN_REQUIRED; old tokens return 409 STALE_UPDATE. Clients should reload
and review the conflicting change, not blindly retry with a newer token.

Under a row lock, every successful edit advances updatedAt by at least one
millisecond. This avoids lost updates when clocks or timestamps collide. The menu
version number identifies a historical version; it is not an edit counter.
Menu child writes also advance the parent token, making publication detect child
edits that occurred after an administrator loaded the draft.

Each operation first locks the authenticated User and revalidates its live
session/status/role. Catalogue/menu locks follow hostel → mess → menu → food where
needed. Student menu reads hold shared operational locks; admin menu writes lock
the mess to serialize publication/version allocation. Database child triggers
additionally lock menu rows against publication. No distributed lock or cache is
introduced. Same-user requests serialize just as in profile/auth security workflows.

## Idempotency and audits

Publish and archive require an Idempotency-Key of 16–128 ASCII letters, digits,
hyphens or underscores. Scope is actor plus operation (`menu.publish` or
`menu.archive`) plus key. A SHA-256 fingerprint covers target ID, transition and
If-Match token; the strictly empty JSON body has no additional authoritative data.
Same actor/key/context replays the original `{menuId,status}` receipt without
another mutation or audit event. It is an operation receipt, not the current menu
DTO: a publication replay can still say PUBLISHED after later archival.

Different context returns IDEMPOTENCY_CONFLICT. Receipts have a 24-hour replay
window. Expired keys return IDEMPOTENCY_EXPIRED and remain reserved; no automatic
cleanup or unsafe reprocessing is implemented. Authentication/role are checked
before replay. Other actors cannot read or reuse an actor's receipt. The user lock
and actor/operation/key unique constraint serialize competing identical requests.
Other draft creates are not automatically replayable: clients reload after an
uncertain result; uniqueness/edit tokens prevent common duplicate/stale writes.

Every implemented admin mutation writes an append-only AdminAuditEvent in the same
transaction: typed CREATE/UPDATE/PUBLISH/ARCHIVE/NUTRITION_REVISION plus HOSTEL,
MESS, FOOD, MENU or NUTRITION target. Server-selected reason codes identify the
operation. Only actor, target, action, request ID and time are recorded; request
bodies, nutrition notes, credentials and private student data are not copied.
ADMIN audit reads are bounded and may filter target type/ID. Audit actor deletion
remains restricted; no endpoint deletes or rewrites audit history.

## Student selection, privacy and menu DTO

GET/PUT mess-selection is STUDENT-only. PUT accepts only messId, validates an active
mess and active hostel, and upserts just currentMessId on the authenticated student's
profile. All other fields and historical records are preserved. Last serialized
valid selection wins; a repeated selection is naturally idempotent. No selection
history is required, so no table was added. A later deactivation retains selection
but GET marks available false. ADMIN cannot use selection as a private-profile read.

GET messes/:id/menu reads only the specified mess's PUBLISHED menu for the given
date. If date is omitted, today is derived from the mess timezone. No published
day returns 404 MENU_NOT_PUBLISHED with no distinction between absent/draft/archived.
All four periods appear, items sorted by position. Safe fields are item ID, food
ID, revision's display name, portion/unit/quantity, nullable kcal, KCAL energy unit,
estimated flag, source summary, source-updated time and nutritionStatus.

NULL means UNAVAILABLE and remains NULL. Actual zero is AVAILABLE. The API does not
invent nutrition or label an admin assertion as independently verified. Source
and estimated status are supplied by a trusted administrator and require review;
there is no automatic source verification, AI ingestion or 'verified' badge.
Revision IDs, draft state, private notes, edit tokens, admin actors and audits do
not enter student DTOs. Only the revision linked by the published MenuItem is read;
newer unpublished revisions and catalogue renames cannot change old menu contents.

Menu dates are PostgreSQL DATE values, serialized unchanged as YYYY-MM-DD. UTC
midnight is only the Prisma DATE transport representation, never converted through
the student timezone. Operational timezone is fixed at mess creation. Event/audit
timestamps remain UTC; Phase 2 event local-date/timezone history is unchanged.

## Bounds, performance, deletion and security

All collections use keyset pagination in ascending UUID order, a stable traversal
order rather than chronological or alphabetical ordering. Default page size 50,
maximum 100; nextCursor is the last returned ID. Changes between pages follow live
data semantics, not a transaction spanning requests. Catalogue codes are stable.
Use optional messId/status on menu lists and targetType/targetId on audit lists.
Existing primary keys, mess/status/start index, menu-day uniqueness and item
relationship indexes support these queries; no speculative index set was added.

One student read retrieves the day/items/revisions using nested Prisma relations,
not one API request or sequential query per item. The database fetch is capped at
401 items; more than 100 per period or 400 per day yields MENU_CAPACITY. Draft writes
allow at most 100 items per period and 366 scheduled days per version. Date intervals
can be longer/sparse. These are operational resource bounds, not nutrition rules
or fourteen-day restrictions. Admin authoring writes one bounded entity per request;
the existing 16 KiB body limit and global request throttle remain in effect.

No DELETE endpoints exist. Deactivation prevents new discovery/selection and new
food references/revisions; it does not delete existing published or draft references.
Existing draft references to subsequently deactivated foods remain traceable and
may still be published. Deactivation of a hostel/mess suppresses student reads.
Menu archival and food deactivation do not cascade into private meal records.
Published deletion remains blocked by triggers; food/revision history has restrictive
FKs. A test-only historical meal fixture verifies this without implementing Phase 6.

All student/admin routes enforce server role checks, live sessions and strict Zod
requests/DTOs. POST/PATCH/PUT additionally require allowed Origin, JSON,
X-HostelFit-Request and session-bound CSRF. CORS includes PUT, If-Match and
Idempotency-Key with the existing exact-origin credential policy. ADMIN is menu
administration, not a private student-data superuser. SQL values are parameterized,
errors are sanitized, and logs omit bodies, notes and credentials.

## Tests and operational safety

Pure menu rules are tested in packages/domain/src/menu.test.ts. Real PostgreSQL
workflows are tested in apps/api/test/menu.db.test.ts alongside unchanged Phase 2–4
regressions. The guarded harness uses a separate marked temporary database for
the menu suite because immutable audits intentionally prevent actor cleanup.
Each test uses distinct fixture IDs; the harness removes its entire marked database
after the suite. It does not disable integrity triggers or weaken old seed-count
assertions. Both database groups apply every migration and seed twice before tests.
No SQLite, db push, global pnpm-store pruning or development-data reset is used.
