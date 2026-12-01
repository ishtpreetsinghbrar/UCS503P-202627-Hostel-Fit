# ADR-003: Server-side browser sessions

Status: accepted and implemented in Phase 3.

## Context

HostelFit has responsive Next.js student/admin websites and a Fastify API backed by
PostgreSQL. Existing AuthSession rows support credential hashes, expiry, revocation
and optional family history. Permissions and account status must remain current.

## Decision

Use cryptographically random opaque server-side sessions. A host-only HttpOnly cookie
carries the credential; PostgreSQL stores its SHA-256 digest. Requests read current
session/user state. Production uses a __Host- cookie, Secure and SameSite=Strict.
Use absolute 24-hour student sessions and an 8-hour admin cap, configurable within
bounded limits. No idle renewal or JWT refresh mechanism is introduced.

Login always creates a new session. Registration requires separate login. Logout-all
and password changes revoke all sessions; password change requires login again.
Database triggers revoke sessions on security-state changes. Session-bound HMAC CSRF
tokens complement explicit Origin, JSON, preflight-header and credentialed-CORS checks.
See [authentication policy](../security/authentication.md) for precise behavior.

## Alternatives and trade-offs

Browser-readable JWT persistence and localStorage tokens expose reusable credentials
to frontend JavaScript and complicate immediate revocation/current-role enforcement.
JWT access/refresh token rotation would add machinery without removing the need for
server state in this product. An opaque session fits the existing schema and simplifies
revocation. Cookies still require deliberate CSRF defenses and safe deployment.

Every authenticated request now depends on PostgreSQL; availability and query cost
must be operated accordingly. SameSite=Strict expects same-site frontend/API deployment
and deliberately excludes unrelated cross-site origins. Absolute expiry requires
periodic login. Stolen credentials remain dangerous until revoked or expired; this is
not immunity to XSS. Current in-process throttles require a shared store before scaling.

No authentication credential is stored in localStorage, sessionStorage or IndexedDB.
No native application, OAuth provider, password reset or email verification is added.
