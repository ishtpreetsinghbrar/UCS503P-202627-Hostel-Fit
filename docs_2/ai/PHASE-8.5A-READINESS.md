# Phase 8.5A readiness decision

**MealRank and the intent classifier are not ready for real-data training.** The project has a published-menu candidate source and authorized student read services. It lacks consent records for research, exposure/choice pairs, a judged holdout and a labeled intent corpus. Development seed values and automated tests demonstrate system behavior only.

| Future milestone           | Entry evidence / decision owner                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8.5B synthetic feasibility | Team approves scope, research protocol, schema, fixed baselines and CPU reproducibility plan. Synthetic mechanics only; separate authorization required |
| Volunteer pilot            | Steward and project supervisor approve consent, retention, eligibility, withdrawal drill, recruitment, random exposure design and protected storage     |
| Model fitting              | Data owner certifies lawful dataset manifest, distinct users, usable time windows, label quality, sufficient support and reserved evaluation cohorts    |
| Local serving trial        | Independent teammate reproduces results, passes parity/security tests and confirms useful improvement. Otherwise serve baseline                         |
| Public production          | Prohibited under current security decision; requires separate remediation and independent approval                                                      |

Open decisions include pilot size based on participant variance, supported languages, practical lift and slice harm thresholds, physical availability signals, retention approval and who signs artifacts. No performance estimate is available. The last reported application baseline is [Phase 8 validation](../testing/VALIDATION.md). No new performance or application-test results follow from this design.

Design index: [architecture](AI-ARCHITECTURE.md), [data dictionary and exposure protocol](DATASET-SPECIFICATION.md), [MealRank](MEALRANK-MODEL-DESIGN.md), [intents](INTENT-MODEL-DESIGN.md), [training](TRAINING-PLAN.md), [evaluation](EVALUATION-PLAN.md), [consent](PRIVACY-AND-CONSENT.md), [threats](AI-THREAT-MODEL.md), [student UX](UI-INTEGRATION-PLAN.md).
