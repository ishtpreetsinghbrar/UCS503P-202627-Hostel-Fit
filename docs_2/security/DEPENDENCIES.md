# Dependency maintenance

Install with the frozen lockfile in CI and review upgrades. pnpm 11 lifecycle scripts
are allowed only for Prisma engines/CLI, esbuild, sharp and unrs-resolver. Unknown
install scripts fail closed. The pinned typescript-eslint release has explicit
release-age exceptions recorded by pnpm; future updates require review.

The initial audit identified vulnerable transitive tooling. Vitest is updated to
4.1.11 and tsx to 4.23.13. Workspace overrides select patched dependencies:

| Override                            | Reason                                                      | Compatibility validation                               |
| ----------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------ |
| esbuild 0.28.2                      | GHSA-g7r4-m6w7-qqqr, Windows development server file access | API build, Vitest and TypeScript execution             |
| @prisma/config > deepmerge-ts 8.0.2 | GHSA-ggr8-5vv4-36mx, recursive graph exhaustion             | Prisma configuration, schema validation and generation |
| prisma > mysql2 3.24.3              | GHSA-3f6p-5ww8-9rcr and GHSA-rgwj-5xj2-c3m3                 | CLI loads; HostelFit uses PostgreSQL, not MySQL        |

These are real package replacements, not audit suppressions. Remove each override
when its parent adopts a patched version and rerun builds, tests and `pnpm audit`.
Database connectivity still requires PostgreSQL. The CLI smoke check is not a
substitute for database runtime verification. Overrides for removed dependencies
are removed with their parents; no audit finding is suppressed.

The retained hermes-parser 0.25.1 and hermes-estree 0.25.1 packages are JavaScript
parser dependencies of eslint-plugin-react-hooks 7.1.1. They support linting for
the two Next.js clients. They do not supply an application runtime or device build
configuration and must not be removed merely because of their names.

Phase 3 adds pinned @fastify/cookie 11.1.2 and argon2 0.45.1. Argon2 has an explicitly
allowed native cryptographic build script; this is server password hashing, with no
mobile framework or SDK. The API declares Prisma client/adapter runtime dependencies
at the same 7.10.0 version because its bundled server retains those external imports.
The workspace lockfile deduplicates them. See authentication.md for hashing parameters.

## Phase 8 security maintenance (available fixes validated; production blocked)

The new live audit found advisories published since the previous validation.
Direct dependencies are updated to Next.js 16.4.5, Fastify 5.12.6, Zod 4.6.6 and
Vitest 4.1.12. React and React DOM remain required Next.js dependencies. Next.js
16.4.5 requests patched sharp ^0.35.5 without a cross-minor override.

Additional major-scoped overrides select fast-uri 3.1.9/4.2.3, ip-address 10.7.4,
brace-expansion 5.0.12, source-map-js 1.2.2, Vite 7.3.7 and Zod
4.6.6. These repair actual installed code, including transitive copies. They do
not disable audit checks, installation supply-chain policies or release-age checks.
The Vite override applies only to the existing 7.x line.

## November 19, 2026 recheck

The Phase 8 findings and acceptance are preserved in the [historical decision](PHASE-8-RISK-DECISION.md). The full Phase 11 pre-update scan reported one MODERATE finding, minimatch 10.2.6 through ESLint/config-array and typescript-eslint. GitHub identifies 11.0.1 as the first patched release for CVE-2026-118764. Supported updates to ESLint 10.15.0 and typescript-eslint 8.73.0 resolve minimatch 11.0.9 through their normal dependency ranges. The existing React Hooks plugin accepts ESLint 10. No minimatch override or audit suppression is configured. Obsolete exceptions for the previous typescript-eslint release age were removed. [GitHub advisory GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)

For CVE-2026-112366, GitHub explicitly records withdrawal of GHSA-fc5q-39xc-vjpf on November 18, 2026. Snyk independently marks SNYK-JS-PICOMATCH-21248802 revoked. This disposition concerns that exact report. Next.js still bundles matcher code and its upstream revision is opaque. Tests retain the fixed image-pattern boundary. [GitHub withdrawal](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) · [Snyk amendment](https://security.snyk.io/vuln/SNYK-JS-PICOMATCH-21248802)

The final full and production-only audits independently reported zero advisories. Lockfile floor tests include minimatch 11.0.1; registry audits remain enabled. Scanner coverage does not establish production security, artifact provenance or deployment readiness. Local-only approval remains in force. [Phase 11 validation](../testing/PHASE-11-VALIDATION.md)

## Academic release

The pre-release full and production audits both identified GHSA-7589-6fvf-x4pw in Effect 3.20.0, reached through Prisma configuration. The advisory concerns regex compilation for Effect Schema.TemplateLiteral. The lockfile now selects the published 3.22.1 patch specifically for @prisma/config. Both audits returned zero advisories after the frozen installation. The dependency-floor test covers this package. The release remains for trusted local academic use.
