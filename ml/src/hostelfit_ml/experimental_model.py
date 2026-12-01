"""CPU float64 models trained only by the separate synthetic experiment runner."""
from copy import deepcopy
import math
import numpy as np
from .artifact import canonical, digest
from .experimental_data import FEATURE, comparisons

SHAPES = {"linear": (9, 1), "interaction": (14, 1), "neural": (9, 8, 4, 1)}
MODELS = tuple(SHAPES)


def transform(x, kind):
    x = np.asarray(x, dtype=np.float64)
    if kind == "interaction":
        return np.concatenate((x, x[..., :4] * x[..., 4:5], x[..., 4:5] * x[..., 7:8]), axis=-1)
    return x


def initialize(kind, seed):
    rng = np.random.default_rng(seed)
    sizes = SHAPES[kind]
    return [(rng.normal(0, math.sqrt(2 / n), (n, m)) if kind == "neural"
             else np.zeros((n, m)), np.zeros(m)) for n, m in zip(sizes, sizes[1:])]


def additive_contributions(model, features):
    kind, params = model
    if kind == "neural":
        raise ValueError("Nonlinear model")
    weight, bias = params[0]
    return float(bias[0]), (transform(features, kind) * weight[:, 0]).tolist()


def forward(params, x):
    layers = [x]
    for i, (weight, bias) in enumerate(params):
        value = layers[-1] @ weight + bias
        layers.append(np.maximum(0, value) if i < len(params)-1 else value)
    return layers[-1][:, 0], layers


def objective(params, winners, losers, l2):
    n = len(winners)
    score, layers = forward(params, np.concatenate((winners, losers)))
    diff = score[:n] - score[n:]
    loss = np.logaddexp(0, -diff).mean() + .5*l2*sum((w*w).sum() for w, _ in params)
    delta = -np.exp(-np.logaddexp(0, diff)) / n
    delta = np.concatenate((delta, -delta))[:, None]
    grads = []
    for i in reversed(range(len(params))):
        w, _ = params[i]
        grads.append((layers[i].T @ delta + l2*w, delta.sum(axis=0)))
        if i:
            delta = (delta @ w.T) * (layers[i] > 0)
    return float(loss), list(reversed(grads))


def matrix(slates, kind):
    pairs = [(slate["candidates"][i]["x"], slate["candidates"][j]["x"])
             for slate in slates for i, j in comparisons(slate["grades"])]
    if not pairs:
        raise ValueError("No explicit directional comparisons")
    return tuple(transform(col, kind) for col in zip(*pairs))


def fit(kind, seed, train, validation, config):
    x, y = matrix(train, kind)
    val = matrix(validation, kind)
    params = initialize(kind, seed)
    rng = np.random.default_rng(seed)
    best, checkpoint, trace = math.inf, None, []
    best_epoch = 0
    for epoch in range(1, config["epochs"]+1):
        indices = rng.permutation(len(x))
        for start in range(0, len(x), config["batch"]):
            idx = indices[start:start+config["batch"]]
            cost, grads = objective(params, x[idx], y[idx], config["l2"])
            norm = math.sqrt(sum((g*g).sum() for layer in grads for g in layer))
            if not math.isfinite(cost) or not math.isfinite(norm):
                raise ArithmeticError("Nonfinite optimization step")
            step = config["learning_rate"] / max(1, norm/5)
            for layer, grad in zip(params, grads):
                for parameter, gradient in zip(layer, grad):
                    parameter -= step * gradient
        training = objective(params, x, y, config["l2"])[0]
        validation_loss = objective(params, *val, 0)[0]
        trace.append([training, validation_loss])
        if validation_loss < best - 1e-6:
            best, best_epoch, checkpoint = validation_loss, epoch, deepcopy(params)
        elif epoch-best_epoch >= config["patience"]:
            break
    return checkpoint, best_epoch, trace


def artifact(kind, params, manifest, config, seed, trace, epoch):
    return dict(version="0.2-experiment.1", kind=kind, feature=FEATURE, provenance="SYNTHETIC_ONLY",
                dimensions=list(SHAPES[kind]), activations=["relu"]*(len(params)-1)+["identity"],
                preprocessing="bounded-fixed-v1", datasetManifestSha256=manifest, seed=seed,
                training=config, validation=dict(epoch=epoch, loss=trace[epoch-1][1]),
                layers=[dict(w=w.tolist(), b=b.tolist()) for w,b in params])


