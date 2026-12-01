# Administrator AI Research Lab

The overview displays the preparation status of the [draft participant pilot protocol](pilot/README.md). Pilot enrollment and collection remain closed.

Start the local development API with `HOSTELFIT_MEALRANK_DEMO=1`, then sign in to the [admin portal](http://localhost:3000) and select **AI Research Lab**. The seven links below open the corresponding section after sign-in. Results and training histories come from the reviewed Phase 13B.0 synthetic experiment.

| Section                                                                                | Academic demonstration                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Overview](http://localhost:3000/workspace/ai-lab#overview)                            | Compare parameter count, artifact size, mean validation accuracy and the active seed’s held-out accuracy. The two-point validation promotion margin, coverage and mechanism criteria retained linear.                                                                                                      |
| [Live simulator](http://localhost:3000/workspace/ai-lab#simulator)                     | Choose seed 41 and Stable preferences. Run comparison. Change Food A’s last grade or feedback age and run again. Compare published order, last explicit grade and three trained models on the identical eligible menu. Try First visit, Unseen food or Missing features for publication-order fallback.    |
| [Benchmark analytics](http://localhost:3000/workspace/ai-lab#benchmark)                | First select overall pairwise accuracy, then the drift scenario. Switch seed or metric. The table gives validation and held-out values, held-out denominator and percentage-point difference against the explicit-history heuristic. Scores from each participant are correlated.                          |
| [Training analytics](http://localhost:3000/workspace/ai-lab#training)                  | Select neural and compare all architectures. Inspect raw epoch losses in the table. The marker is the selected validation checkpoint. Duration is a measurement from the saved run.                                                                                                                        |
| [Architecture and explainability](http://localhost:3000/workspace/ai-lab#architecture) | After a rankable simulation, select a food. For linear or interaction, compare signed contributions plus bias with the output. For neural, select a layer and neuron to inspect weights, bias and actual activation. The diagram derives from verified dimensions. Activations alone do not explain cause. |
| [Integrity and reproducibility](http://localhost:3000/workspace/ai-lab#integrity)      | Compare the saved SHA-256, training seed and dataset manifest identity with the model card. Verification refers to the current API process’s in-memory copy.                                                                                                                                               |
| [Original v0.1 demo](http://localhost:3000/workspace/ai-lab#original)                  | Open the original fixed breakfast, inspect its score factors and compare the two fallback examples. Its 48/72 result comes from a different synthetic dataset.                                                                                                                                             |

## Boundaries and inputs

The development API registers the two research endpoints only with the explicit flag and a loopback API host. The administrator route group requires an active authenticated ADMIN. Socket-peer loopback checks apply with proxy trust disabled. Exact-origin checks, credentialed sessions and private caching policy remain in effect. The POST requires the existing browser marker and CSRF token. The global rate limit applies to reads. Simulation allows 30 requests/minute per IP with a 4 KiB body limit. The simulator has no database handle, participant export, arbitrary path, executable input or training command.

- `GET /api/v1/admin/ai-lab/research` returns a bounded projection of the pinned aggregate report and nine artifact verification results. A digest embedded in the API pins the report bytes. Its recorded hashes pin each fixed model file. The loader checks model version, provenance, dimensions, numeric parameters, feature schema, seed and model kind. Missing or invalid files have an explicit unavailable state. Restart the API after restoring a file to refresh the cached snapshot.
- `POST /api/v1/admin/ai-lab/simulate` accepts a supported seed (41, 73 or 107), meal period and one to five unique fictional foods (A, B, C, D or NEW) with published/available flags. Each history contains up to ten strictly increasing day indices from 0 to 29 and signed ordinal ratings. Day 30 is the comparison day. Empty history means no feedback. Null history exercises unsupported features. The lab derives all numerical features server-side. Unsupported request structure is rejected.
- Only eligible foods appear in results. For each method, scalar scores follow original eligible order and the separately returned ranking gives display order. Scores have method-specific scales. Exact ties retain candidate order. A model fallback carries a reason and an empty score list. The simulator uses the same trained forward pass and feature transformations as the parity tests. No input represents a real student.
- `GET /api/v1/admin/ai-lab` retains the original v0.1 demonstration. Student applications have no dependency on these endpoints.

## Sources and reproduction

The [benchmark protocol](V02-BENCHMARK-PROTOCOL.md), [model cards](MEALRANK-V02-BENCHMARK.md) and [saved measurements](../../ml/reference/experimental-v02/benchmark.json) document the experiment. Mean metrics in the overview average seeds. The benchmark explorer displays individual seed partitions and supported slices. Graded ranking metrics use their recorded eligible sample counts. Missing metrics display as unavailable. The simulator is an interactive fictional example outside the held-out evaluation.

From the repository root in the documented CPU Python/NumPy environment:

```powershell
python ml/benchmark_v02.py
python ml/verify_v02.py
```

These commands run offline. The lab never launches them. No participant pilot has started. Further work requires approval, affirmative consent, withdrawal-aware retention, sufficient comparable exposures and independent evaluation cohorts. No model has approval for student-facing recommendations or public deployment.

## Phase 13C verification

The final validation included 228 TypeScript unit tests, 532 PostgreSQL/API integration tests, 21 Python tests, 48 cross-browser portal checks, one native Chromium zoom check, three real authenticated administrator journeys and one real student journey. All 834 executions passed. The API, student portal and admin portal built successfully. Formatting, lint and type checking passed.

The authenticated journeys exercised the simulator, the neural inspector, saved analytics, the original demonstration, anonymous/student denial, post-logout access, keyboard interaction and accessibility checks. Layout checks covered 1440, 768, 390 and 360 pixels. A separate disposable Chromium profile applied actual 200% browser zoom to the built analytics views using the saved synthetic report and a fictional session fixture. Eight development migrations were current. Database reconstruction and seed checks used disposable test databases.
