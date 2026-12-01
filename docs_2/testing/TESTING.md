# Testing

Required root gates: `pnpm format:check`, `pnpm lint`, `pnpm typecheck`,
`pnpm test`, `pnpm build`, `pnpm test:e2e`, `pnpm db:validate`, and
`pnpm audit --json`. Format with `pnpm format` first.

The original 17 Vitest API/configuration tests remain: exact liveness output,
injected UTC clock, correlation IDs, safe errors/logs, malformed/oversized bodies,
CORS, throttling, missing privileged endpoints and unsafe environment rejection.
Student public-configuration tests reject malformed URLs, embedded credentials,
paths, query strings and nonlocal insecure origins. No authentication is bypassed.

Playwright starts both production-built websites. Chromium smoke tests verify the
existing admin shell and the student portal, shared package imports, response
headers and browser errors. Student checks also cover keyboard skip navigation,
360/768/1440/1920px layouts, enlarged text and reduced-motion preference.

```powershell
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

This is a foundation test suite, not full accessibility certification or proof of
all browsers. Firefox/WebKit and real phone/tablet browser coverage can be added
when product flows exist. No device-specific SDK is needed for these browser tests.

`pnpm db:smoke` uses a real PostgreSQL connection, constant SELECT 1, and disconnects
without creating tables. Phase 2 additionally uses real PostgreSQL for migrations,
repeated synthetic seeding and constraint/history/ownership tests. `pnpm test` runs
`test:unit` and `test:db`; Docker must be running for the latter. Tests never silently
fall back to SQLite or skip the database suite. The guarded harness reconstructs a
separate marked database, rolls back each test, and drops only that run’s database.
Unit tests include rejection of production, remote and URL-override destinations.

CI retains Windows/Linux unit/quality/build/browser checks; the Linux database job
runs guarded migrations, seed and the real PostgreSQL suite. It also retains
dependency review. Remote CI results are distinct from local verification.
See [current validation](VALIDATION.md). [Phase 1 validation](VALIDATION-PHASE-1.md)
is a historical record and is not the current setup guide.

## Phase 3 security coverage

Phase 5 menu integration tests use a separate freshly migrated and twice-seeded
temporary PostgreSQL database. Immutable audit fixtures intentionally retain their
actors until that marked database is dropped. This prevents contamination of older
seed-only persistence assertions without disabling history triggers. The harness
runs baseline, menu and Phase 6 meal groups in separate marked databases and preserves a failing exit status from any group.
New pure tests cover menu date/lifecycle and missing-nutrition rules. The menu API
suite covers authorization, authoring, selection, retries, stale updates, audit
rollback and historical revision/snapshot integrity. Phase 6 adds meal service/API tests for exact intake, immutable snapshots, idempotency, ownership, CSRF, history, deletion and concurrent archive/selection/revocation.

Phase 4 additionally runs packages/domain/src/calorie-target.test.ts and
apps/api/test/profile.db.test.ts. They cover reference arithmetic, measurement
precision, age/timezone validation, missing inputs, private ownership, CSRF,
concurrency, rollback, cursor ties, version preservation and SQL snapshot constraints.
The new API tests use the same guarded temporary PostgreSQL harness; no SQLite,
weaker authentication policy or production test route is introduced.

The database harness also runs apps/api/test/auth.db.test.ts and
auth-browser.db.test.ts. API injection tests use real PostgreSQL and real Argon2id
parameters. They cover strict contracts, enumeration-safe login, privilege injection,
credential storage, cookie flags, revocation/expiry, current account state, CSRF,
rate limits, provisioning, logging and registration/password races. The Chromium
harness proves HttpOnly isolation, allowed-origin mutations and blocked CSRF/CORS.
It is test-only; no harness route or login page enters a production application.
The DB CI job installs Chromium before running these tests. Test fixture identities
are deleted by their exact IDs in a marked temporary database; seed users stay intact.

## Phase 7 verification

The guarded database harness runs a fourth isolated workout suite after baseline,
menu and meal suites. It applies all six migrations and seeds twice in every marked
temporary database. Tests cover profile-weight and coefficient snapshot history,
exact MET arithmetic, idempotency, ownership, missing inputs, deletion, dates,
legacy partial estimates, constraints and concurrency. Existing tests are preserved.
No untrusted remote database, SQLite fallback or disabled trigger is used.

The Playwright shell suite launches dedicated builds on numeric loopback ports 3310 (admin) and 3312 (student). It refuses existing listeners and verifies each portal title before executing projects. Synthetic database-backed Chromium journeys still use the approved localhost origins and verify portal identity before sign-in. Run these journeys with the normal dev servers stopped.
