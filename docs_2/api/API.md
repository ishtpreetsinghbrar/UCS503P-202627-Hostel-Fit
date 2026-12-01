# API v1

Implemented routes are liveness, authentication, private profiles/goals/targets,
student hostel/mess discovery and menu reads, and ADMIN menu/nutrition management.
Phase 6 implements student meal logging, historical snapshots and daily intake. Phase 7 implements workouts and logged expenditure. Daily balance and progress remain deferred.

## Shared request and response rules

Every response carries a server-generated x-request-id UUID, Cache-Control: no-store
and platform security headers. Body limit is 16 KiB. Client contracts are explicit
Zod DTOs in packages/contracts/src (auth, profile, menu, meals and workouts), never exported Prisma models.

All auth POST requests require:

- Origin matching an exact configured student/admin origin; missing Origin fails.
- Content-Type: application/json (optional charset=utf-8).
- X-HostelFit-Request: 1.
- Strict JSON body; unknown fields are rejected.

Authenticated mutations additionally require X-CSRF-Token from GET /auth/csrf for
the current session. Browser fetch uses credentials: include. CORS allows credentials
only for exact origins and approved methods/headers, never wildcard reflection.

Identity response: `{ "user": { "id": "<uuid>", "email": "<email>", "role": "STUDENT" } }`.
ADMIN is also a valid response role. No passwordHash, session IDs/hashes, credentials,
security metadata or private fitness fields appear. Success response: `{ "ok": true }`.
Passwords must contain 15–128 Unicode characters and at most 512 UTF-8 bytes; no trimming
or truncation. Email is trimmed, validated and normalized case-insensitively.

## Implemented endpoints

All paths below start with /api/v1.

| Method / path              | Authentication | CSRF                                                          | Strict request                  | Success and cookie behavior                                                                   |
| -------------------------- | -------------- | ------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------- |
| GET /health                | Public         | None                                                          | None                            | 200 `{status:"ok",version:"1.0.0",timestamp:"<UTC ISO>"}`; process liveness, not DB readiness |
| POST /auth/register        | Public         | Origin/JSON/custom header                                     | `{email,password}`              | 201 identity; ACTIVE STUDENT only; no cookie/session                                          |
| POST /auth/login           | Public         | Origin/JSON/custom header                                     | `{email,password}`              | 200 identity; always creates a fresh opaque session cookie                                    |
| GET /auth/session          | Required       | None                                                          | None                            | 200 identity from current database state                                                      |
| GET /auth/csrf             | Required       | None                                                          | None                            | 200 `{csrfToken:"<64 hex characters>"}` bound to current session                              |
| POST /auth/logout          | Optional       | Origin/JSON/custom header; token required if session is valid | `{}`                            | 200 success; revoke current session and clear cookie; invalid/absent cookie safely cleared    |
| POST /auth/logout-all      | Required       | Origin/JSON/custom header and session token                   | `{}`                            | 200 success; revoke all actor sessions including current; clear cookie                        |
| POST /auth/change-password | Required       | Origin/JSON/custom header and session token                   | `{currentPassword,newPassword}` | 200 success; atomically change password, revoke every session, clear cookie; login again      |

Cookie: production __Host-hostelfit_session; development hostelfit_session. HttpOnly,
Path=/, SameSite=Strict, host-only with no Domain; Secure in production. Server selects
Max-Age, default 86400 seconds, ADMIN capped at 28800. Logout clears the same cookie
scope. Raw credentials appear only in Set-Cookie/Cookie, never response JSON.

## Student profile, goals and estimates

All paths below start with /api/v1 and require a live STUDENT session; ADMIN is
denied. POST/PATCH require Origin, JSON, X-HostelFit-Request and session CSRF as
above. CORS permits PATCH. Unknown body/query fields are rejected.

| Method / path                    | Strict request                          | Success                                                    |
| -------------------------------- | --------------------------------------- | ---------------------------------------------------------- |
| GET /profile                     | No query                                | 200 `{profile:null}` if absent, otherwise safe profile     |
| PATCH /profile                   | Nonempty subset of profile fields       | 200 `{profile:...}`                                        |
| GET /goals/current               | No query                                | 200 `{goal:null}` or current goal                          |
| GET /goals                       | Optional limit/cursor                   | 200 `{goals:[...],nextCursor:null-or-uuid}`                |
| POST /goals                      | `{kind}` from the three supported kinds | 201 goal DTO; repeated current selection reuses its record |
| GET /calorie-target              | No query                                | 200 stored estimate; read-only                             |
| POST /calorie-target/recalculate | `{}`; no query                          | 200 reused or newly calculated estimate                    |
| GET /calorie-target/history      | Optional limit/cursor                   | 200 `{estimates:[...],nextCursor:null-or-uuid}`            |

