# HostelFit

Mess Calorie & Workout Tracker for university hostel students (v1 assumes ages 18+).
Students use the responsive website to select a mess, browse published menus, log meals and workouts, record weight, and review daily and period summaries. Administrators manage catalogue revisions and menu publication in a separate website. Fastify authorizes requests and PostgreSQL preserves the historical inputs. The local administrator Research Lab runs the original MealRank scorer and three experimental architectures on fictional inputs.

For a presentation, start with the [project dossier and requirements matrix](docs/academic/project.md), [professor demonstration guide](docs/operations/PROFESSOR-DEMO.md) and [academic release and validation](docs/academic/release.md). This checkout is for trusted local development.

## Windows 11 quick start

Install Node.js **24.18 or later within 24.x**, Git, **pnpm 11.19.0**
(`npm install --global pnpm@11.19.0`), and a current browser. Use PowerShell.
Docker Desktop with Linux containers is needed only for PostgreSQL; it may be
installed before database commands and the full test suite. No platform-specific
development SDK is required.

On the release workstation, use the [verified IPv6 startup commands](docs/operations/LOCAL.md#existing-windows-database-with-an-occupied-ipv4-port) for the existing volume. For a fresh installation with IPv4 port 5432 free, use the following commands.

```powershell
pnpm install --frozen-lockfile
node scripts/setup-local.ts
pnpm db:up
pnpm db:generate
pnpm db:deploy
pnpm db:smoke
pnpm dev
```

Open the student website at <http://localhost:3002>, the admin website at
<http://localhost:3000>, and API liveness at
<http://localhost:3001/api/v1/health>. Liveness does not require a running database.

To start applications separately, use one PowerShell terminal for each:

```powershell
pnpm --filter @hostelfit/api dev
pnpm --filter @hostelfit/web dev
pnpm --filter @hostelfit/admin dev
```

The setup script generates ignored local files and a random development-only
database password and server-only CSRF secret, never prints them, and preserves
existing credentials. Existing development files receive a CSRF secret only if missing. The API reads
root `.env`; both websites read their own public-only `.env.local`. Never copy
root `.env` into a client directory.

The setup script upgrades the previous generated development URL defaults to
`localhost`. For custom development settings, include each site's exact origin
in the API allowlist. The standard setting is
`CORS_ORIGINS=http://localhost:3000,http://localhost:3002`.

Both websites use `NEXT_PUBLIC_API_URL` as the public Fastify origin. Local HTTP requires a loopback host. Rebuild after changing a public Next.js setting.

## PostgreSQL

```powershell
pnpm db:up
pnpm db:validate
pnpm db:generate
pnpm db:smoke
pnpm db:deploy
pnpm test:db
pnpm db:down
```

Compose binds PostgreSQL only to `127.0.0.1:5432`, uses a persistent named volume
and a health check. Credentials are development-only. `db:down` preserves data.
Changing `.env` credentials does not update an initialized database volume.

The business schema is migration-driven. See [data model](docs/architecture/data-model.md).
Write commands require the documented loopback hostelfit_dev database/role and
`HOSTELFIT_ALLOW_LOCAL_DATABASE_WRITES=1` in the development root `.env`. The setup
script adds this for new checkouts; add it explicitly to an existing local checkout.
`pnpm db:deploy` applies committed migrations; `pnpm db:migrate --name descriptive_name`
authors future local migrations. Never accept a drift reset without reviewing data loss.
The synthetic seed creates disabled users without usable login credentials.
`pnpm test` runs unit tests and isolated real PostgreSQL tests; keep Docker running.

## Quality commands

```powershell
pnpm format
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

Build validates shared packages, generates Prisma Client, bundles the API, and
builds both Next.js websites. Production previews use the corresponding
`pnpm --filter @hostelfit/api start`, `@hostelfit/web start`, and
`@hostelfit/admin start` commands after building.

## Repository

```text
apps/
  api/       Fastify transport and platform controls
  admin/     Next.js administrator website and browser tests
  web/       Responsive Next.js student website and browser tests
packages/
  config/    Shared strict TypeScript configuration
  contracts/ Shared Zod API contracts
  db/        Prisma configuration, lifecycle and migrations directory
  domain/    Framework-independent domain boundary
  ui/        Shared design tokens
docs/
  architecture/
  adr/
  api/
  security/
  testing/
  operations/
infra/       PostgreSQL Docker Compose
scripts/     Cross-platform local setup
.github/     Windows/Linux CI
```

Read [architecture](docs/architecture/ARCHITECTURE.md),
[menu management](docs/architecture/menu-management.md),
[profiles and goals](docs/architecture/profile-and-goals.md),
[estimator assumptions](docs/architecture/calorie-target-estimator.md),
[ADR-002](docs/adr/ADR-002-responsive-web-over-native-mobile.md),
[security](docs/security/SECURITY.md), [testing](docs/testing/TESTING.md),
[operations](docs/operations/LOCAL.md), and
[current validation](docs/testing/VALIDATION.md).

Both portals are organizational boundaries. Future authorization remains enforced
by Fastify. Menu administrators must not gain access to students' private fitness
records. Health values will be estimates; unavailable nutrition stays unknown.

## Authentication development

Run `node scripts/setup-local.ts`, `pnpm db:up`, `pnpm db:deploy`, then `pnpm dev`.
The student can register using the documented API; no login UI is built yet.
Run `pnpm auth:provision-admin` in an interactive terminal for a new administrator.
It uses hidden password input and the guarded local database, never default passwords
or silent promotion. Phase 2 synthetic identities remain disabled.

See [authentication](docs/security/authentication.md), [API](docs/api/API.md) and
[ADR-003](docs/adr/ADR-003-server-side-browser-sessions.md). Auth mutations require
Origin, JSON and X-HostelFit-Request; authenticated mutations also require CSRF.
`pnpm test` includes a real Chromium authentication harness and requires PostgreSQL
and the installed Playwright Chromium browser (`pnpm exec playwright install chromium`).
