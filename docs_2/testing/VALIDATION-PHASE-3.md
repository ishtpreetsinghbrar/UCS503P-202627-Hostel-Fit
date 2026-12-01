# Phase 3 authentication validation

Date: 2026-09-08. Windows 11, Node 24.18.0, pnpm 11.19.0, PostgreSQL 17.11,
Prisma 7.10.0. Results below are local; remote GitHub Actions execution is not claimed.
The [Phase 2 report](VALIDATION-PHASE-2.md) preserves prior persistence validation.

## Completed architecture

Fastify now provides server-side opaque browser sessions, strict auth contracts,
Argon2id password handling, CSRF protection, authentication throttling, trusted
administrator provisioning and reusable authentication/authorization guards.
The applications remain apps/api, apps/admin and apps/web. No product frontend
features or native application infrastructure were added.

See [ADR-003](../adr/ADR-003-server-side-browser-sessions.md),
[authentication policy](../security/authentication.md), [API](../api/API.md) and
[traceability](../architecture/TRACEABILITY.md) for exact contracts and decisions.

## Final validation gates

| Command / check                           | Result                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `pnpm install`                            | PASS; pinned Argon2/cookie dependencies and deduplicated Prisma runtime dependencies                    |
| `pnpm format:check`                       | PASS                                                                                                    |
| `pnpm lint`                               | PASS                                                                                                    |
| `pnpm typecheck`                          | PASS; app, server-only CLI, contracts, database and test code                                           |
| `pnpm test`                               | PASS; 47 unit + 102 real PostgreSQL/security tests = 149                                                |
| `pnpm build`                              | PASS; Fastify API and both Next.js websites                                                             |
| `pnpm test:e2e`                           | PASS; 6 existing admin/student browser tests                                                            |
| `pnpm db:validate`                        | PASS                                                                                                    |
| `pnpm db:status`                          | PASS; all three migrations current                                                                      |
| `pnpm db:smoke`                           | PASS; real PostgreSQL connection                                                                        |
| `pnpm audit --json`                       | PASS; zero advisories at every severity                                                                 |
| `pnpm why expo` / `pnpm why react-native` | No dependency chain                                                                                     |
| Docker                                    | hostelfit-postgres-1 healthy, loopback 127.0.0.1:5432                                                   |
| Production API bundle startup             | PASS; actual node start, health 200, PostgreSQL session lookup 401 for synthetic nonexistent credential |

**Total: 155 passing tests.** The 102 database-suite tests comprise the unchanged
53 Phase 2 persistence tests, 48 auth integration/security tests and one actual
Chromium authentication-security test. Ten new auth policy tests bring unit tests
from 37 to 47. No test uses weaker password parameters or SQLite.

The temporary database harness applies every migration, seeds twice, tests, and
removes only that run's marked database. The production API smoke process was stopped
after validation. Existing development data and disabled synthetic seed identities
were preserved. No reset, db push, global package-store pruning or Git revert occurred.

## Security decisions delivered

| Concern              | Implemented decision                                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session architecture | Opaque server-side sessions; no JWT/localStorage/refresh-token complexity; live database state is authoritative                                     |
| Password hashing     | Argon2id v19, 65536 KiB memory, 3 passes, parallelism 1, 32-byte output, fresh salt; same profile in tests; four concurrent operations maximum      |
| Password policy      | 15–128 Unicode code points, maximum 512 UTF-8 bytes, no truncation/normalization/complexity rules; spaces and managers supported                    |
| Session credential   | 32 random bytes/base64url, SHA-256 digest only in AuthSession; raw credential appears only transiently and in HttpOnly cookie transport             |
| Cookie               | Host-only Path=/, HttpOnly, SameSite=Strict; Secure and __Host- prefix in production; insecure mode restricted to loopback development              |
| Lifetime             | Absolute 24 hours by default, configurable 15 minutes–7 days; ADMIN capped at 8 hours; no sliding renewal                                           |
| Registration         | Strict email/password input, normalized uniqueness, ACTIVE STUDENT only, safe identity response, separate login                                     |
| Login                | Generic failure for unknown/wrong/disabled accounts, dummy verification for unknown accounts, fresh session on every success                        |
| Logout               | Revoke current server session and clear cookie; safely clear absent/invalid credentials                                                             |
| Logout-all           | Revoke every current actor session including caller, never client-selected userId                                                                   |
| Password change      | Verify current password, atomically update hash and revoke all sessions, clear cookie, require login again                                          |
| CSRF                 | Origin + JSON + custom preflight header on all auth mutations; session-bound HMAC token on authenticated mutations; timing-safe comparison          |
| CORS                 | Exact validated allowlist, credentials enabled, no reflection/wildcards; missing Origin refused for mutations                                       |
| Throttling           | Global 100/minute/IP retained; rolling 15-minute login 10/IP + 20/account, register/change-password 5/IP + 5/account; bounded map and password work |
| Provisioning         | Interactive local-only auth:provision-admin, hidden confirmed password, Argon2id, creation-only; no public admin registration                       |
| Guards               | Live requireAuthenticatedUser plus requireRole/requireAdmin; separate requireStudentOwner denies ADMIN ownership override                           |
| Account changes      | Current status checked on requests; password/status/permitted role changes revoke all sessions in PostgreSQL                                        |
| Cache/logs/errors    | No-store, safe DTOs/errors and omitted/redacted credentials; no raw email/body/header logging                                                       |

