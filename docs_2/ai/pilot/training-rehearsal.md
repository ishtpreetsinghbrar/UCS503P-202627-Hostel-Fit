# Fictional pilot training rehearsal

**Implemented for synthetic verification only. Participant-derived training is blocked.** The purpose of this rehearsal is to exercise research custody boundaries, comparable labels, historical feature construction and honest model selection. It supplies no participant evidence. The Phase 13C lab still uses its own verified model files and benchmark.

## Run and verify

From the repository root, use the existing local Node/tsx and CPU Python/NumPy environment documented in the [experimental model cards](../MEALRANK-V02-BENCHMARK.md).

```powershell
python ml/pilot_dry_run.py
python ml/pilot_dry_run.py --verify
python -m unittest discover -s ml/experimental_tests
```

The runner starts the fixed TypeScript generator, checks the exact SHA-256 of its prepared bytes, and only then enters the training path. It accepts no input path, URL, database connection or source override. Changing the source label on a different dataset cannot satisfy the digest check. The generator itself accepts no arguments. The schema validator and numerical functions are internal research components, not authorization endpoints. An approved extractor would require a separately reviewed implementation. The working dataset and newly fitted parameters exist only in process memory. The [reviewed report](../../../ml/reference/pilot-prep/report.json) contains counts, configuration, hashes, traces and metrics. It includes no prompts, owner codes or usable model parameters. Verification compares canonical report bytes, including all three parameter digests and the paired intervals.

## Contract and validation

The executable [pilot-pair-v1 contract](../../../apps/api/scripts/pilot-training-fixture.ts) uses a strict envelope. Source is SYNTHETIC_TEST, schema is pilot-pair-v1, and pilot identity, observation window, cutoff and as-of instant are explicit. The fixture uses one fictional Kolkata site and one continuous authorization epoch. All child records inherit the envelope’s provenance.

| Relation                   | Fields and rules                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Enrollment                 | Pseudonymous 64-hex owner code, named pilot, adult and active-student decisions, current shared-purpose and pilot notice versions, grant/enrollment instants and withdrawal state. Only the active matching epoch qualifies. Fixture codes are deterministic fictional hashes. A real extractor would need pilot-scoped keyed pseudonyms under separate custody. |
| Publication snapshot       | Mess identity, version, menu day, local date, timezone, meal period, publication state and ordered available foods. The ordered scheduled items identify stable foods, scheduled occurrences and nutrition revisions. Names, nutrition values and private student fields are unnecessary.                                                                        |
| Exposure receipt           | Unique receipt, owner, exact day/period, two distinct food identities in shown side order, UTC display instant, optional UTC answer instant and explicit A, B, EQUAL, SKIP or null answer. Publication order comes from the snapshot independently of shown side order.                                                                                          |
| Independent explicit grade | Eligible receipt, shown food, LIKE/NEUTRAL/DISLIKE and UTC recording instant. Optional grades are generated separately from the relative choice. Discard grades attached to excluded receipts, unshown foods, out-of-window times or ambiguous repeated receipt/food grade keys.                                                                                 |

The adapter uses the previous phase’s eligibility routine. It collapses identical receipt retries, quarantines conflicting copies and competing receipts exceeding the one-prompt-per-person/day cap, and checks consent, withdrawal, calendar day, publication, availability and timing. It returns exclusion counts. Strict structural incompatibility rejects the envelope. Changing any part of the reviewed generated source invalidates the training pin. A/B yields one within-pair order code for the existing pairwise objective. Equal, skip and unanswered yield no training pair and remain in coverage denominators. The winner never creates a unary food grade.

## Frozen evaluation design

Sort all 30 fictional owner codes before considering their answers. Assign the first 18 to development, the next six to validation and the final six to independent evaluation. After eligibility there are 17, five and six contributors respectively. Receipts belong to exactly one partition. The report hashes owner assignments and receipt partitions before fitting.

January 1–12, 2032 are the development training dates. January 13–18 supply the secondary chronological returning cohort for those same development owners. Validation and independent owners use their first 12 days only as a context prefix. No prefix comparison contributes to fitting, checkpoint selection or reported accuracy. Their final six dates form distinct validation and independent test partitions. Independent and returning results stay separate.

The nine experimental features reuse preference-v1’s period and prior explicit grade, plus history count, freshness and mean grade. For each food, use only that owner’s eligible earlier menu dates and grades recorded strictly before display, mess-local midnight and the frozen January 13 local cutoff. A training choice answered after the cutoff supplies no training label. Validation/test histories cannot update vocabulary or popularity. Catalogue membership and the popularity baseline use only development training exposures and qualifying explicit development grades respectively. IDs never become numerical features. Unseen and sparse slices can overlap. Sparse means at least one candidate has fewer than two usable prior explicit grades. Unknown food, missing history and ties retain the existing deterministic fallback rules.

