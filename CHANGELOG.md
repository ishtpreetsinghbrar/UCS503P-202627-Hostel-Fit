# Changelog

## 0.5.0 — Pre-loaded mess menus and nutrition management

- Added student hostel/mess discovery, private mess selection and published date-menu reads.
- Added ADMIN catalogue, immutable nutrition revisions and draft authoring/publication/archive APIs.
- Added If-Match concurrency, actor-scoped publication receipts and atomic typed audit events.
- Added catalogue deactivation and food audit target; preserved all prior history constraints.
- Added isolated real PostgreSQL lifecycle, authorization, retry, audit and historical-snapshot tests.
- Phase 6 meal logging and polished frontend remain deferred.

## 0.4.0 — Private profiles, goals and estimated targets

- Added student-only profile, temporal goal and immutable target-history APIs.
- Added a pure versioned Mifflin–St Jeor engine with documented assumptions and units.
- Added an additive calculation-snapshot migration, deduplication and transactional session revalidation.
- Added domain and real PostgreSQL security, concurrency, rollback and history tests.
- Preserved authentication and all three web applications; Phase 5 and product UI remain deferred.

## 0.3.0 — Secure browser authentication

- Added STUDENT registration, opaque cookie login/session, logout, logout-all and password change.
- Added Argon2id, session-bound CSRF, exact credentialed CORS and auth throttles.
- Added hidden-password local administrator provisioning and owner/role guards.
- Added database-triggered security-state revocation and real PostgreSQL/browser security tests.
- Preserved the web architecture; Phase 4 product features remain unimplemented.

## 0.2.0 — PostgreSQL persistence foundation

- Added identity/session, D1-D5, menu/nutrition revision, idempotency and audit models.
- Applied transactional business and integrity migrations to local PostgreSQL.
- Added guarded synthetic seeding and isolated real PostgreSQL integration tests.
- Documented ownership, immutable history, units, timezones and deletion policy.
- Preserved responsive web/API shells; authentication and business features deferred.

## 0.1.1 — Responsive-web foundation

- Replaced the original client shell with a responsive Next.js student website.
- Preserved the API, admin, shared packages, database foundation and security tests.
- Added student browser/configuration tests and baseline headers on both portals.
- Updated browser authentication planning, setup, CI and architectural documentation.
- Removed the retired application's dependencies and local artifacts.
- Phase 2 has not started.

## 0.1.0 — Engineering foundation (historical, before ADR-002)

- Initialized a private pnpm TypeScript workspace and Git repository.
- Added Expo/Next.js shells, shared contracts/tokens and strict tooling.
- Added Fastify liveness, safe errors/logs, environment validation and platform controls.
- Prepared model-free Prisma PostgreSQL infrastructure and local Docker Compose.
- Added security regression tests, Playwright foundation, CI and engineering docs.
- No business entities, authentication or fitness features implemented.

## 0.6.0 — Meal logging and intake

- Added STUDENT-only meal creation, history, owner deletion and daily intake APIs.
- Added trusted published-menu snapshots, exact decimal completeness calculations,
  actor-scoped idempotency and PostgreSQL concurrency/security coverage.
- Reused existing schema and guarded migrations; no daily-summary table or native app.
- Workouts, expenditure, balance, progress and polished frontend remain deferred.

## 0.7.0 — Workout logging and expenditure

- Added private STUDENT activity/workout/history/deletion/daily-expenditure APIs.
- Added Standard MET gross v1, exact half-up decimal estimates and immutable
  weight/coefficient/provenance snapshots through an additive migration.
- Added three development reference activities and PostgreSQL security/race tests.
- Documented population limitations and Phase 8 double-counting decision; no balance,
  progress analytics, polished frontend or native infrastructure introduced.
