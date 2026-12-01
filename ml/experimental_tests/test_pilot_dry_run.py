"""Regression checks for the sealed fictional training path."""
from copy import deepcopy
from datetime import date
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import pilot_dry_run as pilot


class PilotDryRunTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = pilot.generate()

    def test_pin_refuses_changed_bytes_and_participant_source(self):
        for change in ({"source":"PARTICIPANT_DERIVED"}, {"grades":[]}, {"schema":2}):
            with self.assertRaises(ValueError):
                pilot.verified_fixture(json.dumps({**self.data,**change}).encode())

    def test_cohorts_and_returning_dates(self):
        parts, _, assignments, cohorts = pilot.prepare(self.data)
        owners = {k:{s["owner"] for s in rows} for k,rows in parts.items()}
        self.assertFalse(owners["train"] & owners["independent"])
        self.assertFalse(owners["train"] & owners["validation"])
        self.assertFalse(owners["independent"] & owners["validation"])
        self.assertEqual(owners["train"],owners["returning"])
        self.assertEqual(len(assignments), len(self.data["rows"]))
        for p in self.data["rows"]:
            self.assertEqual(assignments[p["id"]],pilot.split(cohorts[p["owner"]],date.fromisoformat(p["date"])))

    def test_pair_labels_follow_displayed_side_after_publication_sort(self):
        parts, _, _, _ = pilot.prepare(self.data)
        by_id = {p["id"]:p for p in self.data["rows"]}
        for rows in parts.values():
            for s in rows:
                p = by_id[s["menuDayId"]]
                if p["choice"] in ("A","B"):
                    self.assertEqual(p["pair"][int(p["choice"]=="B")],s["winner"])
                    self.assertEqual(sum(s["grades"]),1)
                else:
                    self.assertIsNone(s["winner"])
                    self.assertEqual(s["grades"],[None,None])

    def test_late_grades_and_partition_outcomes_do_not_change_training(self):
        parts, pop, assignments, _ = pilot.prepare(self.data)
        changed = deepcopy(self.data)
        for p in changed["rows"]:
            if assignments[p["id"]] == "independent":
                p["choice"] = "B"
        for g in changed["grades"]:
            if assignments[g["receipt"]] != "train":
                g["value"] = "NEUTRAL"
        g = dict(changed["grades"][0],recorded="2032-01-13T07:00:00Z",value="DISLIKE")
        changed["grades"].append(g)
        after, new_pop, _, _ = pilot.prepare(changed)
        self.assertEqual(parts["train"],after["train"])
        self.assertEqual(pop,new_pop)
        self.assertTrue(any(s["unseen"] for s in parts["independent"]))
        self.assertTrue(any(s["sparse"] for s in parts["independent"]))

    def test_no_same_day_grade_or_late_training_answer(self):
        d=deepcopy(self.data)
        parts, _, _, _=pilot.prepare(d)
        slate=next(s for s in parts["train"] if s["winner"])
        p=next(p for p in d["rows"] if p["id"]==slate["menuDayId"])
        p["answered"]="2032-01-14T07:00:00Z"
        d["grades"].append(dict(receipt=p["id"],owner=p["owner"],date=p["date"],food=p["pair"][0],
                                recorded=p["shown"],value="LIKE"))
        after=pilot.prepare(d)[0]
        new=next(s for s in after["train"] if s["menuDayId"]==p["id"])
        self.assertEqual(new["candidates"],slate["candidates"])
        self.assertIsNone(new["winner"])

    def test_stable_reproduction_and_no_promotion(self):
        a=pilot.run()
        self.assertEqual(a,pilot.run())
        self.assertEqual(a["participantTraining"],"BLOCKED")
        self.assertEqual(a["deployment"],"NONE")
        self.assertEqual(set(a["traces"]),set(pilot.MODELS))
        self.assertEqual(a["selection"],pilot.choose(a["validation"]))

    def test_insufficient_comparisons_block_fit(self):
        from hostelfit_ml.experimental_model import matrix
        with self.assertRaisesRegex(ValueError,"No explicit"):
            matrix([{"grades":[None,None]}],"linear")

    def test_accuracy_weights_people_and_keeps_unjudged_exposures(self):
        parts=pilot.prepare(self.data)[0]
        template=next(row for row in parts["train"] if row["winner"])
        first, second=[item["id"] for item in template["candidates"]]
        rows=[dict(template,owner="fictional-one",winner=first) for _ in range(3)]
        rows.extend([dict(template,owner="fictional-two",winner=second),
                     dict(template,owner="fictional-three",winner=None)])
        result=pilot.evaluate(rows,{}, {})["published"]
        self.assertEqual((result["correct"],result["pairs"]),(3,4))
        self.assertEqual((result["owners"],result["judgedOwners"]),(3,2))
        self.assertEqual(result["macro"],.5)
        self.assertEqual((result["prompts"],result["coverage"]),(5,1))

    def test_held_out_outcomes_cannot_enter_validation(self):
        changed=deepcopy(self.data)
        original,pop,assignments,cohorts=pilot.prepare(self.data)
        for p in changed["rows"]:
            if assignments[p["id"]] in ("independent","returning"):
                p["choice"]="SKIP"
        after,new_pop,new_assignments,new_cohorts=pilot.prepare(changed)
        self.assertEqual((pop,assignments,cohorts),(new_pop,new_assignments,new_cohorts))
        for key in ("train","validation"):
            self.assertEqual(original[key],after[key])
