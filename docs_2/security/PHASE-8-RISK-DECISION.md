# Phase 8 local development risk decision

November 18, 2026. Trusted local development is conditionally authorized under the revised exploitability criterion. Public production deployment is prohibited pending remediation and independent validation. Both advisories remain open. No HTTP-controlled pattern path was identified. A bundled revision cannot be identified with certainty, so assume susceptible behavior for threat modeling.

| Finding                       | Installed dependency and operation                                                                                                                                      | Observed exposure                                                                                                                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GHSA-fc5q-39xc-vjpf, HIGH     | picomatch 4.0.7 through Vitest/Vite and typescript-eslint/tinyglobby/fdir. The advisory concerns regex compilation and matching with certain repeated extglob patterns. | The separately packaged 4.0.7 is dev-only. Both Next.js servers also trace a vendored picomatch into production and call it when checking image URLs. Its package manifest omits the upstream version. |
| GHSA-g3hv-75wg-m249, MODERATE | minimatch 10.2.6 through ESLint/config-array and typescript-eslint. Certain glob preprocessing can amplify work.                                                        | No standalone minimatch entry in either production server trace or production dependency audit. No application-controlled HTTP glob input identified.                                                  |

## Evidence and limits

Both applications' built `.next/next-server.js.nft.json` files name
`next/dist/compiled/picomatch/index.js`. Next.js 16.4.5 calls
`hasLocalMatch` in the image optimizer's request validation. The local matcher
passes the configured pathname to `makeRe` and tests the incoming URL pathname
against the result. Both built `required-server-files.json` configurations
contain a local pathname of `**` with empty search and no remote patterns.
This establishes a production call path. The request supplies the subject,
while trusted configuration supplies the glob. No attacker-controlled repeated
extglob or exploitable denial of service was demonstrated. A lockfile audit
cannot establish the upstream revision of code vendored inside Next.js.

Repository pushes run lint, tests, builds and dependency auditing. Only trusted writers should be able to push. Pull requests receive a separate base-defined dependency review with read-only permissions. It has no checkout, no shell commands, no PR-defined configuration, and no secret references. Review code before promoting it to a trusted branch. Repository administrators must separately control approval of GitHub Actions runs from forks and protect trusted branches.

The fresh full audit exited 1 with one HIGH and one MODERATE. The production-only
audit exited 0 with zero reported advisories. Both records remain visible in the
full audit. Reassess after a framework or tool upgrade, verified upstream fix or
withdrawal, changes to image matching or CI trust, or an explicit revision of
the acceptance criterion addressing the observed runtime path. Preserve
artifact-level checks alongside dependency audits.

The final built manifests include two additional fixed patterns injected by Next.js for static media under /_next/static/. Both browser projects check the exact allowlist and absence of remote patterns. The installed server/shared modules importing the embedded matcher are the local and remote image helpers. Build-time consumers include tracing and middleware configuration. Ordinary image URLs are subjects. Parser susceptibility for arbitrary patterns remains unverified. Treat the embedded implementation as potentially affected. Existing image limits and API body/time limits remain enabled.

The embedded index.js inspected in Next.js 16.4.5 has SHA-256 607dc79784c1161c33076903769dba23e63d9d9ccfe3c4695a32ebe3a5ab892d. Regression tests intercept its compiler in each application's installed helper and verify two distinct URL subjects result in the same constant pattern. No resource-exhaustion workload was run.
