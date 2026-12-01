# Phase 9 · secure weight tracking and progress

Local validation on 18 November 2026. The previous [Phase 8 application report](VALIDATION.md) and [synthetic inference report](../ai/PHASE-8.5C-VALIDATION.md) remain available.

## Regression coverage

Real PostgreSQL tests exercise canonical three-place kilograms, invalid units and precision, valid and invalid measurement times, session-derived ownership, foreign and missing records, administrator rejection, revoked sessions, CSRF, private caching and rejection of unexpected query parameters. Simultaneous creation/retry produces one measurement. Competing corrections with the same version produce one success and one conflict. A receipt-write failure rolls the measurement back. Correcting and deleting a historical weight preserve the original timezone, profile weight and stored workout DTO.

Weekly and monthly reads were checked with empty, single and multiple measurements, an intermediate minimum, signed and absolute change, percentage change, chronological cursor pages, a leap-year month and exact goal interval boundaries. Existing historical-target and calorie regression fixtures now check the progress routes as well. Missing nutrition, partial intake and missing workout estimates retain distinct states. The 2400 target / 2000 intake / 500 workout example returns 400 remaining and separately reports 500.

## Local environment

Seven existing Prisma migrations reconstruct the guarded temporary test databases. Each reconstruction runs the synthetic seed twice. Development PostgreSQL passed the connection check, migration status, guarded seed and a schema comparison with the Prisma model. Phase 9 made no schema or dependency change. MealRank's generated offline preview still displayed a trained ranking and its artifact SHA-256 remained `bcff3e5c0dcaa9eb43eb3e01df8ed76001dc892d6eaac948725b12de87a980d8`.

The full audit exited nonzero with picomatch HIGH (GHSA-fc5q-39xc-vjpf) and minimatch MODERATE (GHSA-g3hv-75wg-m249). The production-only audit reported zero advisories. Neither result changes the [local-only security decision](../security/PHASE-8-RISK-DECISION.md).

## Final results

| Check                                         | Result                                                                                                    |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Repository formatting, lint and type checking | Passed                                                                                                    |
| Application tests                             | 203 unit/integration and 525 isolated PostgreSQL tests passed                                             |
| Playwright                                    | 8 passed across the student and admin websites                                                            |
| Python ML regression tests                    | 12 passed                                                                                                 |
| Total                                         | 748 automated tests passed, including 18 new PostgreSQL cases and additional assertions in existing tests |
| Workspace build                               | API, student website and admin website built successfully                                                 |
| Prisma validation, status, smoke, seed, drift | Passed, seven migrations current, no difference detected                                                  |
| Dependency audits                             | Full audit has two findings, production-only audit has zero                                               |

During implementation, PostgreSQL rejected a column alias in the initial projection. A subsequent regression run also identified a synthetic missing-estimate fixture inserted before an existing snapshot comparison. The query was corrected and the fixture was moved after that comparison. The original regression assertions remain in place. The final full database run passed. The first concurrent build/typecheck also contended over generated Prisma files; final validation ran these commands sequentially.