def load_model(raw, expected):
    import json
    import re
    if len(raw)>65536 or digest(raw)!=expected:
        raise ValueError("Artifact integrity")
    a=json.loads(raw)
    keys = {"kind", "feature", "version", "provenance", "preprocessing", "datasetManifestSha256",
            "dimensions", "activations", "seed", "training", "validation", "layers"}
    if not isinstance(a, dict) or set(a) != keys or canonical(a)!=raw:
        raise ValueError("Noncanonical artifact")
    kind=a["kind"]
    if not isinstance(kind, str) or kind not in SHAPES:
        raise ValueError("Unsupported architecture")
    config = a["training"]
    val = a["validation"]
    integers = ("participants", "days", "epochs", "batch", "patience")
    if (not isinstance(config, dict) or set(config) != {*integers, "seeds", "learning_rate", "l2", "promotion_margin"}
        or any(type(config[k]) is not int or config[k] < 1 for k in integers)
        or type(config["seeds"]) is not list or any(type(s) is not int for s in config["seeds"])
        or type(a["seed"]) is not int or any(type(config[k]) not in (int,float) or config[k]<0 for k in ("learning_rate","l2","promotion_margin"))
        or config["learning_rate"] == 0 or not isinstance(val,dict) or set(val) != {"epoch","loss"}
        or type(val["epoch"]) is not int or val["epoch"]<1 or type(val["loss"]) not in (int,float) or val["loss"]<0):
        raise ValueError("Invalid training metadata")
    dims=SHAPES[kind]
    if (a["version"]!="0.2-experiment.1" or a["feature"]!=FEATURE or a["provenance"]!="SYNTHETIC_ONLY"
        or a["preprocessing"]!="bounded-fixed-v1" or a["dimensions"]!=list(dims)
        or not re.fullmatch("[0-9a-f]{64}",a["datasetManifestSha256"])
        or a["activations"]!=["relu"]*(len(dims)-2)+["identity"] or len(a["layers"])!=len(dims)-1):
        raise ValueError("Unsupported model")
    params=[]
    for layer,n,m in zip(a["layers"],dims,dims[1:]):
        if not isinstance(layer,dict) or set(layer) != {"b","w"}:
            raise ValueError("Invalid layer")
        w,b=np.asarray(layer["w"]),np.asarray(layer["b"])
        if any(v.dtype.kind not in 'if' or not np.isfinite(v).all() or (abs(v)>100).any() for v in (w,b)) or w.shape!=(n,m) or b.shape!=(m,):
            raise ValueError("Invalid parameters")
        params.append((w,b))
    return kind,params


def optional_model(raw, expected):
    if raw is None:
        return None
    try:
        return load_model(raw, expected)
    except (ValueError, TypeError, KeyError, OverflowError, RecursionError):
        return None


def rank(candidates, consent, model):
    eligible=[c for c in candidates if c["available"] is True and c["published"] is True]
    order=[c["id"] for c in eligible]
    def fallback(reason):
        return dict(order=order,reason=reason,scores=[])
    if len(set(order))!=len(order): return fallback("INCONSISTENT")
    if len(order)<2: return fallback("INSUFFICIENT_CANDIDATES")
    if consent is not True: return fallback("NO_CONSENT")
    if model is None: return fallback("NO_MODEL")
    if any(not c["known"] for c in eligible): return fallback("UNKNOWN_FOOD")
    for c in eligible:
        x=c.get("x")
        if (not isinstance(x,list) or len(x)!=9 or any(type(v) not in (int,float) or not math.isfinite(v) for v in x)
            or any(v not in (0,1) for v in x[:4]) or sum(x[:4])!=1 or x[4] not in (-1,0,1)
            or x[5] not in (0,1) or not 0<=x[6]<=1 or not 0<=x[7]<=1 or not -1<=x[8]<=1):
            return fallback("INVALID_FEATURES")
    if any(c["x"][5] for c in eligible): return fallback("MISSING_HISTORY")
    kind,params=model
    scores=forward(params,transform([c["x"] for c in eligible],kind))[0].tolist()
    if max(scores)-min(scores)<=1e-12: return fallback("TIED")
    indices=sorted(range(len(order)),key=lambda i:-scores[i])
    return dict(order=[order[i] for i in indices],reason=None,scores=scores)
