import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from hostelfit_ml.preference_features import encode

class PreferenceParity(unittest.TestCase):
    def test_shared_vectors(self):
        for row in json.loads((ROOT / "reference/preference-v1/features.json").read_text()):
            with self.subTest(period=row["period"]):
                self.assertEqual(encode(row["period"], row["previous"]), row["vector"])

