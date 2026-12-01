import json
import math
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import run
from hostelfit_ml import artifact as ar
from hostelfit_ml import data, model, evaluate

class Experiment(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.c=json.loads((ROOT/"configs/v01.json").read_text())
        cls.rows=data.generate(cls.c)
        cls.vocab,cls.g=data.examples(cls.rows)

    def test_generation(self):
        self.assertEqual(self.rows,data.generate(self.c))
        self.assertTrue(all(r["source"]==data.TAG for r in self.rows))
        self.assertEqual({r["outcome"] for r in self.rows},{"A","B","tie","skip"})

    def test_schema_and_availability(self):
        for change in [dict(source="other"),dict(a=True),dict(a=999),dict(outcome="click"),dict(split="held_out"),dict(password="x")]:
            with self.subTest(change=change),self.assertRaises(ValueError):
                data.validate([self.rows[0]|change],self.c)
        with self.assertRaises(ValueError):data.validate(self.rows[:1]*2,self.c)
        self.assertNotIn(9,self.vocab)
        self.assertTrue(all(r["a"] in r["menu"] and r["b"] in r["menu"] for r in self.rows))

    def test_labels(self):
        self.assertEqual(sum(map(len,self.g.values())),sum(r["outcome"] in ("A","B") for r in self.rows))
        self.assertTrue(all(r["a"]!=r["b"] for r in self.rows))

    def test_splits(self):
        groups={k:{r["s"] for r in rows} for k,rows in self.g.items()}
        for a,b in [("train","validation"),("train","held_out"),("validation","held_out")]:
            self.assertTrue(groups[a].isdisjoint(groups[b]))
        self.assertEqual(groups["train"],groups["returning"])
        dates=lambda k:[r["date"] for r in self.rows if r["split"]==k]
        self.assertLess(max(dates("train")),min(dates("validation")))
        self.assertLess(max(dates("validation")),min(dates("returning")))

    def test_no_current_or_future_outcome_in_features(self):
        i=next(i for i,r in enumerate(self.rows) if r["outcome"] in ("A","B"))
        x=data.examples(self.rows)[1]["train"][0]["x"]
        altered=self.rows[:i]+[self.rows[i]|dict(outcome="A" if self.rows[i]["outcome"]=="B" else "B")]+self.rows[i+1:]
        self.assertEqual(data.examples(altered)[1]["train"][0]["x"],x)
        first=self.g["held_out"][0]
        self.assertEqual(first["prior"],0)
        self.assertTrue(first["no_item_history"])

    def test_objective(self):
        rows=self.g["train"][:7];w=[.11]*len(rows[0]["x"])
        cost,grad=model.objective(w,rows,.02)
        for j in range(len(w)):
            plus=w.copy();minus=w.copy();plus[j]+=1e-5;minus[j]-=1e-5
            self.assertAlmostEqual(grad[j],(model.objective(plus,rows,.02)[0]-model.objective(minus,rows,.02)[0])/2e-5,places=7)
        self.assertAlmostEqual(model.loss(0,1),math.log(2))
        self.assertEqual(model.loss(1000,0),1000)
        self.assertEqual(model.sigmoid(-1000),0)

    def test_initialization_and_checkpoint(self):
        train,val=self.g["train"][:20],self.g["validation"][:10]
        with patch.object(model,"objective",wraps=model.objective) as observed:
            w,epoch,trace=model.fit(train,val,self.c)
            self.assertTrue(all(v==0 for v in observed.call_args_list[0].args[0]))
        self.assertTrue(all(map(math.isfinite,w)))
        self.assertEqual(epoch,min(trace,key=lambda row:row[2])[0])
        self.assertEqual(w,model.fit(train,val,self.c)[0])

    def test_metrics_and_baselines(self):
        self.assertAlmostEqual(evaluate.metrics([(0,1),(1,1),(-1,1)])["accuracy"],.5)
        self.assertAlmostEqual(evaluate.metrics([(0,1)])["log_loss"],math.log(2))
        ex=self.g["train"][0]|dict(a=1,b=2,y=1,menu=[1,2])
        scores=evaluate.evaluate([0]*len(ex["x"]),[ex],[ex],73)["models"]
        self.assertEqual(scores["published"]["accuracy"],1)
        self.assertEqual(scores["popularity"]["accuracy"],1)
        self.assertEqual(scores["MealRank"]["accuracy"],.5)
        self.assertEqual(scores,evaluate.evaluate([0]*len(ex["x"]),[ex],[ex],73)["models"])

class Package(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.path=Path(self.tmp.name)/"artifact"
        self.m=dict(name="HostelFit MealRank",version="0.1",format=1,schema="pair-v1",features=data.names([1]),vocab=[1],weights=[.1]*8,config=json.loads((ROOT/"configs/v01.json").read_text()),dataset_sha256="0"*64,source=data.TAG,evaluation="results.json")
    def load(self,m):
        raw=ar.canonical(m);self.path.write_bytes(raw);return ar.load(self.path,ar.digest(raw))
    def test_integrity(self):
        self.assertEqual(self.load(self.m),self.m)
        with self.assertRaises(ValueError):ar.load(self.path,"0"*64)
    def test_invalid_artifact(self):
        for update in [dict(weights=[0]),dict(weights=[True]*8),dict(features=[]),dict(vocab=[2,1]),dict(weights=[17]*8),dict(extra="no")]:
            with self.subTest(update=update),self.assertRaises(ValueError): self.load(self.m|update)
    def test_invalid_bytes(self):
        for raw in [b"x"*65537,b'{"x":1,"x":2}',b'{"x":NaN}',b"not a JSON model"]:
            self.path.write_bytes(raw)
            with self.assertRaises(ValueError):ar.load(self.path,ar.digest(raw))
    def test_rank(self):
        def rank(rows):return ar.rank(self.m,dict(source=data.TAG,candidates=rows))
        r=dict(id=2,features=[0]*8)
        self.assertEqual(rank([]),[])
        self.assertEqual(rank([r]),[(2,0)])
        self.assertEqual(rank([r,r|dict(id=1)]),[(2,0),(1,0)])
        for bad in [[r,r],[r]*33,[r|dict(features=[math.inf]*8)],[r|dict(features=[1])],[r|dict(features=["1"]*8)]]:
            with self.assertRaises(ValueError):rank(bad)
