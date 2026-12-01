# Phase 8 local validation

The previous [Phase 7 report](VALIDATION-PHASE-7.md) is preserved. Local-only acceptance and outstanding advisories are recorded in the [risk decision](../security/PHASE-8-RISK-DECISION.md).

The guarded migration 20261118000100_target_activation was applied. Seven migrations are current. Prisma validation, schema comparison, database smoke and synthetic seed succeeded. Four temporary databases reconstructed from the migrations and each received the seed twice.

Regression coverage includes the 2400/2000/500 comparison, T1/T2/T1 reactivation, unavailable and partial components, genuine zero, deletion, ownership, revoked sessions, admin denial, bounded queries, and immutable meal/workout snapshot reads after source changes. Browser checks inspect each production build's fixed image pattern configuration.

The production-only audit returned zero reported advisories. The full audit exited 1 with picomatch HIGH and minimatch MODERATE. This is an expected outstanding security result. Production deployment is prohibited.

Final local run: 701 tests passed (186 unit, 507 PostgreSQL/security, 8 Playwright). Formatting, lint, type checking, API build, both Next.js builds, database validation/status/smoke/seed and schema drift checks passed. No production deployment or remote CI run was performed.

## Phase 9

The [weight and progress validation report](VALIDATION-PHASE-9.md) records the private history, period-analytics, database and application checks.

## Phase 10A

The [student website validation report](VALIDATION-PHASE-10A.md) covers the built interfaces, isolated live browser workflow, security regressions and responsive evidence.

## Phase 10B

The [administrator portal validation report](VALIDATION-PHASE-10B.md) covers real publication and archive workflows, private-data isolation, cursor and retry behavior, responsive checks and the offline synthetic showcase.

## Phase 11

The [final hardening report](PHASE-11-VALIDATION.md) records the recovered worktree, dependency remediation, browser and accessibility checks, measured profile reads, database integrity and the academic demonstration handoff.
