"""Run from any directory with the dedicated interpreter; writes only under ml/runs."""
import argparse
import json
import sys
import time
from pathlib import Path
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT/"src"))
from hostelfit_ml.artifact import canonical,digest,load,rank,bounded_json
from hostelfit_ml.data import TAG,generate,examples,names,encode,PERIODS
from hostelfit_ml.model import fit
from hostelfit_ml.evaluate import evaluate

OUT=ROOT/"runs"
def experiment():
    if OUT.is_symlink() or OUT.resolve().parent!=ROOT:raise ValueError("unsafe output directory")
    OUT.mkdir(exist_ok=True)
    def save(name,data):
        path=OUT/name
        if path.resolve().parent!=OUT or path.is_symlink():raise ValueError("unsafe output path")
        path.write_bytes(data)
    c=json.loads((ROOT/"configs/v01.json").read_text())
    rows=generate(c); dataset=canonical(rows); save("exposures.json",dataset)
    vocab,g=examples(rows)
    start=time.process_time()
    w,epoch,trace=fit(g["train"],g["validation"],c)
    elapsed=time.process_time()-start
    m=dict(name="HostelFit MealRank",version="0.1",format=1,schema="pair-v1",features=names(vocab),vocab=vocab,weights=w,config=c,dataset_sha256=digest(dataset),source=TAG,evaluation="results.json")
    artifact=canonical(m);save("model.json",artifact);save("model.sha256",digest(artifact).encode())
    loaded=load(OUT/"model.json",digest(artifact))
    sample=dict(source=TAG,candidates=[dict(id=i,features=encode(i,PERIODS[0],(0,0),vocab)) for i in range(5)])
    save("example.json",canonical(sample)); start=time.perf_counter()
    for _ in range(1000):rank(loaded,sample)
    micros=(time.perf_counter()-start)*1000
    result=dict(status="SYNTHETIC FEASIBILITY RESULTS",environment=sys.version,events=len(rows),labels={k:sum(r["outcome"]==k for r in rows) for k in ("A","B","tie","skip")},groups={k:len(v) for k,v in g.items()},dataset_sha256=digest(dataset),artifact_sha256=digest(artifact),artifact_bytes=len(artifact),best_epoch=epoch,training_cpu_s=elapsed,five_candidate_mean_us=micros,trace=trace,evaluation={k:evaluate(w,g["train"],g[k],c["random_baseline_seed"]) for k in ("held_out","returning")})
    save("results.json",canonical(result))
    print(json.dumps({k:v for k,v in result.items() if k!="trace"},indent=2))


if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("command",choices=["train","rank"]);parser.add_argument("--input",type=Path,default=OUT/"example.json");parser.add_argument("--sha256")
    args=parser.parse_args()
    if args.command=="train":experiment()
    else:
        if not args.sha256:parser.error("supply expected --sha256")
        print(json.dumps(rank(load(OUT/"model.json",args.sha256),bounded_json(args.input)[1])))
