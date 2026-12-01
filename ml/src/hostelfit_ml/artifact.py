import hashlib
import json
import math
import re
from pathlib import Path
from .data import TAG,names
from .model import dot

LIMIT=65536
CONFIG_KEYS={"seed","random_baseline_seed","epochs","learning_rate","l2","students","days","food_count","train_end","test_start"}


def canonical(obj):
    return json.dumps(obj,sort_keys=True,separators=(",",":"),allow_nan=False).encode()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def bounded_json(path, limit=LIMIT):
    with Path(path).open("rb") as stream: raw=stream.read(limit+1)
    if len(raw)>limit:raise ValueError("size limit")
    def unique(pairs):
        obj=dict(pairs)
        if len(obj)!=len(pairs):raise ValueError("duplicate key")
        return obj
    return raw,json.loads(raw,object_pairs_hook=unique,parse_constant=lambda _:reject())


def reject():
    raise ValueError("invalid numeric constant")


def vector(x,n,bound):
    if type(x)!=list or len(x)!=n or any(type(v) not in (float,int) or not -bound<=v<=bound for v in x):
        raise ValueError("invalid numeric vector")


def load(path,expected):
    raw,m=bounded_json(path)
    if digest(raw)!=expected:raise ValueError("digest mismatch")
    keys={"name","version","format","schema","features","vocab","weights","config","dataset_sha256","source","evaluation"}
    if (type(m)!=dict or set(m)!=keys or m["name"]!="HostelFit MealRank" or m["version"]!="0.1"
        or type(m["format"])!=int or m["format"]!=1 or m["schema"]!="pair-v1" or m["source"]!=TAG
        or m["evaluation"]!="results.json" or not re.fullmatch("[0-9a-f]{64}",m["dataset_sha256"])):
        raise ValueError("unsupported artifact")
    c=m["config"]
    if type(c)!=dict or set(c)!=CONFIG_KEYS or any(type(v)!=int for k,v in c.items() if k not in ("learning_rate","l2")):
        raise ValueError("invalid training config")
    vector([c["learning_rate"],c["l2"]],2,1)
    if not(0<c["learning_rate"]<=1 and 0<=c["l2"]<=1 and 1<=c["epochs"]<=100 and 10<=c["students"]<=100 and 10<=c["days"]<=60 and 0<c["train_end"]<c["test_start"]<c["days"] and c["food_count"]==10):
        raise ValueError("invalid training config")
    vs=m["vocab"]
    if type(vs)!=list or not 1<=len(vs)<=10 or any(type(i)!=int or not 0<=i<10 for i in vs) or sorted(set(vs))!=vs or m["features"]!=names(vs): raise ValueError("invalid feature schema")
    vector(m["weights"],len(m["features"]),16)
    return m


def rank(m,request):
    if type(request)!=dict or set(request)!={"source","candidates"} or request["source"]!=TAG:raise ValueError("synthetic input required")
    rows=request["candidates"]
    if type(rows)!=list or len(rows)>32:raise ValueError("candidate limit")
    scores={}
    for row in rows:
        if type(row)!=dict or set(row)!={"id","features"} or type(row["id"])!=int or not 0<=row["id"]<10 or row["id"] in scores:raise ValueError("invalid candidate")
        x=row["features"];vector(x,len(m["weights"]),8)
        scores[row["id"]]=dot(m["weights"],x)
    return sorted(scores.items(),key=lambda pair:-pair[1])