Profile DTO and PATCH allow only displayName, birthYear, heightCm, weightKg,
estimatorSex, activityLevel and timezone. All except timezone may be null; PATCH
omits untouched fields. No owner ID, role, calculated calories, multiplier or mess
selection is accepted. New profiles default timezone to UTC; calculator inputs
never get defaults. Measurements are JSON numbers in cm (two decimal places) and
kg (three). See [field bounds](../architecture/profile-and-goals.md) and
[supported ages and assumptions](../architecture/calorie-target-estimator.md).

Goal DTO: `{id,kind,effectiveAt,endedAt}`. Timestamps are UTC ISO strings. Histories
default to 50 rows, with limit 1–100. Pass the opaque nextCursor UUID for the next
page; the cursor must belong to the current student. Targets order by calculatedAt
and ID descending so legacy timestamp ties do not skip records.

Target DTO fields: estimated (always true), unit (KCAL), estimatedTargetKcal,
estimatedMaintenanceKcal, goalAdjustmentKcal, goal, estimator `{name,version,assumptionsVersion}`,
assumptions (versioned limitation statements), calculatedAt, localDate and timezone.
All calorie values are JSON numbers. Legacy history may have null maintenance or
adjustment; new v1 calculations have both. No owner ID or fingerprint is exposed.
The documented synthetic reference returns maintenance/target 2798 for general
fitness, adjustment 0, estimator Mifflin-St Jeor 1.0.0 / hostelfit-adult-v1.

| Additional status / code          | Meaning                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------- |
| 400 INVALID_PROFILE_INPUT         | Invalid profile field, unsupported birth year, precision, unknown key or cursor |
| 400 INVALID_TIMEZONE              | Not a supported IANA zone in both runtimes                                      |
| 400 INVALID_GOAL                  | Invalid goal request                                                            |
| 409 PROFILE_INCOMPLETE            | Missing inputs; error adds allowlisted `missingFields` names                    |
| 409 GOAL_NOT_SET                  | Complete inputs but no selected goal                                            |
| 409 TARGET_RECALCULATION_REQUIRED | No current matching snapshot; use protected POST                                |
| 422 UNSUPPORTED_ESTIMATE          | Unsupported output; no substituted calorie target                               |

The common error envelope remains unchanged except optional missingFields.
Complete-input mutations roll back on calculation or persistence failure.
Repeated reads never append rows. See [recalculation policy](../architecture/profile-and-goals.md).

## Phase 5: pre-loaded mess menus

All paths below start with /api/v1. Student endpoints require STUDENT; every
/admin endpoint requires ADMIN. Both revalidate active account/session state
inside the service transaction. POST/PATCH/PUT use the existing exact Origin,
JSON, X-HostelFit-Request and session-CSRF policy. CORS also allows PUT, If-Match
and Idempotency-Key. No student ID is accepted for selection.

| Student method / path   | Query/body               | Safe response                                              |
| ----------------------- | ------------------------ | ---------------------------------------------------------- |
| GET /hostels            | limit/cursor             | `{items:[{id,code,name}],nextCursor}`; active only         |
| GET /hostels/:id/messes | limit/cursor             | Mess list adding hostelId/timezone; active hostel and mess |
| GET /mess-selection     | No query                 | `{mess:null-or-safe-mess,available:boolean}`               |
| PUT /mess-selection     | `{messId}`               | Selected mess; only current student's relation changes     |
| GET /messes/:id/menu    | Optional date=YYYY-MM-DD | `{messId,date,timezone,periods:[...]}`; PUBLISHED only     |

