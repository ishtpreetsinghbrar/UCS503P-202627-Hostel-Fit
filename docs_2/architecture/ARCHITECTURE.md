# Architecture

HostelFit runs as two responsive Next.js websites, one Fastify modular monolith and PostgreSQL. The [project dossier](../academic/project.md) maps the implemented use cases, role boundaries and test evidence. See ADR-002 for the web decision.

```mermaid
flowchart LR
  Student[Student browser] --> Web[Next.js student website]
  Browser[Admin browser] --> Admin[Next.js administrator website]
  Web -->|HTTPS, HttpOnly cookie sessions| API[Fastify API /api/v1]
  Admin -->|HTTPS, HttpOnly cookie sessions| API
  API -->|Prisma persistence and sessions| DB[(PostgreSQL)]
```

The API exposes liveness, authentication, private profile/goal/target workflows,
student mess selection/menu reads and ADMIN operational menu management. Liveness remains independent of database
readiness; authentication uses Prisma sessions and live user state. The API owns its
client lifecycle and disconnects on shutdown.
Client shells import the shared API version and design tokens without importing
server configuration. HTTPS termination is a production deployment responsibility;
local loopback development uses HTTP.

## Layers and dependency direction

- Transport validates request contracts, resolves the authenticated actor, and
  invokes application services. HTTP handlers do not implement business rules.
- Application coordinates use cases, ownership checks, transactions and idempotency.
- Domain holds pure invariants and algorithm interfaces, with no framework/ORM imports.
- Application services use Prisma transactions for persistence; no artificial repository interface is required for the current workflows.

These are logical boundaries inside one API process, not network services. Health
is a platform endpoint and needs no artificial repository or application service.
Empty application/persistence directories are intentionally not created before use.

## Implemented DFD mapping

| Process    | Module                        | Store              | Ownership                                            |
| ---------- | ----------------------------- | ------------------ | ---------------------------------------------------- |
| Supporting | Identity & Access             | User / AuthSession | Trusted provisioning; no public role assignment      |
| 1.0        | Profile & Fitness Goals       | D1                 | Current student                                      |
| 2.0        | Hostel / Mess Menu            | D2                 | Authenticated published read; permitted admin writes |
| 3.0        | Meal Logging & Intake         | D3                 | Current student                                      |
| 4.0        | Workout Logging & Expenditure | D4                 | Current student                                      |
| 5.0        | Daily Calorie Balance         | Derived reads      | Current student                                      |
| 6.0        | Weight & Progress             | D5                 | Current student                                      |

Application services coordinate related
tables within transactions. ADMIN authorizes catalogue and menu management only.

## Workspace boundaries

Applications consume source-exported internal TypeScript packages through their
bundlers. API esbuild bundles internal contracts and leaves framework dependencies
external. Both Next.js applications transpile shared packages.
These internal packages are private, not independently published libraries.

ESLint prohibits framework/server imports in domain/contracts/UI and database/API
imports in clients. This is a practical guardrail, not a security sandbox; code review
must also reject relative-path boundary bypasses and accidental secret serialization.

## Locked scope

V1 assumes 18+, responsive websites, email/password authentication,
trusted admin provisioning, date-based menus of arbitrary cycle length, UTC instants
with local date/timezone context, and provenance/estimated/unavailable nutrition status.
The offline synthetic AI experiment runs separately from both websites. Uploads, wearables, cloud hosting and offline synchronization are outside this implementation.
Local/demo email verification need not block use; recovery may be deferred. No data
collection or calorie algorithms are introduced by Phase 1.

Phase 2 implements the [data model and invariants](data-model.md), migrations, synthetic
seed and real PostgreSQL tests. Phase 3 now implements [secure authentication](../security/authentication.md);
Phase 4 adds [profile services](profile-and-goals.md) and the independently tested
[target estimator](calorie-target-estimator.md). Phase 5 adds [menu management](menu-management.md).
Phase 6 adds [meal logging and intake](meal-logging.md). Phase 7 adds [workout logging](workout-logging.md). Phase 8 adds [daily summaries](daily-summary.md), Phase 9 adds [weight and progress](weight-and-progress.md), and both [student](student-website.md) and [administrator](administrator-website.md) portals use these APIs.

## HostelFit Intelligence design

Phase 8.5A proposes preference ranking over D2 published menus and intent routing to existing student reads. The [research design and readiness gates](../ai/PHASE-8.5A-READINESS.md) describe future work. The project subsequently trained MealRank on synthetic pairs and implemented [offline local inference](../ai/INFERENCE-ARCHITECTURE.md). The intent classifier remains a design.

## Private progress analytics

The weight service handles versioned measurement mutations. Weekly and monthly reads reuse the daily-summary query, a bounded weight projection and a goal-interval lookup within one student transaction. See [weight and progress](weight-and-progress.md).