New server-only environment settings: CSRF_SECRET (required 64-character random hex),
SESSION_TTL_SECONDS (bounded default), SESSION_COOKIE_SECURE (validated optional override).
Local setup generates missing development CSRF configuration without replacing existing
credentials. Production fails closed on missing/unsafe configuration.

## Migration and concurrency

Applied `20260908000300_auth_security_state` through the existing guarded migration
workflow. No new table or unnecessary session column was needed. The migration permits
trusted role transitions only when they preserve private ownership/audit integrity,
and adds atomic revocation on passwordHash, role or status changes.

Login verifies the password then locks/rechecks the user before session insertion.
Password change and logout-all revalidate the session under the same user lock.
Tests prove normalized registration races yield one winner, competing password changes
yield one winner, a password verified before a concurrent update cannot create a new
session, and a stale authenticated context cannot perform a sensitive mutation.
Fresh migration/seed reconstruction passes with all original persistence assertions.

## Security review and browser evidence

Reviewed brute force/resource exhaustion, enumeration, fixation, theft/replay, cookie
scope, CSRF/CORS, privileged field injection, stale authorization, disable/reactivation,
logging leaks, password handling and races. Regression coverage includes valid/invalid
credentials, disabled users, fresh session digests, production cookies, session expiry,
revocation/replay, strict mass assignment, password change/revocation, wrong/missing
CSRF and Origin, all three auth throttles, admin guard/provisioning, independent private
ownership, oversized/malformed fields and safe errors/logs.

The browser test runs only in the isolated test harness: it registers/logs in through
real HTTP, confirms document.cookie cannot expose the HttpOnly credential, confirms
missing/invalid CSRF mutations fail, confirms a disallowed same-site origin cannot
perform a credentialed mutation, and confirms a valid allowed-origin CSRF logout-all
succeeds. No harness page/route was added to either production website.

Issues found during implementation were corrected: malformed configured origins now
produce sanitized configuration errors; the shared auth contract uses a source import
resolvable by Turbopack; the production bundle explicitly declares external Prisma
runtime dependencies. Test-only PHC parameter-order and browser DOM typing assumptions
were corrected. No known HIGH/CRITICAL issue remained in the reviewed implementation;
this is not an independent penetration-test certification.

## Limits and deferred scope

Authentication throttles are process-local and reset on restart. Shared/edge limiting,
trusted-proxy configuration and capacity tuning are required before multi-replica
production use. SameSite=Strict requires same-site frontend/API deployment. Production
also needs TLS, least-privilege database credentials, monitoring, backups/retention and
strict script CSP for future authenticated frontend flows. Session cleanup is not yet
a scheduled job. A stolen cookie is usable until expiration/revocation. Registration's
safe duplicate response permits limited existence inference; login remains generic.

The provisioning service is PostgreSQL-tested. A terminal smoke test confirmed hidden
password input and confirmation, then safely refused an existing disabled seed identity.
Post-checks confirmed that identity remained DISABLED with no password hash. The CLI
refuses arguments/non-TTY use and retains local database guards. No production administrator account or default usable password
was created. Seed users remain disabled.

Phase 4 has not started. Profile editing, fitness goals, mess selection, menus, meals,
workouts, calorie formulas, progress and polished authentication UI remain absent.
Password reset, email verification, MFA and recovery remain deferred. ADMIN does not
imply access to private student records. No Expo, React Native, Metro, Android or iOS
project configuration was introduced. React/React DOM remain for Next.js.
