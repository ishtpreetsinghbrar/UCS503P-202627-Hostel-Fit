"""Independent executable checks for the synthetic experiments and unchanged v0.1."""
import json
from collections import defaultdict
from datetime import date
from pathlib import Path
import sys
import unittest

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from hostelfit_ml import artifact, data, evaluate
from hostelfit_ml.experimental_data import features, comparisons, simulate, RATINGS
from hostelfit_ml.experimental_metrics import metrics
from hostelfit_ml.experimental_model import (
    MODELS, SHAPES, initialize, objective, load_model, optional_model, rank, additive_contributions,
)


class BenchmarkTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.slates, cls.obs = simulate(41, 32, 36)
        cls.gold = json.loads((ROOT / "reference/experimental-v02/parity.json").read_bytes())

    def test_reproducible_simulation(self):
        self.assertEqual((self.slates, self.obs), simulate(41, 32, 36))
        self.assertEqual(len({r["menuItemId"] for r in self.obs}), len(self.obs))

    def test_partitions(self):
        cold = defaultdict(set)
        novel = defaultdict(set)
        dates = defaultdict(list)
        for s in self.slates:
            dates[s["split"]].append(s["date"])
            if s["cold"]:
                cold[s["split"]].add(s["participant"])
            for c in s["candidates"]:
                if not c["known"]:
                    novel[s["split"]].add(c["id"])
        self.assertLess(max(dates["train"]), min(dates["validation"]))
        self.assertLess(max(dates["validation"]), min(dates["test"]))
        self.assertFalse(cold["validation"] & cold["test"])
        trained = {s["participant"] for s in self.slates if s["split"] == "train"}
        self.assertFalse(trained & (cold["test"] | cold["validation"]))
        self.assertTrue(novel["test"] and novel["validation"])
        self.assertFalse(novel["test"] & novel["validation"])

    def test_reconstruct_features_from_earlier_training_events_only(self):
        history = defaultdict(list)
        for s in self.slates:
            day = (date.fromisoformat(s["date"]) - date(2030, 1, 1)).days
            for c in s["candidates"]:
                prior = history[s["participant"], c["id"]]
                self.assertTrue(all(d < day for d, _ in prior))
                self.assertEqual(features(s["period"], prior, day), c["x"])
            if s["split"] == "train":
                for c, grade in zip(s["candidates"], s["grades"]):
                    if grade is not None:
                        history[s["participant"], c["id"]].append((day, RATINGS[grade]))
        self.assertEqual(features("LUNCH", [(1,"DISLIKE"),(3,"LIKE")],6), [0,1,0,0,1,0,.2,.25,0])

    def test_missing_and_tied_grades(self):
        self.assertEqual(comparisons([1, None, 1, 2]), [(3,0),(3,2)])
        self.assertEqual(metrics([2,1,0],[0,1,2]), (3,3,1,1))
        self.assertEqual(metrics([None,0],[1,0]), (0,0,None,None))
        self.assertEqual(metrics([0,0],[1,0]), (0,0,None,None))

    def test_gradients(self):
        rng = np.random.default_rng(11)
        for kind in MODELS:
            n = SHAPES[kind][0]
            wins, losses = rng.normal(size=(2,5,n))
            params = initialize(kind, 7)
            _, grads = objective(params, wins, losses, .015)
            for layer, gradient in zip(params, grads):
                for p, g in zip(layer, gradient):
                    for i in np.ndindex(p.shape):
                        old = p[i]
                        p[i] = old + 1e-6
                        plus = objective(params,wins,losses,.015)[0]
                        p[i] = old - 1e-6
                        minus = objective(params,wins,losses,.015)[0]
                        p[i] = old
                        self.assertAlmostEqual((plus-minus)/2e-6, g[i], places=6)

    def test_large_margins(self):
        params = [(np.array([[1000.0]]), np.zeros(1))]
        loss, grad = objective(params,np.array([[1.],[-1.]]),np.array([[-1.],[1.]]),0)
        self.assertEqual(loss, 1000.)
        self.assertTrue(all(np.isfinite(g).all() for g in grad[0]))

    def test_artifacts_and_explanations(self):
        for kind,g in self.gold.items():
            raw = g["raw"].encode()
            model = load_model(raw,g["sha"])
            rows = g["candidates"]
            result = rank(rows,True,model)
            self.assertEqual(result,g["result"])
            self.assertEqual(rank(rows,False,model)["reason"],"NO_CONSENT")
            self.assertEqual(rank(rows,True,None)["reason"],"NO_MODEL")
            self.assertEqual(rank(rows,True,optional_model(raw+b" ",g["sha"]))["reason"],"NO_MODEL")
            if kind != "neural":
                for row, score in zip(rows,result["scores"]):
                    bias, terms = additive_contributions(model,row["x"])
                    self.assertAlmostEqual(bias+sum(terms),score)
            with self.assertRaises(ValueError):
                load_model(raw+b" ",g["sha"])
            bad = json.loads(raw)
            bad["layers"][0]["b"] = []
            corrupted = artifact.canonical(bad)
            with self.assertRaises(ValueError):
                load_model(corrupted,artifact.digest(corrupted))

    def test_original_benchmark_without_retraining(self):
        model = artifact.load(ROOT/"reference/v0.1/model.json",
            "bcff3e5c0dcaa9eb43eb3e01df8ed76001dc892d6eaac948725b12de87a980d8")
        config = model["config"]
        _, groups = data.examples(data.generate(config))
        scores = evaluate.evaluate(model["weights"],groups["train"],groups["held_out"],config["random_baseline_seed"])["models"]
        for name, correct in [("MealRank",48),("published",29)]:
            self.assertEqual(scores[name]["n"],72)
            self.assertAlmostEqual(scores[name]["accuracy"]*72,correct)
