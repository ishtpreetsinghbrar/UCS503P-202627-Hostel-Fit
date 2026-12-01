# Phase 8.5C validation · 18 November 2026

**Scope.** The original 1,940-byte MealRank v0.1 artifact was loaded unchanged into the API workspace. The preview uses only synthetic fixtures and runs offline. The demo has no route in Fastify or Next.js. Its numbers are simulator outputs. Phase 8.5B's accuracy measurements do not establish real-world performance.

## Reproduction and checks

| Check                                    | Observed result                                                                                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pnpm test                                | 203 unit/integration and 507 guarded PostgreSQL tests passed. Database groups passed 211, 101, 95 and 100 cases. Temporary reconstruction and repeated seed succeeded.                                                              |
| pnpm db:up and pnpm db:smoke             | Existing Docker container healthy and Prisma connection check passed. The restricted first attempt could not verify PostgreSQL identity. The same guard passed with local access.                                                   |
| pnpm build                               | API, student website and admin website built.                                                                                                                                                                                       |
| pnpm audit --json                        | Nonzero. picomatch 4.0.7 HIGH (GHSA-fc5q-39xc-vjpf) and minimatch 10.2.6 MODERATE (GHSA-g3hv-75wg-m249). No package or lockfile update in this phase.                                                                               |
| pnpm audit --prod --json                 | Zero reported advisories. Existing vendored-code caveat remains.                                                                                                                                                                    |
| Python unittest discovery under ml/tests | 12 passed.                                                                                                                                                                                                                          |
| Python/TypeScript conformance            | All six frozen examples passed with exact candidate order and absolute tolerance 1e-12 for each score and pairwise sigmoid. Regeneration produced structurally identical JSON. Python and TypeScript both rejected invalid vectors. |
| Offline Chromium preview                 | Three scenarios rendered at 360px without horizontal overflow, native disclosure opened from the keyboard and the browser made zero HTTP requests.                                                                                  |

The fixtures cover ordinary warm and cold inputs, exact ties, a near tie, numerical limits, an empty list and one candidate. The test suite also checks the feature encoder against the Python breakfast score, contribution signs, deterministic results, strict input and artifact rejection, order-preserving fallbacks, explicit environment gates, safe errors and absent production demo/update routes. The model has no account lookup, storage handle or outbound client.

The repository formatting, lint and type checks passed. All eight existing Playwright tests passed with the installed browser and local loopback access. The application total is 718 including browser tests, up from 701. Including the 12 Python tests gives 730 passing automated tests. The separate offline browser preview check is excluded from that total.

## Files

- API scorer and adapter under `apps/api/src/modules/mealrank/{model,demo}.ts`; local entry point `apps/api/scripts/mealrank-demo.ts`.
- Tests under `apps/api/test/mealrank.test.ts`, `apps/api/test/mealrank-goldens.json` and `apps/api/src/app.test.ts`. Regenerate the fixture using `ml/scripts/inference_goldens.py`.
- Phase documents in this directory cover [architecture](INFERENCE-ARCHITECTURE.md), [compatibility](FEATURE-COMPATIBILITY.md), [security](INFERENCE-SECURITY.md), [demo reproduction](UI-DEMO-SPECIFICATION.md) and this validation record.
- Prettier excludes local experiment outputs and byte-pinned reference artifacts. The existing evaluation plan, training plan, Phase 8.5B report and ML config received formatting-only changes.

## Readiness

The offline synthetic demonstration is suitable for a local project review. Real-menu ranking needs a consented preference dataset, compatible catalogue vocabulary, independent real-world evaluation and reviewed release provenance. Public deployment remains prohibited under the [security decision](../security/PHASE-8-RISK-DECISION.md). External inference, pretrained weights, real user data, nutrition generation, calorie formula changes and new data-access permissions are outside this implementation. No retraining, intent-classifier work or Phase 9 feature was started.
