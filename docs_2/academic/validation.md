# Academic release verification

The release series began at local checkpoint `282015e`. The scope is a trusted Windows academic demonstration with two browser portals, one API, one persistent PostgreSQL volume and synthetic research artifacts.

## Database and security

The native PostgreSQL executable in the workstation's separate .astra installation occupied IPv4 loopback port 5432. The healthy Docker container had a configured IPv4 mapping but no active published socket. A normal development smoke test failed. A loopback-only IPv6 TCP relay on the existing Compose network restored access to the original container. Only the hostname changed in the ignored local database URL. The unmodified guard accepted the endpoint. Prisma reported eight applied migrations and no schema difference. The live database was neither seeded nor reset.

Each live journey and integration suite used its own marked temporary database. Its harness rebuilt the schema from migrations and ran the synthetic seed twice. No validation used real student records as fixtures or research inputs.

Full and production audits initially identified one HIGH advisory in Effect 3.20.0. After the Prisma-scoped upgrade to 3.22.1, frozen installation succeeded and both audits returned zero advisories. The suite now guards that minimum version. No audit suppression, role change or relaxation of session, CSRF, CORS or database controls was required.

## Evidence

| Check                                                                   | Result                                                                                                                                                                                   |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript unit tests, including model parity and dependency regression | 242 passed                                                                                                                                                                               |
| PostgreSQL, API and security tests                                      | 532 passed across four groups (214, 105, 95, 118)                                                                                                                                        |
| Python model and pilot tests                                            | 30 passed (13 original, 17 experimental)                                                                                                                                                 |
| Portal, offline showcase, accessibility, responsive and zoom matrix     | 49 passed across the configured projects                                                                                                                                                 |
| Type checking, lint, API, student and administrator builds              | Passed                                                                                                                                                                                   |
| Independent synthetic experiment reproduction                           | v0.1 model digest matched. All nine v0.2 artifacts, selection, losses and predictive metrics verified. The fictional pilot rehearsal verified the partitions, three fits and evaluation. |

The native Chromium 200% zoom check exercises the labelled loss axes and counts 22 neurons and 108 connections in the reviewed neural artifact. Axe and keyboard checks cover selected screens and states. Results do not constitute a full accessibility certification or a physical-device study.

The registered browser suites exercise password verification, revocation and account changes, administrator denial of private reads, immutable nutrition and workout snapshots, missing calorie data, replay, owner isolation and consent withdrawal. The synthetic lab checks locally verified model parameters and rejects unauthorized access. See the [dossier](project.md) for requirement-to-test mappings and the [release manual](release.md) for the menu replacement procedure.

## Final demonstration run

All four authenticated journeys passed with throwaway accounts: administrator on Chromium, Firefox and WebKit, and student on Chromium. Together with the suites above, this gives **857 passing test executions and zero final failures**. Counts exclude exploratory runs, repeated gates, builds and audit commands. Formatting passed after normalizing the edited simulator file. The toolchain was Node 24.18.0, pnpm 11.19.0, Python 3.14.6 and NumPy 2.5.2.

A separate `pnpm dev` smoke used the ordinary ignored development configuration. The administrator and student home pages returned HTTP 200 with their expected titles on ports 3000 and 3002. API health returned ok on port 3001. An anonymous request to the enabled research endpoint received HTTP 401. The database smoke passed during the same run. No existing account password was used or changed in this check.

**Release decision:** ready for a trusted local academic demonstration. Public deployment, participant enrollment and real-world personalization remain outside the validated scope. The local annotated tag is `v1.0.0-academic`.
