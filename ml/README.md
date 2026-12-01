# HostelFit MealRank v0.1

**SYNTHETIC EXPERIMENT ONLY.** This is an isolated offline workspace. Its only dependency is CPython 3.14.6; the resolved Windows environment had zero installed third-party distributions. From the repository root in PowerShell:

```powershell
python -VV
python -m venv --without-pip ml/.venv
$python = ".\ml\.venv\Scripts\python.exe"
& $python -m unittest discover -s ml/tests -v
& $python ml/run.py train
$sha = (Get-Content -Raw ml/reference/v0.1/model.sha256).Trim()
& $python ml/run.py rank --input ml/runs/example.json --sha256 $sha
```

Use the verified Python version before creating the environment. There are no wheels to install. Training regenerates and validates its own dataset and overwrites only the named synthetic outputs under ml/runs. Never use this directory for private data. The validation-selected checkpoint, ordered feature names, full metrics, training trace, hashes and timing are written there. The small reference package is in ml/reference/v0.1. For an independently trained artifact, supply its independently verified expected digest. Decimal and timing differences can arise across Python/CPU builds.

The rank command accepts a JSON object with source SYNTHETIC_DATA and candidates containing a unique simulated food ID and a finite numeric vector in artifact order. Use the generated example for the exact shape. Input order breaks ties. Only trusted local experiments may invoke this CLI. Scores are relative utilities. See the [validation report](../docs/ai/PHASE-8.5B-VALIDATION.md).

The separate [v0.2 synthetic benchmark](../docs/ai/MEALRANK-V02-BENCHMARK.md) adds three offline experimental scorers and requires NumPy. Its outputs and configuration use their own namespace.
