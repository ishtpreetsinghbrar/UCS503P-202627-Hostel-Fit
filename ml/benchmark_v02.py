"""Offline CPU benchmark. Accepts a simulation configuration, never a dataset."""
import argparse
from collections import Counter
import json
import os
from pathlib import Path
import platform
from statistics import mean
import sys
from time import perf_counter
import tracemalloc

os.environ["OPENBLAS_NUM_THREADS"]="1"
os.environ["OMP_NUM_THREADS"]="1"
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT/"src"))
from hostelfit_ml.artifact import canonical,digest
from hostelfit_ml.experimental_data import DEFINITIONS,FEATURE,MECHANISMS,simulate
from hostelfit_ml.experimental_model import MODELS,artifact,fit,load_model,rank
from hostelfit_ml.experimental_metrics import evaluate,popularity
import numpy as np


def save(path,obj):
    path.write_bytes(canonical(obj))


def aggregate(results,name,tag=None):
    vals=[r["validation"][name] for r in results]
    return mean((v["groups"][tag] if tag else v["overall"])["accuracy"] for v in vals)


def choose(results,margin):
    incumbent="linear"
    for name in MODELS[1:]:
        if (aggregate(results,name)>=aggregate(results,incumbent)+margin
            and all(r["validation"][name]["overall"]["coverage"]>=r["validation"][incumbent]["overall"]["coverage"] for r in results)
            and all(aggregate(results,name,t)>=aggregate(results,incumbent,t)-.05 for t in MECHANISMS)):
            incumbent=name
    return incumbent


def run(config):
    out=ROOT/"runs"/"experimental-v02"
    out.mkdir(parents=True,exist_ok=True)
    runs=[]
    pending=[]
    for seed in config["seeds"]:
        folder=out/str(seed)
        folder.mkdir(exist_ok=True)
        slates,obs=simulate(seed,config["participants"],config["days"])
        save(folder/"slates.json",slates)
        observations=b"".join(canonical(r)+b"\n" for r in obs)
        if seed == config["seeds"][0]:
            save(out/"observation-example.json", obs[0])
        (folder/"observations.jsonl").write_bytes(observations)
        parts={p:[s for s in slates if s["split"]==p] for p in ("train","validation","test")}
        manifest=dict(source="SYNTHETIC_TEST",generator="comparative-simulator-v1",feature=FEATURE,
                      seed=seed,config=config,observations=len(obs),slates=len(slates),mechanisms=DEFINITIONS,
                      splitCounts={p:len(rows) for p,rows in parts.items()},
                      scenarioCounts={p:dict(Counter(s["mechanism"] for s in rows)) for p,rows in parts.items()},
                      observationsSha256=digest(observations),slatesSha256=digest(canonical(slates)))
        save(folder/"manifest.json",manifest)
        summary=dict(seed=seed,manifest=manifest,validation={},training={},test={})
        models={}
        hashes={}
        pop=popularity(parts["train"])
        for name in MODELS:
            start=perf_counter()
            tracemalloc.start()
            params,epoch,trace=fit(name,seed,parts["train"],parts["validation"],config)
            peak=tracemalloc.get_traced_memory()[1]
            tracemalloc.stop()
            elapsed=perf_counter()-start
            a=artifact(name,params,digest(canonical(manifest)),config,seed,trace,epoch)
            raw=canonical(a)
            hashes[name]=digest(raw)
            (folder/(name+".json")).write_bytes(raw)
            (folder/(name+".sha256")).write_text(hashes[name]+"\n",encoding="ascii")
            models[name]=load_model(raw,hashes[name])
            summary["training"][name]=dict(parameters=sum(w.size+b.size for w,b in params),bytes=len(raw),
                seconds=elapsed,pythonTracedPeakBytes=peak,epochs=len(trace),bestEpoch=epoch,trace=trace,sha256=hashes[name])
        for name in ("published","random","history","popularity",*MODELS):
            summary["validation"][name]=evaluate(name,parts["validation"],models.get(name),pop,seed)
        runs.append(summary)
        pending.append((parts["test"],models,pop))
    selected=choose(runs,config["promotion_margin"])
    decision=dict(selected=selected,validationMeans={n:aggregate(runs,n) for n in MODELS},
                  frozenArtifacts=[{k:v["sha256"] for k,v in r["training"].items()} for r in runs])
    save(out/"selection.json",decision)
    for r,(test,models,pop) in zip(runs,pending):
        for name in r["validation"]:
            r["test"][name]=evaluate(name,test,models.get(name),pop,r["seed"])
    report=dict(source="SYNTHETIC_ONLY",selection=decision,runs=runs,
                environment=dict(python=platform.python_version(),numpy=np.__version__,cpu=platform.processor(),os=platform.system()))
    save(out/"benchmark.json",report)
    from hostelfit_ml.experimental_report import render
    (out/"report.html").write_text(render(json.loads((out/"benchmark.json").read_bytes())),encoding="utf-8")
    # Small portable parity package from the first seed, with independent Python outputs.
    seed=runs[0]["seed"]
    items=[dict(id=str(i),available=True,published=True,known=True,x=x) for i,x in enumerate([
        [1,0,0,0,1,0,.5,.5,.4],[1,0,0,0,-1,0,.2,.25,-1],[1,0,0,0,0,0,.4,.1,0]])]
    fixture={}
    for name in MODELS:
        raw=(out/str(seed)/(name+".json")).read_bytes()
        sha=digest(raw)
        fixture[name]=dict(raw=raw.decode(),sha=sha,candidates=items,result=rank(items,True,load_model(raw,sha)))
    save(out/"parity.json",fixture)
    print("SYNTHETIC_ONLY",selected,out/"report.html")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--config",type=Path,default=ROOT/"configs/experimental-v02.json")
    run(json.loads(parser.parse_args().config.read_bytes()))
