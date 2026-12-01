# MealRank v0.2 experimental model cards and results

**Synthetic research only.** The regularized linear ranker won the predeclared selection procedure. Across seeds its mean held-out accuracy was 56.91%, compared with 48.44% for published order and 56.55% for the explicit-history heuristic. The small gap over history and the sensitivity to preference drift limit the case for additional complexity.

Open the [offline benchmark report](../../ml/reference/experimental-v02/report.html) for every seed, method, scenario, timing and loss curve. The [aggregate measurements](../../ml/reference/experimental-v02/benchmark.json) include sample counts, fallback reasons, participant-bootstrap intervals, architecture sizes and all nine artifact digests. The [selection protocol](V02-BENCHMARK-PROTOCOL.md) describes the decision made before held-out scoring. The [original v0.1 model card](PHASE-8.5B-VALIDATION.md) and admin demonstration remain available.

## Observations, partitions and features

A simulated day exposes one shuffled four-food published slate per participating fictional student. Each rated candidate yields an explicit ordinal grade and a Phase 13A-shaped observation. The experiment compares unequal grades only within that prompt. A missing grade or equal pair supplies no direction. Real individual likes submitted on different occasions do not establish a comparable choice set.

Each of seeds 41, 73 and 107 generates 924 slates, split 504 training, 196 validation and 224 test. There are respectively 2,864, 2,823 and 2,790 explicit observations and 552, 558 and 554 held-out directional comparisons. The 36 fictional dates allocate days 1–21, 22–28 and 29–36 to the three partitions. Of 32 participants, 24 return across time, four appear only in validation and four only in test. Training uses ten foods. Validation and test introduce distinct unknown foods. Candidate and observation IDs are reproducible, fictional identifiers. The manifest records configuration, checksums, per-partition mechanism counts and descriptions.

| Label-generating mechanism              | Train slates | Validation | Test | Linear test accuracy, mean across seeds |
| --------------------------------------- | -----------: | ---------: | ---: | --------------------------------------: |
| Stable individual taste                 |          105 |         42 |   48 |                                  74.45% |
| Meal-period context                     |          105 |         42 |   48 |                                  57.52% |
| Food, cohort and period interaction     |           84 |         35 |   40 |                                  54.46% |
| Taste reversal halfway through calendar |          105 |         35 |   48 |                                  48.93% |
| Independent random preference           |          105 |         42 |   40 |                                  47.97% |

The generator randomly redraws 12% of otherwise structured preferences. Sparse participants omit 75% of grades, others 16%. Nutrition availability appears only in the example export payload. The scorer receives neither nutrition values nor identifiers.

The versioned input **preference-experimental-v2** preserves the six preference-v1 fields in order (four meal-period indicators, last signed explicit grade and history-missing indicator). It appends same-food feedback count capped at ten divided by ten, freshness equal to 1/(1 + elapsed days), and mean signed grade. With missing history all three extensions equal zero and the missing bit is set. Features use only earlier training feedback for that participant and food. Validation and test histories stay frozen. Limits, periods and scaling are constants. A regression independently reconstructs every vector from eligible past events. Rankings use only available, published items. A missing history, unknown food or complete score tie returns publication order. Absent consent, invalid or missing artifacts, invalid inputs and duplicate identities cannot produce a learned recommendation.

## Training and model cards

All scorers minimize the mean of log(1 + exp(−d)) over preferred-minus-less-preferred score differences d, plus half the L2 coefficient times the sum of squared weights. The implementation uses logaddexp. The loss derivative with respect to d is −sigmoid(−d). The two branches share parameters and propagate opposite derivatives. The final bias cancels. Seeded mini-batch SGD uses batches of 64, learning rate 0.04, L2 0.005, global gradient norm cap 5, up to 40 epochs and validation-loss patience 6. Checkpoints require improvement above 1e−6. Preprocessing and hyperparameters are fixed across seeds. Numerical central differences check every parameter of all three architectures.

