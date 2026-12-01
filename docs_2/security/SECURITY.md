# Security baseline

Phase 8 is conditionally accepted for trusted local development. The full audit retains two development dependency advisories. Public production deployment remains prohibited. See [current risk decision](PHASE-8-RISK-DECISION.md) and the [prior review](PHASE-8-GATE.md). Summary reads require a live ACTIVE STUDENT session, owner-scoped SQL and private no-store responses.

HostelFit's Fastify API is authoritative for both Next.js browser applications.
Phase 3 implements authentication; Phase 4 adds private student profile/goal/target workflows.
Phase 5 adds role-separated operational catalogue/menu management and private mess selection.
See [authentication policy](authentication.md) for hashing, sessions, CSRF, rate
limits, provisioning, races and known limitations.

## Established controls

- Strict shared Zod auth contracts reject privileged/unknown fields; explicit DTOs
  exclude database models and credentials.
- Argon2id passwords and high-entropy opaque sessions; PostgreSQL stores only session
  digests. Live status/role/expiry/revocation checks prevent stale authorization.
- HttpOnly, host-only, SameSite=Strict cookies; Secure and __Host- prefix in production.
- Explicit credentialed CORS, unsafe-method Origin/JSON/header verification and
  session-bound constant-time HMAC CSRF checks.
- Existing global limits plus IP/account auth throttles and bounded password work.
- Atomic password/security-state revocation and transaction revalidation for sensitive
  mutations. Trusted provisioning cannot silently promote existing users.
- Role guards plus independent student-owner guard. ADMIN means menu administration,
  never unrestricted access to student fitness data.
- Safe errors, generated request IDs, no-store responses, minimized logs and explicit
  secret redaction. No request bodies, emails, raw exceptions or credential headers
  are logged by the application.
- Strict client/server import guardrails; server/database configuration is never
  serialized into Next.js pages. No browser token persistence.
- Fastify security headers, 16 KiB body limits, timeouts, loopback defaults and no
  forwarded-IP trust. Browser shells retain nosniff, no-referrer, DENY and restricted
  Permissions-Policy headers.
- Database ownership/composite FKs, historical snapshots, finite numeric checks and
  guarded local migrations/seed/tests remain. Menu deletion cannot erase meals.
- Dependency pins/audit, Windows/Linux quality CI, real PostgreSQL and browser tests.

## Production deployment boundaries

Phase 5 ADMIN writes require live role/session revalidation, Origin/JSON/CSRF and
strict allowlisted contracts. If-Match protects catalogue/draft edits and all menu
child changes. Publish/archive commit immutable lifecycle state, actor-scoped
idempotency receipts and typed audit events atomically. Student DTOs omit admin
notes, audit metadata and unpublished revisions. No deletion or private-student
superuser route is introduced. Bounds cover request bodies, lists and authoring
collections. See [menu management](../architecture/menu-management.md).

Current CSP blocks objects, cross-origin base/form targets and framing but does not
restrict all scripts/styles. Strict nonce/hash CSP must be implemented and tested
with the authenticated frontend before shipping product flows. HttpOnly is not an
XSS defense for requests made in a victim's browser context.

Use HTTPS and same-site frontend/API deployment. Configure least-privilege database
roles, backups, retention, monitoring and distributed/edge throttles before multiple
replicas. In-process limits reset on restart; behind a shared proxy all requests
currently share its IP. Review an exact trusted-proxy policy before changing this.
Do not disable TLS validation or use the development database-owner role in production.

Registration may reveal duplicate email existence through its safe 409 response;
login does not distinguish unknown, wrong-password or disabled accounts. No MFA,
recovery, email verification, breached-password screening or device/session UI is
implemented. Absolute session expiry bounds a stolen cookie's lifetime; server
revocation invalidates it earlier. Session-retention maintenance is deferred.

Student fitness data remains private. Future routes must enforce current authenticated
ownership for every query and transaction, irrespective of client screens or ADMIN
role. Phase 4 revalidates sessions under the user lock, enforces strict profile fields,
uses trusted server calculations and preserves immutable private snapshots. Medical
history and unrelated health information remain outside the model.

## Phase 6 meal privacy

MealService revalidates STUDENT/ACTIVE/live-session state under the User lock for
creation, detail, list, daily intake and deletion. ADMIN is denied throughout.
Strict contracts reject client calories, owner IDs and snapshots. Trusted selection
must match the active selected mess, published date and period; shared catalogue/menu
locks serialize publication history with logging. Only immutable snapshots drive
history/intake. Actor-scoped receipt replay is authorized before returning a result.

POST/DELETE require exact Origin, JSON, custom request header and CSRF. DELETE is
explicitly included in CORS; no wildcard origin or credential exception is added.
Foreign-ID reads return 404; deletes return uniform 204 without affecting the foreign
row. Create replay after deletion conflicts instead of resurrecting private data.
Bounded selections/history, decimal-only totals, safe errors and body-free logs are
covered by real PostgreSQL security tests. See [meal architecture](../architecture/meal-logging.md).

## Phase 7 workout security and privacy

All activity/workout routes require STUDENT. Every workout query/mutation is scoped
to the current owner and revalidates ACTIVE/live-session state under the existing
User lock. ADMIN has no private workout bypass. Foreign detail IDs return the same
404 as absent IDs; foreign/missing/owned deletion returns a uniform safe 204.

Clients cannot choose weight, coefficients, calorie output, ownership or estimator
metadata. The server reads locked profile/activity inputs and persists one immutable
snapshot atomically with its actor-scoped receipt. Activity changes lock against
in-flight logging; profile/security changes use the existing user lock. Replay is
authorized and cannot resurrect deleted records. Correction does not edit snapshots.

POST/DELETE preserve exact Origin, CSRF, JSON, custom-header and credentialed CORS
policies. Payloads, duration, history and catalogue pages are bounded. Operational
logs omit weight, activity choices, bodies, cookies and CSRF. Error envelopes omit
SQL/Prisma internals. Metabolic coefficients are general estimates, not individualized
health advice. See the [estimator and Phase 8 double-counting boundary](../architecture/workout-expenditure-estimator.md).

## Phase 9 privacy boundary

Weight and progress handlers derive ownership from the live session, require ACTIVE STUDENT both at the route and in the transaction, and use private, no-store responses. Administrator status grants no access to these records. All lookups and writes include the owner. Writes require the existing CORS/origin and CSRF checks. Logs omit request URLs, measurement bodies and progress responses. No private analytics is shared with MealRank. The Phase 8 local-only deployment decision continues to apply.

## Phase 10B administrative website

The [administrator website](../architecture/administrator-website.md) uses the existing session and ADMIN-only routes. Administrative menu previews return the pinned catalogue revision through an existing read endpoint. The live browser regression checks denied private student reads, optimistic concurrency, transition replay and snapshot preservation after archive. MealRank remains an opt-in offline synthetic generator. The Phase 8 trusted-local-only decision continues to apply.
