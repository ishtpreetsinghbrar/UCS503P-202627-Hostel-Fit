# Phase 8.5B validation

**SYNTHETIC FEASIBILITY RESULTS.** Executed on Windows 11, AMD64 CPython 3.14.6 in an isolated standard-library-only virtual environment. The generator produced 1,203 exposures, including 514 A wins, 461 B wins, 132 ties and 96 skips. Strict comparisons split into 629 training, 71 validation, 72 held-out and 203 returning. Validation selected epoch 60 (log loss 0.46856). Initial regularized training objective was 0.69315; immediately before the final update it was 0.45435.

| Cohort    | Method     | Comparisons | Pair accuracy | Log loss |
| --------- | ---------- | ----------: | ------------: | -------: |
| held_out  | MealRank   |          72 |        0.6667 |   0.6162 |
| held_out  | popularity |          72 |        0.5000 |   0.7112 |
| held_out  | published  |          72 |        0.4028 |   0.9105 |
| held_out  | random     |          72 |        0.4306 |   0.8827 |
| returning | MealRank   |         203 |        0.7291 |   0.5183 |
| returning | popularity |         203 |        0.6650 |   0.6040 |
| returning | published  |         203 |        0.5172 |   0.7960 |
| returning | random     |         203 |        0.4828 |   0.8305 |

Pair coverage was 100% of strict judgments in each test. No list relevance labels were generated. Both baselines with arbitrary margins and the uncalibrated learned score are evaluated as specified in the [experiment protocol](TRAINING-EXPERIMENT.md).

| MealRank slice  | Held-out n / accuracy / log loss | Returning n / accuracy / log loss |
| --------------- | -------------------------------- | --------------------------------- |
| BREAKFAST       | 17 / 0.7647 / 0.6116             | 52 / 0.6538 / 0.5258              |
| DINNER          | 17 / 0.5882 / 0.6283             | 50 / 0.7000 / 0.5741              |
| LUNCH           | 20 / 0.7000 / 0.6090             | 50 / 0.7800 / 0.4894              |
| SNACK           | 18 / 0.6111 / 0.6172             | 51 / 0.7843 / 0.4842              |
| familiar        | 16 / 0.6250 / 0.6633             | 202 / 0.7277 / 0.5193             |
| new_food        | 9 / 0.6667 / 0.6277              | 29 / 0.7241 / 0.5407              |
| new_student     | 12 / 0.5000 / 0.7320             | 0 / unavailable / unavailable     |
| no_item_history | 26 / 0.6154 / 0.6513             | 1 / 1.0000 / 0.6877               |
| sparse          | 44 / 0.7273 / 0.5675             | 1 / 1.0000 / 0.3141               |

Sparse means 1–4 prior strict judgments; familiar means at least 5. New student has none; no-item-history means neither offered item has prior feedback from that student. Slices overlap. The trained model leads the reported baselines on both overall cohorts, but only 6 of 12 first choices for held-out students were ordered correctly.

CPU fit time 0.2031 s. Mean five-candidate ranking time 41.13 µs. Canonical JSON artifact 1940 bytes. Recorded trace, hashes, all slice denominators and machine timing are in the [reference results](../../ml/reference/v0.1/results.json). Dataset SHA-256: `138d6996ac66e1b25bcaa065a94856e625acf335efcfd863910ddb9ecccced20`. Model SHA-256: `bcff3e5c0dcaa9eb43eb3e01df8ed76001dc892d6eaac948725b12de87a980d8`.

Executed generation, validation, fitting, baseline evaluation, model export, SHA-256 verification and local CLI ranking. Independent runs produced identical model and dataset hashes on this environment. Twelve unittest methods passed, including numerical gradient checks, split/label invariants, malformed and oversized artifact rejection, bounded inference, reproducible fitting and baseline metrics. Normal ranking of the five-item example returned IDs 0, 2, 4, 3, 1.

Security review: only data-only JSON is parsed; compare against an independently trusted digest. SHA-256 detects alteration relative to that digest but does not authenticate a publisher. Fixed local output names are used; no DB connection, HTTP listener, network inference, credentials, external AI, pretrained checkpoint or real training records. Raw run outputs, virtual environment and private dataset locations are ignored. No application integration or Node dependency change. Application tests were not rerun. Existing picomatch HIGH and minimatch MODERATE findings remain documented and unsuppressed.

Phase 8.5C can separately review synthetic integration feasibility, including signed manifests, schema parity, authorization, eligibility and fallback tests. Deploying personalization requires real consent, evaluation and approval. No Phase 8.5C or Phase 9 work was started.