## Results and interpretation

The manifest contains 542 raw prompt deliveries and 601 separate grade records. The checker retained 501 prompts and 552 grades. It excluded 36 prompts for consent/withdrawal, two conflicting copies, one duplicate, one incomparable exposure and one invalid time. It excluded 48 grades attached to ineligible receipts and one future-dated grade. Eligible choices were 183 A, 162 B, 77 equal, 39 skip and 40 unanswered.

| Partition                    | Eligible prompts | Judged directional pairs used |
| ---------------------------- | ---------------: | ----------------------------: |
| Development training         |              201 |                           140 |
| Context-only prefix          |              132 |                             0 |
| Independent-owner validation |               30 |                            19 |
| Returning-owner evaluation   |              102 |                            68 |
| Independent-owner evaluation |               36 |                            25 |

All models train from initialization with seed 41, batch 32, learning rate 0.04, L2 0.005, at most 12 epochs and validation-loss patience 3. Model checkpointing uses validation loss. Method selection starts with last explicit history, then considers linear, interaction and neural in order. A challenger needs a two-point absolute validation participant-macro gain, no overall coverage loss and no greater than five-point decline in a supported prespecified slice. At least one slice must be supported. The rehearsal defines support as five directionally evaluable owners in a slice. Smaller slices remain descriptive. Empty directional training or validation blocks fitting. Selection is fixed before test scoring.

| Method                   | Validation accuracy | Returning accuracy | Independent accuracy | Independent coverage |
| ------------------------ | ------------------: | -----------------: | -------------------: | -------------------: |
| Published order          |              60.00% |             56.67% |               53.33% |                 100% |
| Seeded random            |              57.33% |             52.65% |               56.67% |                 100% |
| Last explicit preference |              85.33% |             74.51% |               85.00% |               47.22% |
| Training-only popularity |              30.67% |             55.69% |               64.17% |               55.56% |
| Regularized linear       |              85.33% |             74.51% |               85.00% |               55.56% |
| Interaction              |              85.33% |             74.51% |               85.00% |               55.56% |
| Neural                   |              70.67% |             63.33% |               77.50% |               50.00% |

**Selection retained the explicit-history heuristic.** Accuracy gives each directionally evaluable owner equal weight and includes published-order fallback. Coverage uses all eligible evaluation prompts. Fallback rate is the complement of coverage. The JSON also reports correct/total judged pairs, participants, per-period, unseen-food and sparse-history slices. Independent evaluation includes nine judged unseen-food and twelve judged sparse-history pairs.

Uncertainty uses 2,000 seeded draws of whole paired participant accuracy differences against the heuristic. Linear and interaction both had zero paired gain for every independent owner. Their bootstrap intervals collapsed to zero. Neural’s paired gain was −7.5 points with an illustrative 95% interval of −15.83 to 0 points. These results describe six fictional independent owners with deliberately structured tastes. They establish neither real effect sizes nor the planned independent-cohort precision. Finite precision or library changes can alter exact numeric reproducibility across environments. No graded-slate NDCG or MRR is inferred from binary choices.

## Participant authorization remains closed

The final regression run passed 241 TypeScript unit tests, 532 PostgreSQL/API tests, 49 portal and zoom checks, four authenticated browser journeys and 30 Python tests. Formatting, lint, type checking and all three builds passed. A separate compatibility run reproduced the nine reviewed v0.2 artifacts and their predictive metrics. The v0.1 checksum and original benchmark passed their existing tests. The development database's IPv4 port was occupied, so guard-protected database tests ran in a disposable IPv6-loopback PostgreSQL container with memory-only storage. That container was removed after verification.

Before any separate participant phase: obtain institutional approval and approved information/consent, appoint a custodian, implement and test prospective pilot-specific enrollment and same-context exposure receipts, exercise retention/withdrawal and restoration, and review a protected extractor that reconstructs eligible historic publication and permission epochs at display, answer, export and training. Reconcile withdrawals, validate sufficient independent evaluable participants and seal cohorts before selecting models. The ordinary Phase 13A ratings export cannot prove exposure or pilot membership. Neither the admin role nor the demo flag enables training. See the [approval checklist](approval.md), [precision plan](sufficiency.md) and [future study protocol](training.md).
