# HostelFit requirements traceability

The maintained full mapping is [architecture/TRACEABILITY.md](architecture/TRACEABILITY.md).
Phase 4 implements DFD 1.0 / D1 profile, goal and calorie-target domain/API workflows.
Phase 5 implements DFD 2.0 / D2: Select Hostel/Mess, View Pre-loaded Mess Menu,
and Manage Mess Menu, including audited publication and immutable nutrition revisions.
Phase 6 implements DFD 3.0 / D3: Log Meal and Estimate Calorie Intake, covering 3.1 selection, 3.2 trusted lookup, 3.3 exact calculation, 3.4 daily intake and 3.5 transactional snapshots. Phase 7 implements DFD 4.0 / D4: Log Workout / Activity and Estimate Calorie Expenditure, with versioned snapshots and private daily expenditure. D5 and all polished product UI remain deferred.

Phase 8 implements DFD 5.0 from D1 activation/target history, D3 meal snapshots and D4 workout snapshots. See [daily summaries](architecture/daily-summary.md).

## HostelFit Intelligence design

Phase 8.5A proposes preference ranking over D2 published menus and intent routing to existing student reads. The [research design and readiness gates](ai/PHASE-8.5A-READINESS.md) describe future work. Neither model is trained or deployed.

## Phase 9 · progress

DFD 6.0 now reads and manages D5 measurements and joins D1 historical goals/targets with D3 meal and D4 workout snapshots for private period analytics. DFD 5.0 retains the daily target comparison. The delivered interfaces are backend APIs. See [weight and progress](architecture/weight-and-progress.md).

## Phase 10A · student website

The [student workspace](architecture/student-website.md) connects profile/goals, mess menus, meal records, workout records, daily balance and weight/progress pages to the corresponding owner-scoped services from Phases 3–9. The administrator website and the offline synthetic inference boundary are preserved.

## Phase 10B administration

The [administrator portal](architecture/administrator-website.md) implements D2 hostel/mess catalogue, revision management, draft scheduling, publication, archival and read-only operational audit history through existing Phase 5 routes. D3 meal snapshots are preserved across D2 archive operations. ADMIN remains outside private D1 and D3–D5 student reads. The offline MealRank showcase uses only the reviewed synthetic experiment. [Phase 10B verification](testing/VALIDATION-PHASE-10B.md).

## Phase 11 verification

The [academic coverage matrix](academic/project.md) maps each implemented requirement to its use case, API, database entities and executable evidence. The [final validation report](testing/PHASE-11-VALIDATION.md) scopes browser, accessibility, performance and security results. The [local presentation](operations/PROFESSOR-DEMO.md) uses synthetic accounts and the offline model.