Omitted menu date means today in the mess timezone. Profile timezone does not
change menu dates. Four periods are returned in breakfast/lunch/dinner/snack
order; empty periods contain empty item arrays. Item fields: id, foodItemId,
name, position, portionDescription, portionQuantity, portionUnit, caloriesKcal,
energyUnit (KCAL), estimated, source, sourceUpdatedAt and nutritionStatus.
NULL calories imply UNAVAILABLE; real zero implies AVAILABLE. Nutrition comes
only from the revision linked by the published item. Admin notes, revision/edit
state and audit actor data are omitted. Archived/draft/absent days all return
MENU_NOT_PUBLISHED; inactive operations return INACTIVE_CATALOGUE.

| ADMIN method / path                       | Strict request                              | Response / token                                              |
| ----------------------------------------- | ------------------------------------------- | ------------------------------------------------------------- |
| GET /admin/hostels                        | limit/cursor                                | Catalogue page with active/editToken                          |
| POST /admin/hostels                       | `{code,name}`                               | 201 catalogue DTO                                             |
| PATCH /admin/hostels/:id                  | Nonempty subset `{name,active}`             | Updated DTO; If-Match required                                |
| GET /admin/messes                         | limit/cursor                                | Mess page with active/editToken                               |
| POST /admin/messes                        | `{hostelId,code,name,timezone}`             | 201 mess DTO                                                  |
| PATCH /admin/messes/:id                   | Nonempty subset `{name,active}`             | Updated DTO; If-Match required                                |
| GET /admin/foods                          | limit/cursor                                | Catalogue page with active/editToken                          |
| POST /admin/foods                         | `{code,name}`                               | 201 catalogue DTO                                             |
| PATCH /admin/foods/:id                    | Nonempty subset `{name,active}`             | Updated DTO; If-Match required                                |
| GET /admin/foods/:id/nutrition-revisions  | limit/cursor                                | Revision page, including private notes                        |
| POST /admin/foods/:id/nutrition-revisions | Nutrition fields below                      | 201 `{nutrition,foodEditToken}`; food If-Match                |
| GET /admin/menu-versions                  | limit/cursor, optional messId/status        | Menu metadata page                                            |
| GET /admin/menu-versions/:id              | No query                                    | Menu metadata with editToken                                  |
| POST /admin/menu-versions                 | `{messId,title,startsOn,endsOn}`            | 201 DRAFT metadata; server assigns version                    |
| PATCH /admin/menu-versions/:id            | Nonempty subset `{title,startsOn,endsOn}`   | Updated metadata; menu If-Match                               |
| GET /admin/menu-versions/:id/days         | limit/cursor                                | `{id,menuId,date}` page                                       |
| POST /admin/menu-versions/:id/days        | `{date}`                                    | 201 `{id,menuId,editToken}`; menu If-Match                    |
| GET /admin/menu-days/:id/items            | limit/cursor                                | `{id,menuDayId,mealPeriod,nutritionRevisionId,position}` page |
| POST /admin/menu-days/:id/items           | `{mealPeriod,nutritionRevisionId,position}` | 201 child mutation receipt; parent menu If-Match              |
| PATCH /admin/menu-items/:id               | Nonempty subset of item-create fields       | Child mutation receipt; parent menu If-Match                  |
| POST /admin/menu-versions/:id/publish     | `{}`                                        | `{menuId,status:"PUBLISHED"}`; If-Match and Idempotency-Key   |
| POST /admin/menu-versions/:id/archive     | `{}`                                        | `{menuId,status:"ARCHIVED"}`; If-Match and Idempotency-Key    |
| GET /admin/audit-events                   | limit/cursor, optional targetType/targetId  | Safe typed audit page                                         |

Nutrition-create fields are name, caloriesKcal (number or null), portionDescription,
portionQuantity, portionUnit, estimated (boolean), source, sourceUpdatedAt (UTC ISO
or null) and notes (string or null). Required source/portion text cannot be empty,
including for unavailable calories. Revisions are server-numbered; calorie values
allow two decimals and quantity three. No external verification is implied by
administrative provenance or estimated=false. Known nutrition is kcal per the
specified portion, not per gram unless the portion explicitly says so.

Codes: 1–80 lowercase letters/digits/underscore/hyphen, beginning alphanumeric;
names/title: trimmed 1–160 characters. Portion/source text: 1–240; notes: 1–500 or
null. Calories: 0–99999999.99; quantity: positive up to 9999999.999; position: integer
0–9999. Date-only scheduling is strictly validated. No bulk entity arrays are
accepted; body limit remains 16 KiB. Maximum 366 scheduled days/version and 100
items/period/day. All growing lists return `{items,nextCursor}` with default 50,
maximum 100 and ascending UUID keyset order. Unknown fields or queries fail.

