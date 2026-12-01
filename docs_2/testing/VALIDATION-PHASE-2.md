# Phase 2 PostgreSQL persistence validation

Date: 2026-09-08 (Asia/Kolkata). Windows 11 PowerShell, Node 24.18.0,
pnpm 11.19.0, PostgreSQL 17.11, Prisma 7.10.0. This is local verification;
remote GitHub Actions execution is not claimed. Historical results remain in
[Phase 1](VALIDATION-PHASE-1.md) and [Phase 1.5](VALIDATION-PHASE-1.5.md).

## Outcome and scope

Phase 2 implements 19 business tables, 11 enums, 22 foreign keys, 27 CHECK
constraints and two GiST exclusion constraints. There are 58 business-table indexes
including primary, unique, exclusion and query indexes. The full entity inventory,
cardinalities, uniqueness rules, ownership, deletion policy and ER diagram are in
[data model](../architecture/data-model.md). [Traceability](../architecture/TRACEABILITY.md)
maps persistence to D1-D5 and processes 1.0-6.0 without claiming product APIs or UI.

The initial inspection found a working model-free Prisma/PostgreSQL foundation:
client lifecycle, smoke check, local migration wrapper, root environment loading,
Docker Compose, security/unit/browser tests and a CI database job. The Git working
tree was already entirely untracked; no commit, reset or revert was performed.
PostgreSQL was healthy and reachable. That infrastructure was extended rather than
replaced. Docker was installed per-user but absent from the inherited PATH; using
its existing binary restored the existing db:up workflow.

## Required gates

| Command                 | Final result                                                              |
| ----------------------- | ------------------------------------------------------------------------- |
| `pnpm install`          | PASS; pinned pg and its types made direct dependencies, lockfile updated  |
| `pnpm format:check`     | PASS                                                                      |
| `pnpm lint`             | PASS; no warnings                                                         |
| `pnpm typecheck`        | PASS; shared packages, new DB scripts/tests, all three apps               |
| `pnpm test`             | PASS; 37 unit tests + 53 real PostgreSQL tests = 90                       |
| `pnpm build`            | PASS; Fastify API, student Next.js and admin Next.js production builds    |
| `pnpm test:e2e`         | PASS; 6 Chromium tests across admin/student shells and responsive layouts |
| `pnpm db:validate`      | PASS                                                                      |
| `pnpm audit --json`     | PASS; 0 informational/low/moderate/high/critical advisories               |
| `pnpm why expo`         | PASS; no dependency output                                                |
| `pnpm why react-native` | PASS; no dependency output                                                |

**Total passing tests: 96** (24 preserved API/web unit tests, 13 new guard unit tests,
53 PostgreSQL integration tests, 6 preserved browser tests). Transient failures found
while developing the migration wrapper, trigger, lint cleanup and constraint-code
assertions were corrected before these final results. Browser tooling printed only
its existing FORCE_COLOR/NO_COLOR warning; all browser assertions passed.

## PostgreSQL runtime evidence

