# Authentication and session security

Phase 3 implements browser authentication in Fastify. Both Next.js websites remain
shells. No profile, menu, meal, workout, calorie or progress functionality is added.
See [ADR-003](../adr/ADR-003-server-side-browser-sessions.md) and the
[implemented API](../api/API.md).

## Passwords and registration

Passwords use Argon2id version 19, 64 MiB memory, three passes, parallelism one and
32-byte output with a fresh library-generated salt. The pinned node-argon2 package
formats/verifies PHC strings. Tests use exactly the same profile; no environment
setting can select weak test parameters. At most four password operations run
concurrently per process; excess work receives AUTH_BUSY (503), with no unbounded
queue. Unknown accounts use a precomputed dummy Argon2id hash with the same profile.
Disabled accounts still take the verification path and return the same generic
login error as unknown accounts or incorrect passwords.

Policy: 15–128 Unicode code points, at most 512 UTF-8 bytes, no arbitrary composition
requirements. Spaces, symbols, Unicode and password managers are supported. Passwords
are neither trimmed, normalized nor truncated. Lone surrogates are rejected. The
16 KiB HTTP body limit and credential-field limits apply before expensive hashing.
There is no reversible password encryption, pepper or client-selected cost profile.
See [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
and [node-argon2](https://github.com/ranisalt/node-argon2).

Registration accepts only email/password. Email is trimmed, syntax-checked, limited
to 254 characters after trimming, and normalized to lowercase using the established
PostgreSQL lower(btrim(email)) policy. Provider-specific aliases are not rewritten.
Internationalized email syntax is limited to the shared Zod email validator; Unicode
passwords are supported. Strict contracts reject every extra field, including role,
status, passwordHash and ownership fields. The server explicitly creates ACTIVE
STUDENT identities; it never spreads client input into a Prisma record.

Registration returns a safe identity DTO and does not establish a session. Duplicate
normalized emails, including races, become a generic registration rejection (409),
not a database error. This permits registration-based existence inference; login
failures remain generic. Email ownership is not verified in v1 and must not be used
as proof for privileged actions. No fake verification or password-reset flow exists.

## Sessions and cookies

Login generates 32 cryptographically random bytes encoded as 43 base64url characters.
Only SHA-256(raw credential) is stored in AuthSession. Raw credentials are never
returned in JSON, logged or persisted in frontend storage. They exist transiently
in server memory and in the browser's HttpOnly cookie. Every successful login creates
a new credential and session; supplied cookies cannot fix the authenticated session.

The production cookie is __Host-hostelfit_session: HttpOnly, Secure, SameSite=Strict,
Path=/, no Domain. Development uses hostelfit_session with the same attributes except
Secure may be false only for a loopback-bound API and loopback browser origins. A
production setting that disables Secure is rejected. Cookie values contain no role,
email, password or profile information. Use TLS and same-site deployment topology,
for example HTTPS app/admin/API subdomains of the same registrable domain. Unrelated
cross-site domains are intentionally unsupported by SameSite=Strict. Cookie ports
are not isolated; do not treat unrelated local services as a production trust boundary.

SESSION_TTL_SECONDS controls absolute lifetime: default 86400 seconds (24 hours),
validated range 900–604800 seconds. ADMIN lifetime is capped at 28800 seconds (8 hours).
Cookie Max-Age and stored expiry use the same server-selected lifetime. There is no
sliding renewal, idle-touch write, refresh token or JWT. Family/rotation columns remain
available but are not used for automatic rotation. Expired rows cannot authenticate;
operational row retention/cleanup remains a future task.

Each authentication request validates the credential shape, hashes it, and checks
current session expiry/revocation and current user status/role in PostgreSQL. Only a
minimal userId/role/sessionId context is attached. No authorization truth comes from
a client claim or stale token. The identity endpoint returns only id/email/role.

Logout revokes the current server session and clears the cookie. Absent, malformed,
expired or already-revoked sessions are safely cleared; unexpected database failures
are not misreported as successful logout. Logout-all revokes every session belonging
to the current actor, including the current browser. Both operations use server-owned
identity and reject userId input. Password change verifies currentPassword, hashes
newPassword, updates the password and revokes all sessions atomically. The browser
cookie is cleared and login is required again.

## Concurrency and security-state changes

Login verifies the expensive password outside the transaction, then locks the user
row and rechecks the current hash/status before inserting a session. It cannot issue
a session using credentials changed during verification. Logout-all and password
change acquire the same user lock and revalidate the authenticated session inside
the transaction. Competing password changes cannot both apply the old password.

Migration 20260908000300_auth_security_state adds automatic revocation on passwordHash,
status or role changes. Disable followed by reactivation never resurrects old sessions.
Trusted role changes are permitted only if they do not violate existing student-owned
records or administrator audit history; public role assignment remains impossible.
This replaces Phase 2's blanket immutable-role rule while retaining privacy constraints.
A changed role requires a fresh login. No public role-change operation is implemented.

Concurrent requests are ordered by their database reads/locks. An identity read already
in flight can complete after logout; future sensitive writes must revalidate within
their transaction, as the implemented password/logout-all operations do. A new login
serialized after logout-all is a new credential-authenticated operation, not an old
session escaping revocation. PostgreSQL remains authoritative across API processes.

## CSRF, Origin and CORS

All unsafe auth methods require an exact configured Origin, application/json (optional
UTF-8 charset) and X-HostelFit-Request: 1. Missing Origin is rejected; there is no
implicit internal/test bypass. Login and registration use this preflight-requiring
header plus strict Origin/JSON checks to prevent login/registration CSRF without
creating unauthenticated sessions. Allowed origins are trusted frontend code origins.

Authenticated mutations additionally require X-CSRF-Token. GET /api/v1/auth/csrf
returns a hex HMAC-SHA-256 of a domain-separated session UUID, keyed by the independent
32-byte SERVER-ONLY CSRF_SECRET. The token contains no raw authentication credential.
Comparison validates shape/length and uses timingSafeEqual. It is specific to one
session; another session's token fails. After revocation or expiration, authentication
fails before token validation. CSRF-secret rotation invalidates existing CSRF tokens;
clients can obtain a new token with an otherwise valid session. No frontend-readable
session cookie or double-submit authentication secret is introduced.

CORS enables credentials only for exact allowlisted origins, methods GET/POST, and
Content-Type/X-CSRF-Token/X-HostelFit-Request headers. Disallowed origins receive a safe
403 without reflected CORS headers. Production origins require HTTPS and a nonempty
allowlist. Requests use credentials: include. CORS, SameSite, Origin checks and CSRF
are complementary controls; none grants application permission. All responses retain
Cache-Control: no-store and existing platform security headers.

## Rate limiting and resource controls

The existing global 100 requests/minute/IP limit remains. Auth adds process-local,
bounded rolling 15-minute windows, counting successes and failures:

| Operation       | Per IP | Per account signal |
| --------------- | ------ | ------------------ |
| Login           | 10     | 20                 |
| Registration    | 5      | 5                  |
| Password change | 5      | 5                  |

Account signals are domain-separated HMACs of normalized email or authenticated user
ID; raw emails/passwords never become rate keys or logs. No permanent account lockout
is stored. Windows expire naturally. The map holds at most 10000 live keys and fails
closed on capacity; no live-key eviction lets attackers reset their limit. CPU work
is bounded independently. False positives behind shared hostel NAT are a trade-off.

These in-memory limits reset on restart and are not distributed. Before multiple
replicas or exposure behind a proxy, deploy shared limits and reviewed edge controls;
forwarded IP headers are deliberately untrusted now. Do not enable blanket proxy trust.

## Authorization and provisioning

requireAuthenticatedUser resolves live state. requireRole/requireAdmin consume only
the attached trusted context and deny missing authentication. requireStudentOwner
requires STUDENT plus exact ownership; ADMIN is not an override. Test-only routes
exercise guards without adding fake production business endpoints. Future private
queries must apply ownership independently, within transaction boundaries for writes.

Run `pnpm auth:provision-admin` in an interactive local terminal. It first checks the
existing explicit local database guard, then prompts for email and a hidden password
with confirmation. Password command-line arguments and noninteractive input are refused.
It creates a new ACTIVE ADMIN with Argon2id; it never silently promotes, overwrites or
activates an existing identity. Public POST /register-admin does not exist. Students
use ordinary registration. Phase 2 synthetic users remain disabled without passwords.

Production provisioning is deliberately not implemented by this local tool. A future
restricted operational workflow needs approved database access, secret input, audit
and review. Never weaken the local guard or reuse development identities in production.

## Logging and residual risks

Application logs include request IDs, event categories and status codes, omitting URL,
query, bodies, emails, headers and raw errors. Additional redaction covers credential
fields. Error DTOs never serialize Zod/Prisma details or secret configuration. Tests
check actual password, hash, cookie, digest, CSRF token and secret absence from logs.

Opaque sessions reduce token complexity but require a database lookup and availability.
A stolen session cookie remains usable until expiry/revocation; HttpOnly does not stop
XSS from making requests. Strict script CSP, TLS, least-privilege database roles,
monitoring, shared throttles and production backup/retention remain deployment work.
There is no MFA, breached-password screening, email delivery, verification, recovery,
device management UI or automated expired-session cleanup. No authenticated frontend
feature is shipped in this phase. Password reset and email verification remain deferred.
