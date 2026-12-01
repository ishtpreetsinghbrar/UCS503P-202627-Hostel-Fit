# HostelFit · Software Engineering project dossier

A hostel student often knows what the mess serves but lacks a durable record of the portion, nutrition source and personal activity used to estimate a day's intake. HostelFit joins published dining schedules with private, student-owned logs. Mess staff curate catalogue data and schedules. The student decides what to log. Estimates carry their source, version and missing-data state.

## Requirements and evidence matrix

API paths omit the shared `/api/v1` prefix. PASS denotes an implemented requirement exercised locally. The [validation report](../testing/PHASE-11-VALIDATION.md) scopes the browser and security evidence.

| Requirement                                       | Implementation                                                                                | API or entry                                                                    | Authoritative entities                                                           | Executable evidence                                                  | Status |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------ |
| Sign in, expire and revoke sessions               | AuthService and browser guards                                                                | /auth/register, login, session, logout, logout-all, change-password under /auth | User, AuthSession                                                                | auth.db.test.ts, auth-browser.db.test.ts, both live browser journeys | PASS   |
| D1 / 1.0 Profile and goal changes                 | ProfileGoalService; versioned domain estimator                                                | /profile, /goals, /calorie-target                                               | UserProfile, FitnessGoal, CalorieTargetEstimate, TargetActivation                | profile.db.test.ts, student-browser.db.test.ts                       | PASS   |
| D2 / 2.0 Select mess and read published menus     | MenuService checks visibility and operational timezone                                        | /hostels, /mess-selection, /messes/:id/menu                                     | Hostel, Mess, UserProfile, MenuVersion, MenuDay, MenuItem                        | menu.db.test.ts, both live journeys                                  | PASS   |
| D2 / 2.0 Catalogue and publication administration | ADMIN-only transactions, revision pinning, optimistic concurrency                             | /admin/foods, /admin/menu-versions, /admin/audit-events                         | FoodItem, FoodNutritionRevision, MenuVersion, AdminAuditEvent, IdempotencyRecord | menu.db.test.ts, admin-browser.db.test.ts                            | PASS   |
| D3 / 3.0 Meals and intake                         | MealService freezes trusted portion and calorie values                                        | /meals, /meals/daily-intake                                                     | MealRecord, MealRecordItem                                                       | meals.db.test.ts, student-browser.db.test.ts                         | PASS   |
| D4 / 4.0 Workouts and expenditure                 | WorkoutService records gross MET estimate and inputs                                          | /activities, /workouts, /workouts/daily-expenditure                             | ActivityDefinition, WorkoutRecord                                                | workouts.db.test.ts, student-browser.db.test.ts                      | PASS   |
| 5.0 Transparent daily comparison                  | DailySummaryService resolves target activation and groups stored local dates                  | /daily-summary, /daily-summaries                                                | TargetActivation, target and meal/workout snapshots                              | student.spec.ts, student-browser.db.test.ts, PostgreSQL suites       | PASS   |
| D5 / 6.0 Weight and progress                      | WeightService and ProgressService use historical kg entries and bounded weeks/months          | /weights, /progress/weekly, /progress/monthly                                   | WeightEntry and D1/D3/D4 records                                                 | student-browser.db.test.ts, workspaces' domain and PostgreSQL suites | PASS   |
| Original synthetic preference-ranking experiment  | Isolated, digest-checked v0.1 linear scorer                                                   | Local admin Lab and offline CLI                                                 | Reviewed JSON weights, synthetic fixtures and evaluation report                  | mealrank.test.ts, Python tests and showcase.spec.ts                  | PASS   |
| Privacy, reliability and responsive operation     | Live role and owner checks, bounded reads, CSRF, immutable snapshots, keyboard-operable forms | Guarded Fastify modules and both websites                                       | AuthSession, ownership keys, constraints and receipts                            | persistence.db.test.ts, browser, auth and menu suites                | PASS   |

## System context and use cases

```mermaid
flowchart LR
  S([Student]) --> U1[Manage private profile, goals and mess selection]
  S --> U2[Browse published food and log meals]
  S --> U3[Log workouts and weight; review progress]
  A([Provisioned administrator]) --> U4[Curate hostels, messes and nutrition revisions]
  A --> U5[Draft, publish, archive and inspect audit events]
  S --> U7[Manage optional food feedback and separate consent]
  A --> U8[Explore synthetic models in the local Research Lab]
  D([Local demonstrator]) --> U6[Inspect synthetic MealRank comparisons offline]
```

## Data flow

At context level each browser sends credentialed requests to Fastify and receives role-specific DTOs. PostgreSQL is accessible to backend services. The offline experiment has its own file boundary.

```mermaid
flowchart LR
  S[Student browser] -->|Inputs and session cookie| F[Fastify]
  A[Administrator browser] -->|Catalogue and lifecycle requests| F
  F -->|Validated owner or role scoped DTO| S
  F -->|Operational DTO| A
  F <-->|Transactional Prisma or parameterized SQL| P[(PostgreSQL)]
  F -->|Local ADMIN lab only| R[Validated synthetic scenario and pinned scorer]
  R -->|Scores and traces| F
  M[Local synthetic fixtures and approved model] --> L[Offline scorer] --> H[Local HTML report]
```

At process level, 5.0 and 6.0 derive views on demand. There is no stored daily balance.

