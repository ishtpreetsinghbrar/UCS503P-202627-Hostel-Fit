# Historical Phase 1 local validation

This records the original scaffold before ADR-002. Its client commands and device
requirements are historical, not current instructions. See VALIDATION.md for the
responsive-web foundation. Database runtime verification is still pending;
the retired client has no outstanding validation requirement in the current scope.

Date: 2026-09-08 (Asia/Kolkata). Host: Windows 11, PowerShell, Node 24.18.0,
pnpm 11.19.0. Git initialized on `main`.

## Required root checks

| Command             | Final result                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `pnpm format:check` | Exit 0; all matched files use Prettier style                                                                       |
| `pnpm lint`         | Exit 0; zero warnings/errors                                                                                       |
| `pnpm typecheck`    | Exit 0; packages, applications and root tooling checked                                                            |
| `pnpm test`         | Exit 0; 2 files, 17 tests passed (Vitest 4.1.11)                                                                   |
| `pnpm build`        | Exit 0; Prisma generated, shared TS checked, API bundled, Next production page built, Android/iOS bundles exported |

## Additional checks

| Check                                      | Result                                                                                       |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `pnpm install --frozen-lockfile --offline` | Exit 0; cached lockfile install is up to date                                                |
| `pnpm db:validate`                         | Exit 0; model-free PostgreSQL schema valid                                                   |
| `pnpm db:generate` (via build/typecheck)   | Exit 0; Prisma Client 7.10.0 generated with no entities                                      |
| `pnpm --filter @hostelfit/mobile check`    | Exit 0; Expo dependencies up to date                                                         |
| `pnpm exec playwright install chromium`    | Exit 0; Chromium installed for local browser testing                                         |
| `pnpm test:e2e`                            | Exit 0; 1 Chromium smoke test passed against production admin                                |
| `pnpm audit --json`                        | Exit 0; zero known vulnerabilities at execution time                                         |
| Built API health over HTTP                 | 200; exact status/version/UTC timestamp, generated UUID request ID, nosniff                  |
| `pnpm dev`                                 | API and admin returned 200; Metro listening on 8081; stopped intentionally after smoke check |
| Git environment exclusions                 | Root, mobile and admin local environment files ignored                                       |
| Client artifact secret scan                | No local database password/URL found in the 13 scanned mobile and browser static artifacts   |
| xcode UUID override                        | CommonJS project UUID generation check passed                                                |

Formatting was applied with `pnpm format`. Initial issues were corrected: unsafe
URL-refinement throws, Fastify's unknown error type, pnpm 11 build-policy settings,
Windows filter quoting, Expo React type alignment, and audited dependency versions.
No failing test was removed or weakened. Slow registry downloads needed retries.
Some tools needed execution outside the agent filesystem sandbox for Windows path
resolution and subprocess cleanup; this is not a project setting or disabled check.

## Outstanding environment validation

The user confirmed Docker Desktop and an Android SDK/device are not installed.
Consequently, **PostgreSQL container readiness and real database connectivity have
not been run locally**, and **the native app has not been launched on Android**.
At that time, bundle export and Metro startup did not prove native runtime behavior.
These former device checks ceased to apply when ADR-002 retired the client.

GitHub Actions is configured but has not run remotely: no remote repository was
provided. Windows local checks do not establish that the Linux CI jobs have passed.
The engineering foundation passes its available local gates; full environment signoff
remains pending the database/device checks. Phase 2 has not started.
