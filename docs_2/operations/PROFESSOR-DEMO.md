# Professor demonstration · Windows PowerShell

Allow about 12 minutes for the presentation after setup. Use a local database with synthetic demonstration accounts. Open the student and administrator sites in separate **browser profiles**: session cookies on the same hostname can be shared across ports. Sharing one profile can replace the other session during the demonstration. Capture only the synthetic records you created.

## Prepare and start

From the repository root, use Node 24.18+ within 24.x, pnpm 11.19.0, Docker Desktop with Linux containers, and a browser. Python is needed for offline research reproduction. The experimental v0.2 benchmark also uses the pinned NumPy version in its model card. The reference experiment records CPython 3.14.6.

Use the [existing-volume startup commands](LOCAL.md#existing-windows-database-with-an-occupied-ipv4-port) on the release workstation. The following setup applies to a fresh installation with IPv4 port 5432 free.

```powershell
pnpm install --frozen-lockfile
node scripts/setup-local.ts
pnpm db:up
pnpm db:generate
pnpm db:validate
pnpm db:status
pnpm db:deploy
pnpm db:status
pnpm db:smoke
pnpm auth:provision-admin
```

On a new database, the first status check can report pending migrations. Deploy the committed migrations to the guarded development database, then verify status again. If the database reports drift, stop and inspect it. The provisioning command prompts privately for a new administrator's email and password; choose a new synthetic identity locally. The seeded accounts are disabled and have no usable passwords. Registration provisions students only.

On the release workstation follow the [existing-volume startup and stop commands](LOCAL.md#existing-windows-database-with-an-occupied-ipv4-port). For individual service terminals, set `$env:HOSTELFIT_MEALRANK_DEMO = "1"` in the API terminal before starting the following commands:

```powershell
pnpm --filter @hostelfit/api dev
```

```powershell
pnpm --filter @hostelfit/web dev
```

```powershell
pnpm --filter @hostelfit/admin dev
```

The student site is at <http://localhost:3002>, admin at <http://localhost:3000> and API liveness at <http://localhost:3001/api/v1/health>. Alternatively, one `pnpm dev` starts all three. Stop the development processes with Ctrl+C.

**Rehearse today's meal before presenting.** On a fresh, explicitly disposable demonstration database only, the optional synthetic seed provides sample menus. The seed menu covers September 8–19, 2026. Historical browsing works for those dates. Meal creation checks the actual current mess date and its allowed recent window. In the admin profile, create a demonstration hostel/mess, food and nutrition revision, then publish a draft covering today's date in that mess timezone. Include a day and breakfast item. Use a clearly labeled synthetic source, with either a deliberately synthetic value or blank calories to demonstrate unavailable nutrition. Keep the same mess selected in the student profile. For the later publication segment, prepare a draft for a different, non-overlapping date.

## Presentation and presenter actions

| Time        | Show                                                 | Point to make                                                                                                                                                                                                                                                                                                                                       |
| ----------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–1:00   | [Architecture and use cases](../academic/project.md) | Two role-specific websites share one authoritative API and PostgreSQL database. Model training is offline. Only the local administrator Lab exposes synthetic inference.                                                                                                                                                                            |
| 1:00–2:00   | Register a synthetic student and sign in             | The public form cannot grant ADMIN. A session is represented by a cookie. Keep its value out of the presentation.                                                                                                                                                                                                                                   |
| 2:00–3:00   | Profile and goals                                    | Save fictional adult calculation inputs and choose a goal. Show estimate metadata and explain that historical target applicability is recorded.                                                                                                                                                                                                     |
| 3:00–4:00   | Hostel, mess, published menu                         | Choose the demonstration mess; open its menu for today. Identify portion, nutrition source, and the unavailable state.                                                                                                                                                                                                                              |
| 4:00–5:00   | Log a meal and open its history                      | The server snapshots the published revision. A later edit can append new nutrition but cannot alter this meal.                                                                                                                                                                                                                                      |
| 5:00–6:00   | Log a workout; open overview                         | Explain that gross workout expenditure is displayed separately. The tested policy example gives 400 kcal remaining for a 2,400 kcal target and 2,000 kcal complete intake, even with 500 gross workout kcal.                                                                                                                                        |
| 6:00–7:00   | Record and correct a fictional weight                | Open weekly/monthly progress and its daily table. Missing observations stay missing; a journal correction leaves the profile weight alone.                                                                                                                                                                                                          |
| 7:00–9:00   | Admin draft, publication and audit                   | Preview the separate draft and publish. Verify student visibility for its date, archive it, and verify it disappears from student menu reads. Show the append-only audit. An archive followed by a publish can create a gap.                                                                                                                        |
| 9:00–10:00  | Role boundary                                        | In the administrator browser profile, open the student workspace. Show its access restriction. Open <http://localhost:3001/api/v1/profile> in that same profile to show the server denial. The [real-browser regression](../../apps/api/test/admin-browser.db.test.ts) separately checks HTTP 403 for private student reads using an ADMIN session. |
| 10:00–12:00 | Offline MealRank                                     | Compare published order with the trained ranking. Expand a contribution, show the cold-start fallback, then distinguish the held-out synthetic evaluation from unknown real-world performance.                                                                                                                                                      |

## Open MealRank from the administrator portal

Set `HOSTELFIT_MEALRANK_DEMO=1` in the local development API's root `.env` and restart the API. Sign in at <http://localhost:3000>, then choose **AI Research Lab**, then **Original v0.1 demo**. The [original demo](http://localhost:3000/workspace/ai-lab#original) shows a scored breakfast and two fallback examples. Only the scored breakfast uses the verified model. Everything shown is synthetic. Then open Live simulator, choose Stable preferences and run comparison. In Architecture and explainability select neural and inspect a layer, neuron and candidate. Show the loss axes, checkpoint and epoch table in Training analytics. In Benchmark analytics compare linear against last explicit preference. Finish in Integrity and reproducibility. The [Lab manual](../ai/RESEARCH-LAB.md) explains each result and denominator.

## Open the offline AI showcase

In a separate local PowerShell terminal:

```powershell
$env:NODE_ENV = 'development'
$env:HOSTELFIT_MEALRANK_DEMO = '1'
New-Item -ItemType Directory -Force .cache | Out-Null
pnpm exec tsx apps/api/scripts/mealrank-demo.ts | Set-Content -Encoding utf8 .cache/mealrank-demo.html
if ($LASTEXITCODE -eq 0) { Start-Process (Resolve-Path .cache/mealrank-demo.html) }
Remove-Item Env:HOSTELFIT_MEALRANK_DEMO
Remove-Item Env:NODE_ENV
```

The report is an ordinary local file. Keep it outside public roots. The generator checks development mode and opt-in; the scorer checks the approved artifact digest. No retraining or external service is needed.

## Troubleshooting

- **Database unavailable.** Start Docker Desktop and check `docker compose --env-file .env -f infra/compose.yaml ps`. Confirm `pnpm db:smoke` before signing in. Preserve the existing volume.
- **Login or CSRF rejection.** Use the same loopback hostname throughout. Root configuration must allow both exact frontend origins. Sign in again after account changes. Keep root secrets out of website environment files.
- **Admin creation fails.** Use an interactive PowerShell terminal and a fresh local synthetic email. Existing accounts are never silently promoted. Never pass passwords on the command line.
- **No menu or publish conflict.** Check mess selection, operational timezone, effective dates, publication state and missing days/items. An overlapping publication must be dealt with explicitly.
- **Port occupied.** Close the particular development server you started. Built live-browser tests require free ports for the API (3001) and the website under test (3000 or 3002); run those suites sequentially. Their guarded harness owns its temporary data.
- **Browser binary missing.** Install using `pnpm exec playwright install chromium firefox webkit`. [Validation](../testing/PHASE-11-VALIDATION.md) separates Windows browser automation from physical-device and assistive-technology testing.
