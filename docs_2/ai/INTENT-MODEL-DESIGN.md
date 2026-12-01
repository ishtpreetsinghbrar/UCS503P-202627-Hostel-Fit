# Bounded intent classifier

Second priority. Proposed English-only model: train word unigram/bigram TF-IDF and a multinomial linear softmax classifier on team-authored, permissioned utterances. Fit vocabulary/IDF on training only, initialize coefficients at zero, minimize cross-entropy plus L2 using CPU L-BFGS. Select L2 on validation. Compare against majority and fixed keyword-router baselines. No embedding download, pretrained weights or generative response step. [Feature extraction reference](https://scikit-learn.org/stable/modules/feature_extraction.html)

| Intent and design example                                 | Fastify action under current student session                                                                           |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| DAILY_INTAKE — “Show my calories today”                   | GET /api/v1/meals/daily-intake with resolved date                                                                      |
| MENU_PERIOD — “What's for dinner?”                        | GET /api/v1/mess-selection then GET /api/v1/messes/:id/menu; filter published DINNER                                   |
| WORKOUT_HISTORY — “Show my workouts”                      | GET /api/v1/workouts with validated from/to                                                                            |
| DAY_COMPARISON — “How much remains today?”                | GET /api/v1/daily-summary for requested day                                                                            |
| RANGE_SUMMARY — “Show my daily summaries this week”       | GET /api/v1/daily-summaries with validated from/to                                                                     |
| TARGET_EXPLANATION — “Explain my calorie target”          | GET /api/v1/calorie-target, render approved estimator explanation                                                      |
| UNKNOWN / AMBIGUOUS — “How much have I logged this week?” | Clarify intake, workouts or summaries. Unsupported medical advice, administrative and write requests produce no action |

The examples specify behavior only. Build a separately consented corpus with multiple independent authors per class, short and long forms, misspellings, negation, ambiguous dates, unsupported and mixed intents. Two annotators assign labels independently; resolve disagreements, record rationale and revise classes with poor agreement. Hold out authors and near-duplicate template families. Never ingest real query logs by default.

An allowlisted parser resolves period and calendar slots, using mess timezone for menus, a confirmed student calendar context for private summaries, and explicit dates if ambiguous. Ask for clarification on conflicting slots or missing selection; validate limits with existing contracts. If text is too long, unsupported-language, empty after vocabulary filtering, low maximum score or small top-two margin, abstain. Evaluate temperature scaling on held-out validation data before choosing thresholds for false dispatch vs coverage. A confident classification cannot authorize a request.

Return only an enum and proposed slots to the API. Fastify checks owner and role, invokes fixed read methods and renders templates from actual DTOs. Preserve unknown nutrition, partial totals and unavailable targets. No SQL generation, arbitrary URLs/tools, write intents, client-supplied owner or raw text logging. See the [existing API](../api/API.md).