```mermaid
flowchart LR
  Goals[1.0 Profile and goals] --> D1[(D1 profile, goals, target history)]
  Menus[2.0 Menu operations] --> D2[(D2 published schedules and revisions)]
  D2 --> Meals[3.0 Log meal] --> D3[(D3 meal snapshots)]
  D1 --> Workout[4.0 Log workout] --> D4[(D4 workout snapshots)]
  D1 --> Daily[5.0 Daily summary]
  D3 --> Daily
  D4 --> Daily
  Weigh[Record measurement] --> D5[(D5 weight history)]
  Daily --> Progress[6.0 Progress]
  D5 --> Progress
```

## Components and persistence

```mermaid
flowchart TB
  Web[Next.js student workspace] --> C[Shared request and response contracts]
  Admin[Next.js administrator workspace] --> C
  Web --> Routes[Fastify route modules]
  Admin --> Routes
  Routes --> Guards[Live session, role, origin and CSRF guards]
  Routes --> C
  Guards --> Service[Owner-scoped or ADMIN service transaction]
  Service --> Domain[Pure validation, estimators and comparison functions]
  Service --> DB[Prisma and PostgreSQL]
```

The [ER diagram and data dictionary](../architecture/data-model.md) detail foreign keys, uniqueness, delete policies, historical selection and indexes. A menu item points to one nutrition revision. A logged item stores the exact known or unavailable value used. Goal reactivation references the original estimate from a new activation event. Recorded event dates keep the timezone at the time of recording.

The following UML view follows the storage dependencies used in private meal summaries.

```mermaid
classDiagram
  class MealRecord
  class MealRecordItem
  class FoodNutritionRevision
  class CalorieTargetEstimate
  class TargetActivation
  class DailySummaryService {
    +range(context, from, to)
  }
  MealRecord "1" *-- "1..*" MealRecordItem : logged portions
  MealRecordItem --> FoodNutritionRevision : source of snapshot
  TargetActivation --> CalorieTargetEstimate : applicable estimate
  DailySummaryService ..> MealRecordItem : aggregates owned snapshots
  DailySummaryService ..> TargetActivation : resolves target by day
```

## Core sequences

```mermaid
sequenceDiagram
  actor Student
  participant UI as Student website
  participant API as Fastify
  participant DB as PostgreSQL
  Student->>UI: Submit credentials
  UI->>API: POST /auth/login
  API->>DB: Verify account and persist session digest
  API-->>UI: HttpOnly opaque-session cookie
  UI->>API: Restore CSRF token and session
  Student->>UI: Select published item
  UI->>API: POST /meals with CSRF and idempotency key
  API->>DB: Check session, lock owner, resolve published revision and store snapshot
  API-->>UI: Stored meal and completeness
  UI->>API: Read daily summary
  API-->>UI: Applicable target, intake, separate gross workout estimate
```

```mermaid
sequenceDiagram
  actor Admin
  participant Portal
  participant API
  participant DB
  Admin->>Portal: Review completed draft
  Portal->>API: Publish with reviewed If-Match and idempotency key
  API->>DB: Check ADMIN, draft state, dates and items
  API->>DB: Commit publication, audit event and receipt together
  alt Response lost
    Portal->>API: Retry same operation, token and key
    API->>DB: Find completed actor-scoped receipt
  end
  API-->>Portal: Publication status
```

Replacement currently takes two transactions. The existing request identifies one menu and one edit token. It cannot conditionally compare both old and replacement versions or roll back both transitions together. A future atomic command needs a separately reviewed two-version contract, dual version checks, one transaction and replay/overlap tests. In the current workflow, stage and inspect the replacement before archiving and check student visibility after publishing.

## Security and experiment boundaries

Argon2id verifies passwords. An opaque HttpOnly cookie supplies the credential; only its digest is persisted. The API validates live account/session state, role and owner, bounds requests and uses no-store responses. Mutation requests require the exact trusted origin, JSON, browser request header and session-bound CSRF token where applicable. Server logs omit private payloads. The frontend encodes data as text. A compromised local checkout, browser or database administrator falls outside the application-role protection. See [authentication](../security/authentication.md), [security review](../security/SECURITY.md) and [MealRank threats](../ai/AI-THREAT-MODEL.md).

The project trained MealRank v0.1 from zero weights on simulated pairwise choices. Its 48 features represent food identity, meal-period interactions and strictly earlier feedback. CPU full-batch gradient descent minimizes regularized pairwise logistic loss. Student-group and date splits separate training, validation and held-out evaluation. On 72 held-out synthetic comparisons, the original evaluation recorded 66.7% pair accuracy versus 40.3% for published order. A weak or missing history returns published order in the demo. These numbers measure the simulator. They cannot establish effectiveness for real students. The synthetic scorer receives verified artifact parameters and scenario inputs. The surrounding API checks administrator authorization against live session state. [Training procedure](../ai/TRAINING-EXPERIMENT.md) · [Model card](../ai/MODEL-CARD-MEALRANK.md).

## Testing and limitations

Pure-domain and contract tests cover calculations and DTOs. PostgreSQL tests exercise ownership, destructive-operation guards, rollback, replay and immutable history using uniquely marked disposable databases. The real-browser journeys use the built websites and live services. Controlled browser fixtures isolate rare failures such as response loss. Parity tests compare the offline scorer against Python reference outputs. Browser matrix, accessibility limits, timing observations and deployment blockers appear in the [academic release report](release.md).
