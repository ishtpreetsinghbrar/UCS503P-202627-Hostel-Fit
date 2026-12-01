# Local operations

Use Windows 11 PowerShell, Node 24.x, pnpm 11.19.0, Git and a current browser.
Docker Desktop with Linux containers remains the local PostgreSQL option and may
be installed before the full test suite and database commands. No other platform SDK is required.
Docker's healthcheck runs inside the container; host commands are cross-platform.

Ports: administrator website 3000, API 3001, student website 3002, PostgreSQL 5432.
All servers bind to loopback by default. Run `pnpm dev` for the three applications,
or the README's filtered commands in separate terminals. Ctrl+C stops the dev
processes; confirm Windows' batch-termination prompt if shown. The built API drains
Fastify on SIGINT/SIGTERM with a ten-second deadline. Future database modules must
register disconnect callbacks on Fastify close.

Run `node scripts/setup-local.ts` to migrate the previous generated loopback URL defaults.
Custom allowlists are preserved. For the standard local setup, allow exactly
`http://localhost:3000,http://localhost:3002` and set both websites' public API
URL to `http://localhost:3001`. Restart the API and websites after changes.
Rebuild Next.js when using a production build, which embeds public variables.

Check which process owns a busy port before stopping anything. PostgreSQL's named
volume survives `pnpm db:down`; do not erase it merely to fix credentials.
Use `docker compose --env-file .env -f infra/compose.yaml ps` for readiness.
Do not share expanded Compose configuration: it contains credentials.

OneDrive can lock generated/install files. Close competing processes or pause sync
if needed; do not weaken checks. Package cleanup is restricted to this repository;
never prune or erase a global package store to maintain one project.
No cloud deployment, production database or automatic migration is configured.

## Phase 2 database operations

Run `pnpm db:up`, `pnpm db:deploy`, `pnpm db:smoke` and `pnpm test:db`. Use the optional `pnpm db:seed` only for an intended synthetic fixture database.
The seed is explicitly synthetic; disabled users have no usable credentials.
Existing local `.env` files need `HOSTELFIT_ALLOW_LOCAL_DATABASE_WRITES=1`.
Only NODE_ENV development/test, literal loopback on port 5432, the hostelfit_dev
role/database, matching Compose variables and no URL overrides pass the write guard.
Remote, production and arbitrary database targets are refused. Do not rename a
production connection to bypass this guard. See the data model for the complete policy.

Tests create and later drop only a uniquely marked temporary local database. They
apply migrations and seed twice before transaction-isolated tests. No reset command
or broad test-data cleanup operates on the development database. If interrupted,
identify a leftover test database and its marker manually; never drop by prefix alone.
The development role requires CREATE DATABASE and btree_gist installation privileges.

If Docker Desktop was installed during an existing terminal session, reopen the
terminal to refresh PATH. On this workstation its per-user binary is under
`$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin`; use that verified location
for the current session if needed. Keep PostgreSQL volume and global pnpm store intact.

## Phase 3 authentication

`node scripts/setup-local.ts` adds a random server-only CSRF secret only if absent
from an existing development .env; it does not overwrite credentials. Apply the
auth migration with `pnpm db:deploy`. Use `pnpm auth:provision-admin` interactively
for a new administrator; password entry is hidden, confirmed and never an argument.
Use the public register endpoint for a student. Seed users stay disabled.
Production requires a separately generated CSRF_SECRET and HTTPS allowlisted origins;
unsafe cookie configuration is rejected. No production provisioning bypass exists.

Install Chromium before `pnpm test`: the real PostgreSQL suite now also runs a
test-only browser harness. The Windows/Linux quality jobs retain shell browser tests;
the Linux database job installs Chromium and runs authentication browser security.

## Existing Windows database with an occupied IPv4 port

On the academic release workstation a separate native PostgreSQL installation listens on 127.0.0.1:5432. Docker reported the HostelFit database healthy internally but showed no active host port. An IPv4 client therefore reached the other server. The existing container uses the hostelfit_postgres_data volume and the hostelfit_default network. The optional relay joins that network without mounting the database volume and forwards TCP only from [::1]:5432 to postgres:5432. Database authentication and the local write guard still apply. The relay uses the same pinned Postgres image, its bundled netcat, a read-only root filesystem and dropped capabilities.

For this existing installation, start Docker Desktop, then use PowerShell from the project root:

```powershell
docker start hostelfit-postgres-1
docker compose -f infra/ipv6-relay.yaml up -d
pnpm db:smoke
pnpm db:status
$env:HOSTELFIT_MEALRANK_DEMO = '1'
pnpm dev
```

The ignored root .env on this workstation already points to the relay. When applying this specific workaround elsewhere, first confirm the existing container, volume, network and IPv4 conflict. Change only the hostname in its existing DATABASE_URL from 127.0.0.1 to [::1], preserving the password, port and database. Keep both browser origins and the API on localhost. For a normal fresh installation with IPv4 free use the standard Compose setup; it needs no relay.

Stop the three websites/API development processes with Ctrl+C in the terminal running pnpm dev. To stop the database for this installation while retaining both the container and its volume:

```powershell
docker compose -f infra/ipv6-relay.yaml stop
docker stop hostelfit-postgres-1
```

For a newly provisioned demonstration administrator, run `pnpm auth:provision-admin` interactively after the database check. Existing accounts keep their credentials. For clean demonstrations with throwaway identities, use `pnpm test:student-browser` and `pnpm test:admin-browser` sequentially with development application ports free. Their harness creates and removes its own marked database.