An editToken is a quoted updatedAt ISO timestamp. Send it verbatim as If-Match;
the body cannot assign updatedAt. Child writes return the next parent menu token.
Publication/archive keys are 16–128 ASCII alphanumeric/underscore/hyphen characters.
Replay the original key AND original If-Match for the original operation receipt;
fetch metadata separately for current state. Keys are actor/operation scoped,
replayable for 24 hours, and retained as reserved keys after expiry. No delete
endpoint or archive-to-draft transition exists.

| Additional code                                                                           | Status / meaning                                                    |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| INVALID_MENU_INPUT / INVALID_MENU_DATE / INVALID_TIMEZONE                                 | 400; invalid strict input or date/timezone semantics                |
| HOSTEL_NOT_FOUND / MESS_NOT_FOUND / FOOD_NOT_FOUND / NUTRITION_NOT_FOUND / MENU_NOT_FOUND | 404; operational resource absent                                    |
| MENU_NOT_PUBLISHED                                                                        | 404; no student-visible day                                         |
| MENU_CONFLICT                                                                             | 409; uniqueness, relation, overlap or concurrent integrity conflict |
| MENU_IMMUTABLE / INVALID_LIFECYCLE_TRANSITION                                             | 409; edit or transition disallowed                                  |
| INACTIVE_CATALOGUE / INCOMPLETE_MENU / MENU_CAPACITY                                      | 409; operation cannot proceed                                       |
| STALE_UPDATE                                                                              | 409; reload and review before another edit                          |
| EDIT_TOKEN_REQUIRED                                                                       | 428; missing/malformed If-Match                                     |
| IDEMPOTENCY_KEY_REQUIRED                                                                  | 400; missing/malformed key                                          |
| IDEMPOTENCY_CONFLICT / IDEMPOTENCY_EXPIRED                                                | 409; conflicting or expired receipt                                 |

All use the existing sanitized error envelope. ADMIN still receives 403 from
private profile, goal, target and selection endpoints. See
[menu-management architecture](../architecture/menu-management.md) for lifecycle,
atomic audit/idempotency, correction workflow, limits and historical guarantees.

## Common safe errors

```json
{
  "error": {
    "code": "UNAUTHENTICATED",
    "message": "Authentication required",
    "requestId": "ec9d6f4e-dbc5-4b15-95f0-2c85054d45f9"
  }
}
```

| Status / code              | Meaning                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------- |
| 400 INVALID_REQUEST        | Strict contract, malformed JSON or field bounds failed                                      |
| 401 INVALID_CREDENTIALS    | Generic login/current-password failure; no account-state detail                             |
| 401 UNAUTHENTICATED        | Missing, malformed, unknown, expired, revoked or inactive-user session                      |
| 403 CSRF_REJECTED          | Origin, media/header policy or session-bound CSRF verification failed                       |
| 403 FORBIDDEN              | Authenticated actor does not satisfy the required permission/ownership                      |
| 404 NOT_FOUND              | Endpoint is not implemented                                                                 |
| 409 REGISTRATION_REJECTED  | Registration cannot complete with those details, including duplicate normalized email races |
| 413 PAYLOAD_TOO_LARGE      | Body exceeds 16 KiB                                                                         |
| 415 UNSUPPORTED_MEDIA_TYPE | Unsupported parser content type outside the stricter auth policy                            |
| 429 RATE_LIMITED           | Global or authentication-specific throttle                                                  |
| 500 INTERNAL_ERROR         | Sanitized unexpected failure; no database or filesystem details                             |
| 503 AUTH_BUSY              | Password-work concurrency capacity reached; retry later                                     |

Global limit: 100 requests/minute/IP. Additional rolling 15-minute limits: login
10/IP and 20/account signal; register 5/IP and 5/account signal; password change
5/IP and 5/authenticated account. Limits are process-local; no permanent lockout.

No public administrator-registration route, password reset or email verification
exists. Use the guarded interactive auth:provision-admin command for local admin
creation. See [authentication](../security/authentication.md) for security policy,
concurrency guarantees, limitations and future ownership responsibilities.

