"""Compare a fresh default simulation with the reviewed synthetic benchmark."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REFERENCE = ROOT / "reference/experimental-v02"
RUN = ROOT / "runs/experimental-v02"
MEASUREMENTS = {"latencyUsP50", "latencyUsP95", "seconds", "pythonTracedPeakBytes"}


def scientific_results(value):
    if isinstance(value, dict):
        return {key: scientific_results(item) for key, item in value.items()
                if key not in MEASUREMENTS}
    if isinstance(value, list):
        return [scientific_results(item) for item in value]
    return value


def verify():
    saved = json.loads((REFERENCE / "benchmark.json").read_bytes())
    fresh = json.loads((RUN / "benchmark.json").read_bytes())
    if scientific_results(saved["runs"]) != scientific_results(fresh["runs"]) or saved["selection"] != fresh["selection"]:
        raise ValueError("Dataset, selection, metric or training trace mismatch")
    for result in saved["runs"]:
        seed = str(result["seed"])
        for model, training in result["training"].items():
            name = model + ".json"
            reference = (REFERENCE / "models" / seed / name).read_bytes()
            actual = (RUN / seed / name).read_bytes()
            if actual != reference or hashlib.sha256(actual).hexdigest() != training["sha256"]:
                raise ValueError(f"Model parameter or digest mismatch: {seed}/{model}")
        for name, field in [("slates.json","slatesSha256"),("observations.jsonl","observationsSha256")]:
            if hashlib.sha256((RUN / seed / name).read_bytes()).hexdigest() != result["manifest"][field]:
                raise ValueError(f"Dataset checksum mismatch: {seed}/{name}")
    print("Verified synthetic datasets, all model artifacts, selection, loss traces and predictive metrics.")


if __name__ == "__main__":
    verify()
