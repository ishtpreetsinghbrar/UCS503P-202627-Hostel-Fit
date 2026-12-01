# Phase 8 security regression gate

Historical decision, superseded for trusted local development by [the revised exposure review](PHASE-8-RISK-DECISION.md).

Date: 2026-11-18. Status: **BLOCKED; daily-summary implementation has not started**.
Available security fixes are installed and regression-tested. This is a focused
source review and regression exercise, not an independent penetration test.

## Continuation: advisory adjudication

The continuation rechecked the actual lockfile and the live advisories. The
full `pnpm audit --json` still reports one HIGH and one MODERATE advisory; the
production-only audit reports no advisories. The HIGH is **not treated as
withdrawn**: [Snyk's SNYK-JS-PICOMATCH-21248802](https://security.snyk.io/vuln/SNYK-JS-PICOMATCH-21248802)
states it revoked its own CVE-2026-112366 report as not a vulnerability; its
page does not state a revocation date. Separately, the exact audit finding,
[GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf),
remains GitHub-reviewed HIGH, last updated November 17, 2026, with no patched
release. The issuing sources therefore disagree. A withdrawal by one source is
not evidence that GitHub withdrew its separate advisory. The registry audit's
`>=4.0.8` safe range does not establish that version was published.

`pnpm why -r picomatch` shows 4.0.7 through development-only Vitest/Vite and
typescript-eslint/tinyglobby/fdir chains, not as a direct API, Next.js or
Playwright dependency. The affected operation compiles attacker-controlled
repeated extglob patterns into potentially expensive regular expressions. A
source search of application, shared-package and script code found no direct
use of picomatch, minimatch or glob compilation; no HTTP route accepting glob
patterns was identified. This is a reachability assessment, not proof that all
possible tooling paths are unreachable. The production audit confirms neither
finding is present in its runtime dependency set; tooling still handles project
files and must not process untrusted glob patterns or untrusted repositories.

The separate MODERATE issue is minimatch 10.2.6,
[GHSA-g3hv-75wg-m249 / CVE-2026-118764](https://github.com/advisories/GHSA-g3hv-75wg-m249),
through development-only ESLint/config-array and typescript-eslint. The issue
requires attacker-controlled glob patterns with the affected preprocessing
option; GitHub identifies 11.0.1 as patched. This is outside the installed
parents' 10.x range. No forced major override is presumed compatible. Limit
tooling to trusted repository configuration and revisit a parent upgrade.

Decision: **gate remains closed**. The user requires the exact HIGH advisory to
be formally withdrawn or the active finding resolved before proceeding; neither
condition has been established. Production-only audit success, restricted
reachability and Snyk's separate withdrawal do not change GitHub's active
status. No suppressions, invented versions, homegrown patches or Phase 8 summary
changes have been introduced. The previous dependency updates remain intact.

Continuation revalidation: frozen install, format, lint, typecheck, build,
Prisma validation/status/smoke and no-drift check all passed. The current full
test run passed 180 unit and 497 PostgreSQL tests (including session and browser
security); the separate browser suite passed 6 tests, for 683 total. Four fresh
temporary databases were reconstructed from all six migrations and seeded
twice during the database suite. PostgreSQL was healthy. Recursive `pnpm why`
found no Expo or React Native chain. The full audit still exits 1 with the two
findings above; the production-only audit exits 0. These are local results.

## Reviewed implementation

| Boundary         | Implementation reviewed and regression coverage                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication   | Argon2id hashing, bounded password verification, opaque random sessions stored as SHA-256 digests, live expiry/revocation/status/role checks               |
| Browser security | HttpOnly/Strict cookies; production Secure/host prefix and HTTPS validation; exact credentialed CORS; Origin/JSON and session-bound CSRF on mutations      |
| Authorization    | Separate STUDENT and ADMIN guards, owner-scoped queries, transaction-time live session revalidation; no admin-or-owner shortcut                            |
| Input trust      | Strict Zod contracts reject roles, owner IDs and client-calculated nutrition/MET/expenditure; explicit response DTOs exclude credentials                   |
| Privacy          | Request completion logs contain request ID/status, not bodies, headers, measurements or response payloads; safe application/SQL/Prisma error responses     |
| Resource bounds  | 16 KiB bodies, timeouts, global/auth throttles, bounded lists and collections, bounded Argon2 concurrency                                                  |
| History          | Database immutability triggers, trusted meal/workout snapshots, restrictive catalogue references, owner-scoped deletes                                     |
| Transactions     | User locks and current-session checks, actor-scoped idempotency fingerprints, atomic result receipts; failed transactions cannot leave successful receipts |
| Environment      | Server-only configuration, ignored local secrets, production environment validation, guarded local database reconstruction/seed/test workflow              |

## Blocking dependency findings

The initial live registry audit reported 44 advisory records: 3 CRITICAL, 9 HIGH,
25 MODERATE and 7 LOW. Severity is the advisory's classification, not a claim that
each vulnerable optional code path is exposed by HostelFit. The gate nevertheless
requires removal of vulnerable dependency versions.

| Package         | HIGH/CRITICAL advisory IDs                                                                                                | Installed remediation / blocker         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Next.js         | GHSA-vcvr-r3jv-pc5j, GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr (CRITICAL); GHSA-cjq9-62q9-8jv4, GHSA-p3m5-59mp-jv5r (HIGH) | 16.4.5 in both web applications         |
| brace-expansion | GHSA-qhr7-859c-m2p7, GHSA-6j4f-fj2g-mc7p (HIGH)                                                                           | 5.0.12                                  |
| source-map-js   | GHSA-68fv-2mgg-jv7q (HIGH)                                                                                                | 1.2.2                                   |
| sharp           | GHSA-wq5f-xc86-pv6w (HIGH)                                                                                                | Patched Next.js requests sharp >=0.35.5 |
| Vite            | GHSA-587h-7wmj-h5pm (HIGH)                                                                                                | 7.3.7                                   |
| Zod             | GHSA-mrhx-c7xc-m3w5 (HIGH)                                                                                                | 4.6.6                                   |
| picomatch       | GHSA-fc5q-39xc-vjpf (HIGH)                                                                                                | BLOCKED: no published patched release   |

Advisory details are available at `https://github.com/advisories/<ID>`. The full
initial audit is retained locally in ignored `.cache/phase8-audit-before.json`.
Additional patches address Fastify, Vitest/mocker, URI parsing and IP parsing.
No audit suppression, global pnpm-store cleanup/pruning or manual store edits are
used. Normal dependency installation uses pnpm's managed store.

Permanent dependency-floor regression tests cover available HIGH/CRITICAL fixes
plus Fastify and Vitest/mocker. They inspect every resolved version in
the lockfile; CI's live dependency audit remains essential for new advisories.
All application, browser and real PostgreSQL regressions pass with the replacement
packages. Passing regressions do not waive the remaining HIGH advisory.

The registry rejected picomatch 4.0.8 with `ERR_PNPM_NO_MATCHING_VERSION`; its
published version list ends at 4.0.7. The [reviewed upstream advisory](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
explicitly reports no patched version. The audit's `>=4.0.8` range is not proof
of an available release. The nonexistent override was removed so available
fixes can install. No unreviewed fork, audit exception or homemade regex-parser
rewrite is substituted. Part B remains blocked pending a verified fix.

## Final validation results

| Check                                | Result                                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| pnpm install                         | PASS; slow network required retry with a longer download timeout                              |
| pnpm format:check                    | PASS                                                                                          |
| pnpm lint                            | PASS; fixed a regex-spacing lint error in the new regression test                             |
| pnpm typecheck                       | PASS                                                                                          |
| pnpm test                            | PASS: 180 unit + 497 real PostgreSQL/security tests                                           |
| pnpm build                           | PASS: Fastify API, Next.js student and administrator applications                             |
| pnpm test:e2e                        | PASS: 6 Chromium browser tests                                                                |
| pnpm db:validate                     | PASS                                                                                          |
| pnpm db:status                       | PASS: all 6 migrations current                                                                |
| pnpm db:smoke                        | PASS                                                                                          |
| pnpm db:seed                         | PASS: synthetic development seed                                                              |
| Prisma migration diff                | PASS: no schema drift                                                                         |
| Fresh reconstruction / repeated seed | PASS in each of 4 isolated, marked temporary PostgreSQL databases; safely removed after tests |
| pnpm audit --json                    | **FAIL, exit 1**: 1 HIGH, 1 MODERATE, 0 CRITICAL, 0 LOW                                       |
| pnpm why expo                        | PASS: no dependency chain                                                                     |
| pnpm why react-native                | PASS: no dependency chain                                                                     |

**683 unique tests pass**: the previous 674 plus 9 dependency-floor tests.
The PostgreSQL suite breakdown is 201 foundation/auth/profile (including the real
browser security test), 101 menu, 95 meal and 100 workout tests. Nutrition A/B,
weight 90/80, MET changes, ownership and snapshot immutability regressions remain
passing. No new summary-specific historical tests exist because Part B is gated.

Docker container `hostelfit-postgres-1` is healthy. Docker Desktop was initially
stopped and was started using its existing installation. Initial browser security
validation failed because the pinned Chromium binary was absent; installing it
and rerunning the full suite resolved that environment failure. All results above
are local Windows/PostgreSQL validation, not remote CI or production validation.

The audit fell from 44 to 2 advisory records: all 3 CRITICAL and 8 of 9 HIGH
records were removed. The remaining MODERATE finding is minimatch 10.2.6,
[GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249). Its advertised
fix starts at 11.0.1, outside current tooling's 10.x dependency range. A forced
major override was not introduced as part of these compatible security updates.
It remains visible and must receive a reviewed tooling upgrade. The HIGH picomatch
finding independently blocks Part B. The final audit is retained locally at
`.cache/phase8-audit-after.json`; CI's unchanged audit step also remains failing.

## Work intentionally not started

No daily-summary endpoints, summary contracts, target-comparison domain function,
historical target-resolution policy, summary table/cache or migration was added.
Consequently the mandatory 2400/2000/500 summary regression has **not** been
implemented or claimed as passing. Completing Phase 8 requires resolving the HIGH
dependency finding, rerunning affected security checks, then implementing and
validating all of Part B. Existing phase validation documentation is preserved.

ADMIN still has no private student-data access. Existing workout expenditure is
not added to calorie targets. No WeightEntry API, progress analytics, polished
frontend or native/mobile infrastructure was introduced. Phase 9 has not started.

## Remaining deployment boundaries

HTTPS termination, exact trusted-proxy configuration, least-privilege database
roles, backup/retention operations, monitoring, distributed throttling before
multiple replicas and strict frontend CSP remain deployment/product hardening
work. In-process rate limits reset on restart. The application is not protected
by PostgreSQL row-level security; each service must enforce ownership. MFA,
recovery and email verification remain outside this phase. See SECURITY.md and
authentication.md for existing limitations.