## Phase 6 meal API

All meal routes are authenticated STUDENT-only. ADMIN cannot access them.

| Method | Path                       | Request / result                                                                |
| ------ | -------------------------- | ------------------------------------------------------------------------------- |
| POST   | /api/v1/meals              | date, occurredAt, mealPeriod, menuItemIds; 201 safe meal DTO                    |
| GET    | /api/v1/meals              | required from/to (maximum 31 inclusive dates), optional mealPeriod/limit/cursor |
| GET    | /api/v1/meals/:id          | Owner-scoped detail; foreign/missing IDs both 404                               |
| DELETE | /api/v1/meals/:id          | Empty JSON {}; owner-scoped, uniform 204                                        |
| GET    | /api/v1/meals/daily-intake | Required date; snapshot-derived intake and completeness                         |

POST requires Idempotency-Key (16–128 letters/digits/hyphens/underscores). POST and
DELETE require exact allowed Origin, JSON, X-HostelFit-Request and X-CSRF-Token.
The occurrence instant must be UTC ISO with milliseconds, match the menu date in
the selected mess timezone, be no later than now and fall within today/previous
seven local days. Selection has 1–100 distinct IDs from the matching published
menu period; no calorie, source, owner, revision or quantity fields are accepted.

Calories in meal/intake DTOs are two-decimal strings or null. COMPLETE/PARTIAL/
UNAVAILABLE explicitly describe nutrition coverage. knownCalories is a known-only
subtotal; it is null when no value is known. No-log days additionally have hasLogs
false. Example: {"knownCalories":"490.00","calculationStatus":"PARTIAL",
"missingNutritionItemCount":1} does not claim complete intake.

Meal DTOs include id, localDate, occurredAt, timezone, mealPeriod, createdAt,
energyUnit, completeness/counts and safe snapshot items. No userId, internal revision
metadata or admin notes are exposed. History is newest-occurrence-first, with UUID
tie-breaking; the URL-encoded nextCursor remains usable after anchor deletion.

Safe meal errors: 400 INVALID_MEAL_INPUT / INVALID_MEAL_DATE /
IDEMPOTENCY_KEY_REQUIRED; 404 MEAL_NOT_FOUND; 409 MESS_NOT_SELECTED /
INACTIVE_CATALOGUE / MENU_ITEM_MISMATCH / IDEMPOTENCY_CONFLICT /
IDEMPOTENCY_EXPIRED / IDEMPOTENCY_RESULT_DELETED / MEAL_CONFLICT. Existing 401/403,
413/429 and sanitized 500 handling applies. Partial nutrition succeeds normally.
No PATCH endpoint exists. Correction is delete and re-log with a new key, subject
to current menu eligibility. See [meal logging](../architecture/meal-logging.md).

## Phase 7 workout API

All routes below require an ACTIVE STUDENT/live session. ADMIN cannot access private
workouts or use the student activity endpoint.

| Method | Path                               | Behavior                                                                        |
| ------ | ---------------------------------- | ------------------------------------------------------------------------------- |
| GET    | /api/v1/activities                 | Active catalogue; limit default20/max100, optional UUID cursor                  |
| POST   | /api/v1/workouts                   | activityId, durationMinutes, occurredAt; 201 safe estimate snapshot             |
| GET    | /api/v1/workouts                   | Required from/to (31 inclusive dates maximum), optional activityId/limit/cursor |
| GET    | /api/v1/workouts/:id               | Owner detail; foreign/missing IDs share 404                                     |
| DELETE | /api/v1/workouts/:id               | Empty JSON {}; uniform 204; owner-only deletion                                 |
| GET    | /api/v1/workouts/daily-expenditure | Required date; stored logged-workout estimates only                             |

POST/DELETE use the same exact Origin, JSON, X-HostelFit-Request and CSRF requirements
as meals. POST requires Idempotency-Key with 16–128 ASCII letters/digits/hyphens/
underscores. Duration is positive minutes, at most 1440 with two decimal places.
occurredAt is UTC ISO with milliseconds and Z, representing start; the session must
have ended by now. The start date is today through seven days earlier in profile
timezone. No weight, timezone, coefficient, calories or estimator metadata is accepted.

