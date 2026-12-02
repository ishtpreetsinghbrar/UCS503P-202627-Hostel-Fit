# HostelFit — Mess Calorie & Workout Tracker

**UCS503P · Software Engineering Project · Thapar Institute of Engineering & Technology, Patiala · 2026–27**

HostelFit is a **deployed, responsive web application** designed for university hostel students. It combines mess-based meal logging, calorie estimation, workout tracking and fitness progress in one platform, with a separate administrator portal for managing food catalogues and mess menus.

## Live web application

| Application | Link |
| --- | --- |
| **Student Web App** | **[Launch HostelFit Student Portal](https://hostelfit-student.vercel.app/)** |
| Administrator Web App | [Launch HostelFit Admin Portal](https://hostelfit-admin.vercel.app/) |
| Project Website & Documentation | [HostelFit GitHub Pages](https://ishtpreetsinghbrar.github.io/UCS503P-202627-Hostel-Fit/) |

The student and administrator websites are deployed on **Vercel**. Access HostelFit directly through a web browser; no mobile app installation is required. The administrator portal is intended for authorized administrators.

## Problem statement

Hostel students often eat from fixed mess menus, making generic calorie-tracking applications inconvenient for day-to-day use. Manually searching for food items, estimating portions and maintaining separate workout records can make it difficult to monitor fitness goals consistently.

HostelFit addresses this problem by connecting published mess menus with meal logging and activity tracking in a hostel-specific web application.

## Core features

### Student portal

- Select a hostel mess and browse published menus.
- Log meals and estimate calorie intake using available nutrition information.
- Record workouts and estimated calorie expenditure.
- Manage a personal profile and fitness goals.
- Record weight and review daily and period summaries.

### Administrator portal

- Manage the food catalogue and catalogue revisions.
- Maintain and publish mess menus for students.
- Access administrator-specific workflows separately from the student interface.

The local administrator Research Lab also includes the original **MealRank** scorer and three experimental architectures for exploration using fictional inputs. This is a local research feature, not a claim of public deployment.

## System workflow

```mermaid
flowchart LR
    A[Student profile and goals] --> B[Select mess]
    B --> C[Browse published menu]
    C --> D[Log meals]
    A --> E[Log workouts]
    D --> F[Daily and period summaries]
    E --> F
    G[Record weight] --> F
    H[Administrator] --> I[Manage catalogue and publish menus]
    I --> C
```

Calorie values are estimates. Intake minus logged exercise expenditure is an activity-adjusted intake figure, not a complete measure of the body's energy balance. Missing nutrition information remains unknown rather than being treated as zero.

## Technology stack

| Layer | Technology |
| --- | --- |
| Student & administrator websites | Next.js, React, TypeScript |
| Backend API | Node.js, Fastify |
| API contracts | Zod |
| Database | PostgreSQL |
| Database access & migrations | Prisma |
| Package management | pnpm |
| Local database environment | Docker Compose |
| Browser testing | Playwright |
| Continuous integration | GitHub Actions |
| Web application hosting | Vercel |
| Project documentation hosting | GitHub Pages |

## System architecture

```mermaid
flowchart TD
    S[Student web app - Next.js] -->|API requests| A[Fastify API]
    M[Admin web app - Next.js] -->|Authorized API requests| A
    A --> P[Prisma data access]
    P --> D[(PostgreSQL)]
```

The two websites use shared API contracts. Authorization is enforced by the API rather than by the client interface alone. PostgreSQL preserves historical inputs. The diagram represents the application's logical architecture; it does not specify the hosting provider for the API or database.

## Software engineering diagrams

The project includes UML and data-flow models documenting system behaviour, data relationships and deployment design. Open a PDF directly or browse its diagram folder for the available files.

| Diagram | Description | Link |
| --- | --- | --- |
| Use Case | Actors and system functions | [View PDF](docs/Diagrams/Use_Case_Diagram/Use_Case_Diagram.pdf) |
| DFD Level 0 | System context | [View PDF](docs/Diagrams/Data_Flow_Diagrams/DFD_Level_0.pdf) |
| DFD Level 1 | Processes and data stores | [View PDF](docs/Diagrams/Data_Flow_Diagrams/DFD_Level_1.pdf) |
| DFD Level 2 | Detailed process decomposition | [View PDF](docs/Diagrams/Data_Flow_Diagrams/DFD_Level_2.pdf) |
| Activity | User workflows and decisions | [Browse diagram](docs/Diagrams/Activity_Diagram/) |
| Class | Classes, attributes and relationships | [Browse diagram](docs/Diagrams/Class_Diagram/) |
| ER | Entities and data relationships | [Browse diagram](docs/Diagrams/ER_Diagram-/) |
| Sequence | Time-ordered object interactions | [Browse diagram](docs/Diagrams/Sequence_Diagram/) |
| Collaboration | Numbered object communications | [Browse diagram](docs/Diagrams/Collaboration_Diagram/) |
| Deployment | Execution environments and hosting model | [Browse diagram](docs/Diagrams/Deployment_Diagram/) |

[Browse all diagram files](docs/Diagrams/). Some design artifacts may describe earlier prototype stages; consult the current architecture documentation for implementation details.

## Project documentation

- [Project dossier and requirements matrix](docs/academic/project.md)
- [Professor demonstration guide](docs/operations/PROFESSOR-DEMO.md)
- [Academic release and validation](docs/academic/release.md)
- [System architecture](docs/architecture/ARCHITECTURE.md) · [Data model](docs/architecture/data-model.md) · [API documentation](docs/api/API.md)
- [Menu management](docs/architecture/menu-management.md) · [Profiles and goals](docs/architecture/profile-and-goals.md) · [Calorie estimator assumptions](docs/architecture/calorie-target-estimator.md)
- [Security](docs/security/SECURITY.md) · [Authentication](docs/security/authentication.md)
- [Testing guide](docs/testing/TESTING.md) · [Validation results](docs/testing/VALIDATION.md)
- [Local development guide](docs/operations/LOCAL.md)
- [GitHub releases](https://github.com/ishtpreetsinghbrar/UCS503P-202627-Hostel-Fit/releases)

## Repository structure

```text
apps/
  web/          Student Next.js website
  admin/        Administrator Next.js website
  api/          Fastify backend API
packages/
  config/       Shared TypeScript configuration
  contracts/    Shared Zod API contracts
  db/           Prisma and database migrations
  domain/       Framework-independent domain logic
  ui/           Shared design tokens
docs/           Project documentation and diagrams
infra/          PostgreSQL Docker Compose setup
scripts/        Local development setup
.github/        CI workflows
```

## Local development

The live portals above do not require these installation steps. Use the following only for trusted local development.

**Prerequisites:** Node.js 24.18 or later within 24.x, Git, pnpm 11.19.0, Docker Desktop with Linux containers, and a current browser.

For a fresh Windows installation with port 5432 free, run these commands from the repository root in PowerShell:

```powershell
npm install --global pnpm@11.19.0
pnpm install --frozen-lockfile
node scripts/setup-local.ts
pnpm db:up
pnpm db:generate
pnpm db:deploy
pnpm db:smoke
pnpm dev
```

| Local service | Address |
| --- | --- |
| Student website | http://localhost:3002 |
| Administrator website | http://localhost:3000 |
| API liveness | http://localhost:3001/api/v1/health |

For an existing database or an occupied IPv4 port, follow the [verified local startup instructions](docs/operations/LOCAL.md#existing-windows-database-with-an-occupied-ipv4-port). To provision a local administrator, follow the [authentication guide](docs/security/authentication.md) and run `pnpm auth:provision-admin` interactively.

The setup script generates development-only credentials and local environment files. Never commit credentials or copy the server `.env` into a client directory. The websites use `NEXT_PUBLIC_API_URL` for the public API origin; rebuild after changing public Next.js configuration. Local database writes require the documented development database/role and `HOSTELFIT_ALLOW_LOCAL_DATABASE_WRITES=1`. Review migrations before resetting any database. `pnpm db:down` preserves the database volume.

## Testing and quality assurance

The project includes unit, database and browser testing workflows. See the [testing documentation](docs/testing/TESTING.md) and [validation records](docs/testing/VALIDATION.md) for verification details.

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
pnpm db:validate
pnpm audit --json
```

Keep PostgreSQL running for database-dependent tests. The local authentication harness requires Playwright Chromium. These commands document the testing process; they do not assert that every test has passed.

## Project team

| Name | Roll number | Primary area |
| --- | --- | --- |
| Aarush Sareen | 1024160027 | Requirements, presentation and backend planning |
| Ishtpreet Singh Brar | 1024160022 | Documentation, data design and integration |
| Dhruv Singla | 1024160007 | UI planning, use-case design and implementation |

## Project status

**Web application deployed.** HostelFit provides separate student and administrator web experiences, supported by a documented software architecture and software engineering artifacts. The application is designed for university students aged 18+ and provides estimated nutrition and fitness information, not medical advice.

---

**HostelFit · UCS503P Software Engineering · 2026–27**

[Student Web App](https://hostelfit-student.vercel.app/) · [Admin Web App](https://hostelfit-admin.vercel.app/) · [Project Website](https://ishtpreetsinghbrar.github.io/UCS503P-202627-Hostel-Fit/) · [Repository](https://github.com/ishtpreetsinghbrar/UCS503P-202627-Hostel-Fit)
