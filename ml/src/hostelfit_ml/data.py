"""Self-contained simulator. No database, network or filesystem dependencies."""
from collections import Counter, defaultdict
from datetime import date, timedelta
import math
import random

TAG = "SYNTHETIC_DATA"
PERIODS = ("BREAKFAST", "LUNCH", "DINNER", "SNACK")
START = date(2030, 1, 1)


def split(student, day, c):
    if student % 5 == 3:
        return "validation" if c["train_end"] <= day < c["test_start"] else None
    if student % 5 == 4:
        return "held_out" if day >= c["test_start"] else None
    if day < c["train_end"]:
        return "train"
    return "returning" if day >= c["test_start"] else None


def generate(c):
    if not (10 <= c["students"] <= 100 and 10 <= c["days"] <= 60
            and c["food_count"] == 10 and 0 < c["train_end"] < c["test_start"] < c["days"]):
        raise ValueError("outside synthetic experiment budget")
    rng = random.Random(c["seed"])
    tastes = [[rng.gauss(0, 1.4) for _ in range(10)] for _ in range(c["students"])]
    for taste in tastes:
        taste[:5] = [2.7, -2.7, 0, 0.15, 0.15]
    rows = []
    for d in range(c["days"]):
        for s, taste in enumerate(tastes):
            group = split(s, d, c)
            if group is None or (s % 7 == 0 and d % 3):
                continue
            period = PERIODS[(s + d) % 4]
            # Shared five-day rotating publication order, with launch and withdrawal.
            eligible = [i for i in range(10) if (i != 9 or d >= c["test_start"])
                        and (i != 0 or d < c["test_start"] + 2)]
            offset = (d + PERIODS.index(period)) % len(eligible)
            menu = (eligible[offset:] + eligible[:offset])[:5]
            a, b = rng.sample(menu, 2)
            def utility(i):
                return taste[i] + (2.4 if period == "BREAKFAST" else -1.4) * (i == 2) + rng.gauss(0, 0.8)
            diff = utility(a) - utility(b)
            label = "skip" if rng.random() < .08 else "tie" if abs(diff) < .4 else "A" if diff > 0 else "B"
            rows.append(dict(source=TAG, student=s, date=(START+timedelta(days=d)).isoformat(),
                             period=period, menu=menu, a=a, b=b, outcome=label, split=group))
    validate(rows,c)
    return rows


def validate(rows,c):
    seen=set()
    for r in rows:
        s=r["student"]; d=(date.fromisoformat(r["date"])-START).days
        if (type(r["menu"])!=list or type(r["a"])!=int or type(r["b"])!=int or set(r)!={"source","student","date","period","menu","a","b","outcome","split"}
            or r["source"]!=TAG or r["outcome"] not in ("A","B","tie","skip")
            or type(s)!=int or not 0<=s<c["students"] or not 0<=d<c["days"]
            or r["period"] not in PERIODS or r["split"] is None or r["split"]!=split(s,d,c)
            or len(r["menu"])!=5 or len(set(r["menu"]))!=5
            or any(type(i)!=int or not 0<=i<10 for i in r["menu"])
            or (d<c["test_start"] and 9 in r["menu"]) or (d>=c["test_start"]+2 and 0 in r["menu"])
            or r["a"]==r["b"] or not {r["a"],r["b"]}<=set(r["menu"]) or (s,d) in seen):
            raise ValueError("invalid synthetic exposure")
        seen.add((s,d))


def names(vocab):
    return ([f"food:{i}" for i in vocab] +
            [f"{p}:{i}" for p in PERIODS for i in vocab] + ["net_prior","log_support","has_history"])


def encode(i,p,history,vocab):
    wins,n=history
    return ([int(i==j) for j in vocab]+[int(i==j and p==q) for q in PERIODS for j in vocab]
            +[(2*wins-n)/(n+2),math.log1p(n),int(n>0)])


def examples(rows):
    vocab=sorted({i for r in rows if r["split"]=="train" for i in r["menu"]})
    hist=defaultdict(lambda:[0,0]); counts=Counter(); groups=defaultdict(list)
    for r in sorted(rows,key=lambda r:(r["date"],r["student"])):
        s,a,b,p=r["student"],r["a"],r["b"],r["period"]
        if r["outcome"] not in ("A","B"):
            continue
        xa,xb=[encode(i,p,hist[s,i],vocab) for i in (a,b)]
        y=int(r["outcome"]=="A")
        groups[r["split"]].append(dict(x=[u-v for u,v in zip(xa,xb)],y=y,a=a,b=b,s=s,p=p,
            prior=counts[s],new=a not in vocab or b not in vocab, menu=r["menu"],
            no_item_history=not hist[s,a][1] and not hist[s,b][1]))
        for i,won in ((a,y),(b,1-y)):
            hist[s,i][0]+=won;hist[s,i][1]+=1
        counts[s]+=1
    return vocab,groups
