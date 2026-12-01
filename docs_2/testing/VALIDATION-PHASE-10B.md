# Phase 10B administrator portal and synthetic showcase

November 19, 2026. Validation scope is trusted local development on Windows, Chromium and Docker PostgreSQL. [Administrator website architecture and route map](../architecture/administrator-website.md) · [Offline demonstration instructions](../ai/UI-DEMO-SPECIFICATION.md) · [Security decision](../security/PHASE-8-RISK-DECISION.md).

## Administrator journeys

`pnpm test:admin-browser` starts the built administrator site on loopback port 3193 and the real Fastify API on port 3001. The PostgreSQL harness verifies locality, constructs a uniquely marked test database from migrations, seeds twice, provisions a synthetic administrator there, and removes only that database. Run this after building, separately from the student browser harness which also uses API port 3001. The tests respect the production-strength session controls and normal request limiter.

| Journey                   | Evidence                                                                                                                                                                                                                                                                                                               |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session and catalogue     | Sign in using the real API, create a hostel, rename it, create a mess under it and verify the listing. A concurrent edit through a second request makes the first token stale. The UI reports the conflict, refreshes to the committed name and permits a reviewed retry.                                              |
| Food and nutrition        | Create a food, append a revision with a synthetic source and deliberately blank calories. The history and schedule preview show the stored provenance and unavailable energy.                                                                                                                                          |
| Draft through publication | Create a mess-specific draft, add a day, pin a food revision to breakfast and inspect the schedule. Drop the successful publication response, retry from the same editor and verify the identical key and one persisted publish audit event.                                                                           |
| Archive and ownership     | A separate authenticated student selects the mess, reads the publication and logs a meal. Archiving returns the student menu read to 404. The stored meal detail is identical before and after archival. The administrator receives 403 for that student's meal, profile, workout, weight and daily-summary resources. |
| Audit and session end     | Browse a second audit page, filter by menu type and identifier, verify the archive event, sign out and revisit the protected URL. The audit API orders by event time descending and breaks ties by UUID. A database regression verifies cursor boundaries with deliberately conflicting UUID and time order.           |
| MealRank                  | Chromium opens the real generated local file, checks the approved synthetic score, keyboard-operable contribution disclosure, held-out metrics and cold-start reason. Production mode refuses generation even with the flag enabled. The production web server returns 404 for the showcase URL.                       |

## Quality gates

| Check                                                         | Result                                                                                     |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Format, lint, workspace TypeScript                            | Passed                                                                                     |
| Unit suite                                                    | 203 passed                                                                                 |
| PostgreSQL and API suites                                     | 526 passed, including the chronological audit regression                                   |
| Standard Chromium suite                                       | 15 passed, including both offline-showcase checks and the narrow-width keyboard regression |
| Live Chromium workflows                                       | One administrator journey and one retained student journey passed                          |
| Python ML regression suite                                    | 12 passed                                                                                  |
| Application builds                                            | API, administrator and student builds passed                                               |
| Prisma validation, migration status, smoke, schema comparison | Passed. Seven migrations current; no schema difference detected                            |
| Full audit                                                    | Nonzero. One MODERATE advisory for minimatch 10.2.6, GHSA-g3hv-75wg-m249                   |
| Production-only audit                                         | Zero reported advisories                                                                   |

Total: **758 distinct passing tests**. Repeated executions are counted once. The capability check required access to the existing Docker engine, the temporary database, local browser processes and the dependency registry. The old picomatch HIGH finding remains in the Phase 8 security decision. Its absence from this full audit constitutes neither remediation nor withdrawal. No audit rule or dependency changed.

## Visual and accessibility review

The live administrator test captures the overview, hostel and mess directories, food history, nutrition form, menu editor, publication and audit table. The offline browser test captures the showcase. Each runs at 1440, 768 and 360 CSS pixels. Captures are stored under the ignored local directory `.cache/phase10b/`. The fixtures are synthetic.

The desktop sidebar becomes wrapping navigation on tablet; mobile forms stack. The audit table has scoped headers and an independently scrollable, keyboard-focusable region. Testing found horizontal overflow at 360px with 200% root text size. The layout now permits the navigation grid track to shrink and the brand to wrap. A permanent focused test and the live populated audit view exercise this case. Tests also exercise the skip link, native field labels, focus transfer and keyboard expansion of model contributions. Publication uses inline confirmation, so there is no modal focus trap. Reduced-motion styling removes transitions. Manual screen-reader use, browser-native zoom across engines and independent accessibility certification remain unverified.

## Limits and handoff

The directory search filters the current page. Dashboard counts are marked as lower bounds when bounded pages have successors. Published-menu corrections retain the documented archive/publish gap. The showcase reads the unchanged SHA-256-pinned v0.1 artifact and the original synthetic evaluation report. Its experimental outputs use synthetic food IDs; they do not establish real-student preferences or nutritional values. A previously generated file remains accessible to local filesystem users. Keep generated files outside public roots.

The portal is ready for further separately approved local development. Public deployment remains prohibited. No student private-data override, destructive history operation, external AI service, pretrained model, real-student personalization or retraining was introduced.
