# Phase 13A local validation

The preference foundation passed its local acceptance checks. See the [research design, API, export format and student instructions](../ai/PHASE-13A-PREFERENCES.md).

| Final suite                                                                          | Passed | Failed |
| ------------------------------------------------------------------------------------ | -----: | -----: |
| TypeScript unit tests                                                                |    210 |      0 |
| PostgreSQL and API security integration tests                                        |    532 |      0 |
| Built-site student and administrator Chromium journeys                               |      2 |      0 |
| Playwright, including Chromium, Firefox, WebKit, accessibility and responsive checks |     48 |      0 |
| Python MealRank and feature parity tests                                             |     13 |      0 |
| Total executions                                                                     |    805 |      0 |

Formatting, lint, type checking and builds for all three applications passed. Earlier formatting and lint failures were corrected. The original Playwright readiness collision prevented that attempt from starting tests. The permanent test configuration binds its servers to dedicated numeric loopback ports, refuses reuse and verifies both portal titles. The real login journeys verify identity before sign-in on the normal localhost origins. Neither suite requires widening CORS.

The eight development migrations are current. Prisma detected no schema drift. The preference migration was applied first on temporary PostgreSQL databases. An existence-only query confirmed active provisioned accounts of both roles and zero eligible research observations. Authentication was exercised with synthetic accounts stored only in guarded temporary databases. The development accounts and their passwords were not used as test fixtures.

The indexed v0.1 artifact matched SHA-256 `bcff3e5c0dcaa9eb43eb3e01df8ed76001dc892d6eaac948725b12de87a980d8`. The benchmark remains synthetic. Only synthetic fixtures were exported during validation. Participant provenance, withdrawal handling for external copies, sufficient data for independent evaluation and approval remain prerequisites for future shared training. No training run or public deployment was initiated.
