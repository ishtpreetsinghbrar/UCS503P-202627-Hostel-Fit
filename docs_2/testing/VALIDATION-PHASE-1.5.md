# Phase 1.5 responsive-web validation

Date: 2026-09-08 (Asia/Kolkata). Windows 11 PowerShell, Node 24.18.0,
pnpm 11.19.0. The active applications are apps/api, apps/admin and apps/web.
The original Phase 1 record is preserved separately in VALIDATION-PHASE-1.md.

## Required commands

| Command                          | Result                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------- |
| `pnpm install`                   | Exit 0; lockfile updated for the new workspace                                          |
| `pnpm install --frozen-lockfile` | Exit 0; clean local installation, 396 packages                                          |
| `pnpm format:check`              | Exit 0; all matched files formatted                                                     |
| `pnpm lint`                      | Exit 0; zero warnings/errors                                                            |
| `pnpm typecheck`                 | Exit 0; all shared packages, three apps and root tooling                                |
| `pnpm test`                      | Exit 0; 24 tests across three files, including all original 17 API/config tests         |
| `pnpm build`                     | Exit 0; API bundle, both Next.js production builds, Prisma generation and shared checks |
| `pnpm test:e2e`                  | Exit 0; six Chromium tests, both portals and responsive student layouts                 |
| `pnpm db:validate`               | Exit 0; schema valid, still no business entities                                        |
| `pnpm audit --json`              | Exit 0; zero known vulnerabilities, 488 dependency entries audited                      |

No security test, validation rule, or audit finding was disabled or suppressed.
Tools requiring Windows process/index access ran with the agent sandbox restriction
lifted; no project security configuration was weakened.

## Development startup

`pnpm dev` started the API on 3001, administrator website on 3000, and student
website on 3002. All returned HTTP 200. The API health JSON contained exactly
status, version and UTC timestamp. The student origin was explicitly allowed by
CORS without enabling credentials. All development processes were stopped after
verification.

## Dependency and artifact cleanup verification

The retired client directory, its environment/configuration, generated bundles and
local cache were deleted after inspection. Obsolete installation folders remained
after the first install, so only project-local dependency directories were removed
and rebuilt from the updated lockfile. No global package cache was pruned or erased.

Dependency provenance checks and lockfile/local-folder inspection found no retired
client stack. The only similarly named parser packages remain required by the React
Hooks lint plugin, as documented in ../security/DEPENDENCIES.md. The cleanup audit
and retired-package command results are recorded in ADR-002.

Source searches found platform-history references only in ADR-002, the explicitly
historical Phase 1 validation file and the historical changelog entry. Current
startup instructions, CI, manifests, TypeScript configuration and architecture
describe the browser system.

## Scope and limitations

Keyboard skip navigation, response headers, browser console/runtime errors, and
360/768/1440/1920px layouts with enlarged text passed Chromium checks. Other browser
engines and physical devices were not tested. The current CSP restricts framing,
objects, base URLs and form targets; strict script/style policy remains required
before authenticated features.

Docker Desktop/PostgreSQL is not installed, so container readiness and real database
connectivity remain unverified. No database schema change needs runtime execution
in this phase. Remote GitHub Actions has not run; local results are not a claim of
remote CI success. Phase 2 has not started.