| Check                                                                                       | Result                                                                      |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `pnpm db:up`                                                                                | Existing container running and healthy                                      |
| Docker status                                                                               | hostelfit-postgres-1 healthy, loopback 127.0.0.1:5432                       |
| `pnpm db:smoke`                                                                             | Real connection check passed                                                |
| `pnpm db:deploy`                                                                            | Both committed migrations applied successfully                              |
| `pnpm db:status`                                                                            | Database schema up to date                                                  |
| `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | Exit 0; no relational schema difference                                     |
| Prisma client generation                                                                    | PASS                                                                        |
| `pnpm db:seed`                                                                              | PASS, including repeated execution without duplication                      |
| Clean reconstruction                                                                        | PASS; fresh temporary PostgreSQL database, migrations, seed twice, 53 tests |
| Cleanup                                                                                     | Only each run's marked database removed; final temporary-database count 0   |

Migrations, applied transactionally in order:

1. `20260908000100_business_persistence`: relational schema, checks, exclusion
   constraints and history/ownership/timezone triggers.
2. `20260908000200_integrity_hardening`: shared trigger field access correction,
   explicit archive timestamp requirement and finite-NUMERIC checks including NaN.

No `prisma db push`, SQLite substitute, existing-development reset or volume deletion
was used. Prisma diff covers relational structure; PostgreSQL-only checks/triggers
are verified by the integration tests, not inferred from the diff.

## Seed and invariant coverage

Seed: one disabled ADMIN and one disabled STUDENT with NULL passwordHash; two
hostels and two messes; five synthetic food/nutrition revisions, including unavailable
calories; one published 12-day menu, 12 days and 48 items spanning all four meal
periods; one walking definition. Every nutrition source says "Development synthetic
fixture". No production credentials, usable logins, calorie-target recommendations,
expenditure estimates or algorithms are seeded.

Database tests cover case-normalized email uniqueness, enum roles, one-to-one
profiles, private ownership, hostel/mess FKs and scoped uniqueness, NULL/zero/negative
nutrition, invalid durations/weights/expenditure, exact kg precision, idempotency
key conflicts/fingerprints, composite owner/revision FKs, historical snapshots,
archive/delete behavior, immutable published content, effective dates and duplicate
relationships, timezone/day stability, session rotation/family boundaries, goal
history/overlap, target ownership, audit actors/append-only history and safe user
erasure. Guards reject production mode, remote/DNS destinations, wrong ports,
URL query/fragment overrides, wrong database/role configuration and arbitrary test
cleanup identifiers. Tests use transactions and deterministic fixtures; no private
development rows are cleared between tests.

## Security and architecture review

- Private profile/goal/meal/workout/weight/target records have explicit owners.
  Composite FKs enforce matching parent/child owners. ADMIN conveys no private-data
  permission. Future API queries still require authenticated owner scopes; RLS and
  endpoint authorization are not implemented here.
- PasswordHash is the only password storage field. Session credentials and request
  fingerprints use fixed digest fields. No token issuance or authentication logic
  exists. Public registration must reject role/owner mass assignment in Phase 3.
- Nutrition revisions and published menu versions preserve source history; immutable
  meal snapshots retain the exact trusted inputs/result later written by services.
  Unknown calories remain NULL. Changes to menu data cannot cascade-delete meals.
- Event instants use TIMESTAMPTZ; local date and timezone are preserved and checked.
  Canonical kg/cm/kcal use finite decimals with structural positivity constraints.
- Student deletion deliberately cascades owned data. Referenced catalogue data is
  restricted; published menus archive; audited administrators are retained/disabled.
- Idempotency supports scoped unique claims, payload mismatch detection, typed results
  and expiry; transactional processing/replay remain deferred.
- Admin audit is append-only with ADMIN actors, catalogue-only target types and
  typed safe metadata. It has no private fitness/secret payload fields.
- Daily/weekly summaries will derive from authoritative records; no DailySummary
  table, persisted completeness calculation or analytics algorithm was introduced.

## Known limitations and deferred work

Production requires separate least-privilege runtime/migration roles, deployment
TLS, backups, retention and audit-actor anonymization policy. Local development
uses the Compose owner role, with CREATE DATABASE and btree_gist privileges. Guards
are local tooling safeguards, not protection against deliberately configured local
tunnels or privileged direct SQL. Interrupted test processes can leave a marked
throwaway database; cleanup must identify it explicitly, not delete by prefix.

Phase 3 must implement proper Argon2id hashing/verification, trusted provisioning,
session issuance/expiry/rotation/revocation, cookie/CSRF controls, authentication
routes, safe registration contracts and authorization. Later product phases add
profile/menu/meal/workout/weight APIs and UI, trusted snapshot creation, estimators,
idempotency middleware/replay, transactional audit writes and summary algorithms.
These features remain absent. No authenticated production-readiness claim is made.

The application layout remains apps/api, apps/admin and apps/web with all shared
packages intact. React/React DOM remain for Next.js. No mobile application, Expo,
React Native, Metro, Android or iOS project configuration was reintroduced. No
Phase 3 work, frontend functionality or authentication routes were started.
