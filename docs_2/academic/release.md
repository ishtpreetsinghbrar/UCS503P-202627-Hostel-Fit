# HostelFit academic release

HostelFit connects the food a hostel actually publishes with what a student chooses to record. The student can trace an estimate back to its portion, source and historical revision. Missing nutrition stays visible. Two responsive websites share a Fastify API, strict Zod contracts and a PostgreSQL database accessed through Prisma. A separate administrator laboratory makes original, CPU-trained preference rankers inspectable using fictional inputs.

## Academic dossier

| Question                                                                                            | Evidence                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What problem does the system solve, for whom, and under which functional and security requirements? | [Requirements, objectives, use cases, data flows, UML and sequences](project.md) and [traceability](../TRACEABILITY.md)                                                                                                |
| What is persisted and who owns it?                                                                  | [ER diagram, data dictionary and history](../architecture/data-model.md), [preferences and withdrawal](../ai/PHASE-13A-PREFERENCES.md)                                                                                 |
| How do clients interact with the backend?                                                           | [API reference](../api/API.md), [daily comparison policy](../architecture/calorie-balance-policy.md)                                                                                                                   |
| What protects credentials, mutations and private data?                                              | [Authentication architecture](../security/authentication.md), [security controls](../security/SECURITY.md), [dependency decisions](../security/DEPENDENCIES.md)                                                        |
| How do the original models work?                                                                    | [v0.1 procedure](../ai/TRAINING-EXPERIMENT.md), [v0.2 protocol](../ai/V02-BENCHMARK-PROTOCOL.md), [per-model results](../ai/MEALRANK-V02-BENCHMARK.md), [synthetic pilot rehearsal](../ai/pilot/training-rehearsal.md) |
| How can an examiner reproduce the demonstration?                                                    | [Windows walkthrough](../operations/PROFESSOR-DEMO.md), [local operations](../operations/LOCAL.md), [interactive Lab guide](../ai/RESEARCH-LAB.md)                                                                     |

## Student and administrator manual

1. Use separate browser profiles for student and administrator because localhost cookies span ports. A new student registers, signs in and sets up their profile, timezone, activity inputs, goal and mess. The dashboard shows the target estimate and its availability.
2. In **Menu & meals**, select a published day, inspect portions and provenance, log a serving and check the resulting intake and daily summary. For a complete 2,000 kcal intake and 2,400 kcal target, 400 kcal remain. A separately logged 500 kcal workout leaves that comparison at 400. Partial intake, unavailable calories and an empty journal have distinct representations.
3. Log an activity and duration. Review the historical expenditure estimate and its inputs. In the weight journal enter a fictional measurement, then inspect weekly and monthly progress. In **Account** review session and password controls. Under **Food preferences** personal features and shared research each have their own switch. Optional feedback lives under **Menu & meals**. Withdrawal and rating removal are available from the account. All normal tracking works with both switches off.
4. A provisioned administrator creates the hostel, mess, food, portion and sourced nutrition revision. Author a menu day and meal period, preview the selected revision, publish it and inspect the audit event. Confirm it in the separate student profile. Administrators have catalogue authority and cannot open private student fitness or preference records.
5. From the admin sidebar select **AI Research Lab**. Compare v0.1 with its fallback, run a stable synthetic scenario, then inspect linear, interaction and neural scores for the same eligible foods. Select a neuron and candidate to inspect its weights and activation. Follow the selected epoch in Training analytics, compare the held-out denominator in Benchmark analytics, then inspect the artifact digest in Integrity and reproducibility.

## Experimental interpretation

For a preferred item i and a comparable alternative j, training minimizes pairwise logistic loss `log(1 + exp(-(score_i - score_j)))` with regularization. Features use feedback available before exposure. The experimental benchmark compares a linear scorer, a scorer with explicit interactions and a 9 → 8 → 4 → 1 neural network against published order, seeded random, training popularity and last explicit preference. The recorded validation procedure selects the model before held-out evaluation.

- Original v0.1 recovered 48 of 72 synthetic held-out comparisons. Published order recovered 29.
- Across three v0.2 seeds, linear averaged 56.91% held-out pair accuracy. Last explicit preference averaged 56.55%. Neither challenger earned promotion under the validation rule.
- The separate pilot rehearsal retained the history heuristic. History, linear and interaction each scored 85% on six independent fictional owners. Neural scored 77.5%. These experiments measure simulator behavior. Accuracy and benefit for actual students remain unknown.

Future research would require independent ethics review, prospective consent, comparable exposures, withdrawal reconciliation and sufficient held-out participants. The release includes no participant recruitment, real-data training or student-facing learned ranking.

## Menu replacement procedure

A publish request protects one draft with one version check, one actor-scoped idempotency receipt and one audit transaction. Archiving protects a different version. An atomic swap would need both version preconditions, new replay semantics and transaction-level concurrency coverage. The academic release retains the existing operations.

Prepare and review the replacement before archiving. Verify mess, operational dates, days, portions, revision sources and edit tokens. Schedule the short visibility gap with the operator. Archive the old version, publish the reviewed draft immediately and verify the published date as a student. If the response is lost, reconcile the audit and current version before retrying the same operation and key. If publication is rejected, keep the replacement draft, resolve the reported conflict and verify the corrected publication. Until then the affected dates can have no visible menu. Archived revisions and existing student meal snapshots remain intact.

## Validation

See the [release verification record](validation.md) for the environment, counts, reproduction checks and limits.
