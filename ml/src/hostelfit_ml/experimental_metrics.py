from collections import Counter, defaultdict
from hashlib import sha256
from math import log2
from random import Random
from time import perf_counter_ns
import numpy as np
from .experimental_data import comparisons
from .experimental_model import rank


def popularity(train):
    values=defaultdict(list)
    for s in train:
        for row,g in zip(s["candidates"],s["grades"]):
            if g is not None:
                values[row["id"]].append(g-1)
    return {k:sum(v)/(len(v)+2) for k,v in values.items()}


def metrics(grades, order):
    positions={i:p for p,i in enumerate(order)}
    pairs=comparisons(grades)
    correct=sum(positions[i]<positions[j] for i,j in pairs)
    ndcg=rr=None
    if None not in grades:
        def dcg(values):
            return sum((2**v-1)/log2(i+2) for i,v in enumerate(values[:3]))
        ideal=dcg(sorted(grades,reverse=True))
        ranked=[grades[i] for i in order]
        if ideal: ndcg=dcg(ranked)/ideal
        if 2 in ranked: rr=1/(ranked.index(2)+1)
    return correct,len(pairs),ndcg,rr


def summarize(rows):
    def ratio(a,b):
        return a/b if b else None
    def mean(key):
        values=[r[key] for r in rows if r[key] is not None]
        return ratio(sum(values),len(values))
    hits=sum(r["correct"] for r in rows)
    pairs=sum(r["pairs"] for r in rows)
    reasons=Counter(r["reason"] for r in rows if r["reason"])
    return dict(slates=len(rows),pairs=pairs,correct=hits,accuracy=ratio(hits,pairs),
                coverage=1-sum(reasons.values())/len(rows),fallback=sum(reasons.values())/len(rows),
                reasons=dict(reasons),ndcg3=mean("ndcg"),mrr=mean("rr"),
                ndcgSlates=sum(r["ndcg"] is not None for r in rows),mrrSlates=sum(r["rr"] is not None for r in rows),
                latencyUsP50=float(np.percentile([r["us"] for r in rows],50)),
                latencyUsP95=float(np.percentile([r["us"] for r in rows],95)))


def method_order(name, s, model, pop, seed):
    items = s["candidates"]
    reason=None
    order=list(range(len(items)))
    if name=="published":
        pass
    elif name=="random":
        Random(f'{seed}/{s["menuDayId"]}').shuffle(order)
    elif name in ("history","popularity"):
        if name=="history" and any(r["x"][5] for r in items):
            reason="MISSING_HISTORY"
        elif name=="popularity" and any(r["id"] not in pop for r in items):
            reason="UNKNOWN_FOOD"
        else:
            scores=[r["x"][4] if name=="history" else pop[r["id"]] for r in items]
            if max(scores)==min(scores): reason="TIED"
            else: order.sort(key=lambda i:-scores[i])
    else:
        result=rank(items,True,model)
        lookup={r["id"]:i for i,r in enumerate(items)}
        order=[lookup[i] for i in result["order"]]
        reason=result["reason"]
    return order, reason


def evaluate(name,slates,model,pop,seed):
    rows=[]
    for s in slates:
        start=perf_counter_ns()
        order, reason = method_order(name, s, model, pop, seed)
        us=(perf_counter_ns()-start)/1000
        correct,pairs,ndcg,rr=metrics(s["grades"],order)
        tags=[s["mechanism"],"unseen_user" if s["cold"] else "returning"]
        if s["novel"]:tags.append("unseen_food")
        if s["sparse"]:tags.append("sparse")
        rows.append(dict(owner=s["participant"],tags=tags,reason=reason,us=us,
                         correct=correct,pairs=pairs,ndcg=ndcg,rr=rr))
    by_group={tag:summarize([r for r in rows if tag in r["tags"]])
              for tag in sorted({t for r in rows for t in r["tags"]})}
    clusters=defaultdict(lambda:[0,0])
    for r in rows:
        group=clusters[r["owner"]]
        group[0]+=r["correct"]
        group[1]+=r["pairs"]
    rng=Random(seed)
    sample=list(clusters.values())
    estimates=[]
    for _ in range(400):
        hits,pairs=map(sum,zip(*rng.choices(sample,k=len(sample))))
        if pairs:estimates.append(hits/pairs)
    return dict(overall=summarize(rows),groups=by_group,
                participantBootstrap95=np.percentile(estimates,[2.5,97.5]).tolist() if estimates else None)
