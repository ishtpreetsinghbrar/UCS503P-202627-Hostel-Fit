import math
import random
from collections import Counter
from .model import dot,loss
from .data import PERIODS


def metrics(values):
    n=len(values)
    return dict(n=n,accuracy=sum(.5 if z==0 else int((z>0)==bool(y)) for z,y in values)/n,
                log_loss=sum(loss(z,y) for z,y in values)/n) if n else dict(n=0,accuracy=None,log_loss=None)


def evaluate(w,train,rows,seed):
    wins=Counter(); seen=Counter()
    for r in train:
        wins[r["a"] if r["y"] else r["b"]]+=1
        seen.update([r["a"],r["b"]])
    def popularity(i):return math.log((1+wins[i])/(1+seen[i]-wins[i]))
    rng=random.Random(seed)
    by={k:[] for k in ("MealRank","published","popularity","random")}
    slices={k:[] for k in ("new_student","sparse","familiar","new_food","no_item_history",*PERIODS)}
    for r in rows:
        a,b,y=r["a"],r["b"],r["y"]
        z=dot(w,r["x"])
        scores=(z,1 if r["menu"].index(a)<r["menu"].index(b) else -1,popularity(a)-popularity(b),rng.choice([-1,1]))
        for bucket,value in zip(by.values(),scores):bucket.append((value,y))
        for key in [r["p"],"new_student" if not r["prior"] else "sparse" if r["prior"]<5 else "familiar"]:
            slices[key].append((z,y))
        if r["new"]:slices["new_food"].append((z,y))
        if r["no_item_history"]:slices["no_item_history"].append((z,y))
    return dict(models={k:metrics(v) for k,v in by.items()},slices={k:metrics(v) for k,v in slices.items()},
                comparison_coverage=len(by["MealRank"])/len(rows))