| Candidate   | Architecture and interpretation                                                                                                                                                             | Parameters | Artifact bytes | Measured training seconds | Four-candidate p95 µs across seed runs |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------: | -------------: | ------------------------: | -------------------------------------: |
| Linear      | Zero-initialized affine score on nine inputs. Each signed weight × feature is an exact additive term, plus intercept.                                                                       |         10 |        758–761 |               0.042–0.058 |                              23.6–66.5 |
| Interaction | Same objective and initialization, with four period × last-grade terms and last-grade × freshness. Signed additive terms explain the expanded score. Sparse contexts increase overfit risk. |         15 |        874–878 |               0.035–0.039 |                              45.8–79.7 |
| Neural      | Shared 9 → 8 → 4 → 1 network, ReLU hidden layers, identity output, He-normal weights and zero biases. Learned nonlinearities complicate explanation. No causal attributions are provided.   |        121 |    3,045–3,060 |               0.091–0.276 |                              71.2–92.0 |

All three cards apply only to offline synthetic comparative prompts. Scores are relative utilities. They carry no probability, health or nutrition interpretation. Published order resolves individual score ties. Whole-slate spread ≤ 1e−12 triggers fallback. A shared seed-41 fixture verifies Python and TypeScript scores to absolute tolerance 1e−10 for bounded float64 inputs with different accumulation order. ReLU, ranking, additive terms and fallback paths run locally. The API does not register the experimental scorer as a route.

## Evaluation and interpretation

| Method                   | Seed 41 accuracy | Seed 73 | Seed 107 | Mean NDCG@3 | Mean reciprocal rank | Mean coverage |
| ------------------------ | ---------------: | ------: | -------: | ----------: | -------------------: | ------------: |
| Published order          |           48.55% |  47.49% |   49.28% |        .668 |                 .625 |          100% |
| Seeded random            |           49.82% |  45.70% |   51.81% |        .668 |                 .635 |          100% |
| Last explicit preference |           57.07% |  56.45% |   56.14% |        .724 |                 .715 |        64.73% |
| Training-only popularity |           51.45% |  49.46% |   46.93% |        .670 |                 .619 |        81.25% |
| Linear                   |           57.97% |  57.35% |   55.42% |        .727 |                 .709 |        67.26% |
| Interaction              |           57.97% |  57.71% |   55.60% |        .729 |                 .712 |        67.26% |
| Neural                   |           57.61% |  54.84% |   56.32% |        .722 |                 .694 |        67.26% |

Coverage measures slates receiving a method's ordering. All judged pairs remain in accuracy even on fallback. Graded NDCG@3 requires a fully judged slate and nonzero ideal gain. Reciprocal rank additionally requires a like. Per-seed denominators and 400-resample participant-cluster intervals are in the aggregate results. Linear coverage is zero for unseen participants and unseen foods by policy. The mean test accuracy on their fallback orders was 50.84% and 47.32% respectively. Returning participants averaged 57.87%, sparse participants 65.19%. Slices overlap. The mean validation accuracies were 59.13% linear, 59.19% interaction and 56.65% neural. Neither challenger cleared the two-point promotion margin. Held-out results did not determine selection. v0.1 has a different food vocabulary and feature schema. Its separate reproduction used the pinned weights and returned 48/72 versus 29/72 for published order.

Timing measures local elapsed time including fallback dispatch for inference. Training memory measurements use Python tracemalloc and do not represent whole-process RSS. Timing varies with machine load. These results quantify recovery of fictional preference patterns. They cannot establish accuracy, fairness or benefit for students.

## Reproduction and research boundary

Use Windows Python 3.14.6 with the separately pinned NumPy 2.5.2. The simulator, training and report generation run on CPU offline. From the repository root:

```powershell
python ml/benchmark_v02.py
python ml/verify_v02.py
python -m unittest discover -s ml/experimental_tests
python -m unittest discover -s ml/tests
pnpm test:unit
```

The runner accepts a local configuration with `--config`. Outputs under ignored `ml/runs/experimental-v02` include per-seed JSONL observations, slates, manifests, inspectable JSON model artifacts and SHA-256 sidecars. It writes the validation selection before evaluating test labels. Compare the digests against the reviewed aggregate reference, never a digest supplied by an untrusted artifact source. The portable fixture embeds all three seed-41 artifacts. No executable deserialization or external service is required. Two independent runs reproduced all nine model digests, manifests, predictive metrics, intervals and loss traces on this environment.

Future participant work requires a separately approved collection protocol, informed research opt-in, explicit comparable exposure and labels, withdrawal-aware dataset versioning, protected retention and sufficient independent participants for a prospective held-out evaluation. Simulator counts are not a sample-size justification. No inference deployment or real-data training follows automatically from model selection. The next decision is whether an ethically approved participant study is feasible.