The DTO includes snapshotted activity ID/name/code, duration, occurrence/local date/
timezone, creation timestamp, estimatedCaloriesBurned, KCAL, estimated true, estimator
name/version/assumptions, calculationWeightKg, MET and source/source code. Own-history
coefficient/weight disclosure is intentional; no user/session/admin metadata appears.
Calories/MET use two-decimal strings, kg three-decimal strings. Legacy missing values
remain null. Responses include a notice distinguishing estimates from measurements
and logged workout energy from total daily expenditure.

Daily output includes hasLogs, workoutCount, durationMinutes, missingEstimateCount
and calculationStatus. All-known estimates are COMPLETE; mixed legacy missing values
are PARTIAL with a known-only subtotal; all-unknown are UNAVAILABLE/null. Empty days
have hasLogs false/null expenditure, not a claim of no daily activity. No target,
intake, calorie-balance or progress field is returned.

Stable errors: 400 INVALID_WORKOUT_INPUT / INVALID_WORKOUT_DATE /
IDEMPOTENCY_KEY_REQUIRED; 404 WORKOUT_NOT_FOUND / ACTIVITY_NOT_FOUND;
409 PROFILE_INCOMPLETE (missingFields only weightKg), ACTIVITY_INACTIVE,
UNSUPPORTED_ESTIMATE, WORKOUT_CONFLICT, IDEMPOTENCY_CONFLICT,
IDEMPOTENCY_EXPIRED or IDEMPOTENCY_RESULT_DELETED. Existing authentication,
CSRF, resource and sanitized internal-error envelopes remain.

No activity mutation or workout PATCH endpoint exists. Correction is delete and
new-key re-log, using current trusted profile/activity inputs and date policy.
See [workout architecture](../architecture/workout-logging.md) and
[estimator references](../architecture/workout-expenditure-estimator.md).

## Daily summaries

GET /api/v1/daily-summary?date=YYYY-MM-DD returns one private day. GET /api/v1/daily-summaries?from=YYYY-MM-DD&to=YYYY-MM-DD returns a days array in ascending order, including empty days. Range limit is 31 inclusive. Both require a live ACTIVE STUDENT session. Invalid, unknown or owner query parameters return 400. See [daily summaries](../architecture/daily-summary.md).

## Phase 9 · private weight and progress API

All paths below use the /api/v1 prefix, require a live ACTIVE STUDENT session and return private, no-store. Mutations require the usual allowlisted origin, JSON content type, X-HostelFit-Request and CSRF token. Unknown request fields are rejected.

| Method and path                                | Contract                                                                                                                                                                                                                                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST /weights                                  | Required Idempotency-Key (16–128 letters, digits, underscore or hyphen). Send weightKg as a positive decimal string with up to four integer and three fractional digits, and measuredAt as a UTC timestamp with three fractional digits. Returns 201 and the saved entry. |
| GET /weights                                   | Required from and to (YYYY-MM-DD, inclusive, maximum 31 days). Optional limit (1–100, default 20) and opaque URL-encoded cursor. Returns items in ascending measurement order and nextCursor or null.                                                                     |
| GET /weights/:id                               | UUID. Returns id, weightKg, measuredAt, localDate, timezone, createdAt and updatedAt.                                                                                                                                                                                     |
| PATCH /weights/:id                             | Send weightKg, measuredAt, or both, plus If-Match with the quoted updatedAt string. Returns the corrected entry.                                                                                                                                                          |
| DELETE /weights/:id                            | Send an empty JSON object and the same If-Match precondition. Returns 204.                                                                                                                                                                                                |
| GET /progress/weekly and GET /progress/monthly | Required date=YYYY-MM-DD. Returns period, from, to, ordered days, intake, workout, weight and goals. Each day extends the daily-summary DTO with recorded weight points.                                                                                                  |

For example, a creation body is `{"weightKg":"80.125","measuredAt":"2026-09-09T19:00:00.000Z"}`. Read the returned updatedAt to construct a header such as `If-Match: "2026-09-09T19:01:00.000Z"`. Missing or malformed preconditions give 400. A stale version, duplicate measurement instant or conflicting idempotency key gives 409. Foreign and missing records give the same 404. An authenticated administrator receives 403. See [period and missing-data semantics](../architecture/weight-and-progress.md).

See the [administrator research laboratory](../ai/RESEARCH-LAB.md) for the local-only benchmark, verified model and synthetic simulator endpoints.
