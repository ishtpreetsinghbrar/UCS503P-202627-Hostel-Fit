# Research operator instructions

**Current permitted exercise: synthetic verification only.** Run the following from the project root. The first command takes no path, credential or database URL. Its output is disposable fictional aggregate data.

```powershell
pnpm exec tsx apps/api/scripts/pilot-quality.ts
pnpm exec vitest run apps/api/test/pilot-quality.test.ts
```

Open the administrator portal and choose **AI Research Lab → Overview → Research readiness**. Verify that collection is disabled and that no enroll, download or export action is offered. Inspect the [original lab walkthrough](../RESEARCH-LAB.md) to verify other sections. Normal student menu, logging and account features remain usable with both optional permissions off.

**Review of the existing exporter.** Phase 13A has an explicit local-only operator CLI, guarded development PostgreSQL connection, separate research key, purpose filtering, locked extraction, deterministic JSONL and a checksummed manifest outside Git. Automated PostgreSQL tests exercise export with disposable synthetic fixtures. Its research rows are individual ratings. It has no pilot enrollment fields, exposure evidence or approved cohort authority. Leave the CLI unchanged and do not use its output as a pilot dataset. No participant export command is part of this exercise.

**Future gated procedure.** After approval, an authorized custodian would verify approval scope and expiry, adult and active status, current shared grant and record-level entitlement where applicable, versioned enrollment at display/response and current authorization, candidate publication and comparability, withdrawal ledger and eligible dates. The extractor must use a consistent, locked snapshot and the approved allowlist in the dictionary. Bind each manifest to content hash, eligibility cutoff, schema, pilot, versions and authorized recipient. Use a new protected output location, restrictive ACLs and no sync. Validate in staging, fail closed on invalid eligibility or mixed provenance, inventory, then release only to the named research team. No direct student DB access from training.

A future independent reviewer must run negative tests against disabled pilots, stale grants, foreign-owner receipts, retries, archived menus, retention expiry and pseudonym separation before any collection code is enabled. Keep approval and keys outside this repository. Ordinary admin privileges do not authorize custody.
