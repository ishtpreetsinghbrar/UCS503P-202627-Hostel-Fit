"""Emit conformance examples from the original Python scorer without fitting."""
import json
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "src"))
from hostelfit_ml.artifact import load, rank
from hostelfit_ml.data import encode, TAG
from hostelfit_ml.model import sigmoid


def main():
    reference = root / "reference/v0.1"
    model = load(reference / "model.json", (reference / "model.sha256").read_text().strip())
    warm = encode(0, "BREAKFAST", (5, 6), model["vocab"])
    cold = encode(1, "DINNER", (0, 0), model["vocab"])
    almost = warm.copy()
    almost[-2] += 1e-9
    large = [8 if weight > 0 else -8 for weight in model["weights"]]
    examples = [
        ("ordinary", [cold, warm]),
        ("ties", [warm, warm]),
        ("near", [warm, almost]),
        ("limits", [large, [-x for x in large]]),
        ("empty", []),
        ("single", [cold]),
    ]
    cases = []
    for name, vectors in examples:
        rows = [dict(id=8-i, features=x) for i, x in enumerate(vectors)]
        ranked = rank(model, dict(source=TAG, candidates=rows))
        scores = dict(ranked)
        probability = sigmoid(scores[8] - scores[7]) if len(rows) == 2 else None
        cases.append(dict(name=name, rows=rows, ranked=ranked, p=probability))

    for invalid in ([0]*47, [float("nan")]*48, [float("inf")]*48, [9]*48):
        try:
            rank(model, dict(source=TAG, candidates=[dict(id=0, features=invalid)]))
        except ValueError:
            continue
        raise AssertionError("Python accepted an invalid vector")

    print(json.dumps(cases, allow_nan=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
