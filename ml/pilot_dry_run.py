"""Fixed fictional rehearsal. The only training entry point accepts no dataset or options."""
import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
from statistics import mean

os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"
ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "src"))
import numpy as np
from hostelfit_ml.artifact import canonical, digest
from hostelfit_ml.experimental_data import features
from hostelfit_ml.experimental_metrics import method_order, popularity
from hostelfit_ml.experimental_model import fit, MODELS

EXPECTED = "186f4f2aaaf70ca633c3085a981b3c80efe417a61f83d0192ebecf3e636cf7bc"
SEED = 41
CONFIG = dict(epochs=12, batch=32, learning_rate=.04, l2=.005, patience=3)
METHODS = ("published", "random", "history", "popularity", *MODELS)
SLICES = ("sparse", "unseen", "BREAKFAST", "LUNCH", "DINNER", "SNACK")
LOCAL = timezone(timedelta(hours=5, minutes=30))  # contract v1 fixes the fixture site
CUTOFF = date(2032, 1, 13)


def verified_fixture(raw):
    if len(raw) > 1024 * 1024:
        raise ValueError("Unexpected fixture size")
    if digest(raw) != EXPECTED:
        raise ValueError("Only the pinned generated fictional fixture is authorized")
    data = json.loads(raw)
    if data["schema"] != "pilot-pair-v1" or data["source"] != "SYNTHETIC_TEST":
        raise ValueError("Invalid fixture contract")
    return data


def generate():
    raw = subprocess.check_output(
        ["node", "--import", "tsx", "apps/api/scripts/pilot-training-fixture.ts"], cwd=ROOT.parent
    )
    return verified_fixture(raw)


def split(owner_group, day):
    if owner_group == "development":
        return "train" if day < CUTOFF else "returning"
    return "prefix" if day < CUTOFF else owner_group


def prepare(data):
    cohorts = data["cohorts"]
    dates = {p["id"]: date.fromisoformat(p["date"]) for p in data["rows"]}
    assignments = {p["id"]: split(cohorts[p["owner"]], dates[p["id"]]) for p in data["rows"]}
    vocab = {food for p in data["rows"] if assignments[p["id"]] == "train" for food in p["pair"]}
    history = defaultdict(list)
    pop_rows = []
    cutoff = datetime.combine(CUTOFF, time.min, LOCAL)
    if datetime.fromisoformat(data["cutoff"]) != cutoff:
        raise ValueError("Fixture cutoff differs from frozen protocol")
    for g in data["grades"]:
        group = assignments[g["receipt"]]
        recorded = datetime.fromisoformat(g["recorded"])
        if group not in ("train", "prefix") or recorded >= cutoff:
            continue
        history[g["owner"], g["food"]].append((dates[g["receipt"]], recorded, g["value"]))
        if group == "train":
            pop_rows.append({"candidates": [{"id": g["food"]}],
                             "grades": [["DISLIKE", "NEUTRAL", "LIKE"].index(g["value"])]})
    parts = defaultdict(list)
    for p in data["rows"]:
        group = assignments[p["id"]]
        if group == "prefix":
            continue
        day = dates[p["id"]]
        limit = min(cutoff, datetime.combine(day, time.min, LOCAL), datetime.fromisoformat(p["shown"]))
        items = []
        sparse = False
        for food in p["publication"]:
            past = sorted((d.toordinal(), value) for d, ts, value in history[p["owner"], food]
                          if ts < limit and d < day)
            sparse |= len(past) < 2
            items.append(dict(id=food, x=features(p["period"], past, day.toordinal()),
                              published=True, available=True, known=food in vocab))
        winner = None
        available_label = group != "train" or (
            p["answered"] is not None and datetime.fromisoformat(p["answered"]) < cutoff
        )
        if available_label and p["choice"] in ("A", "B"):
            winner = p["pair"][0 if p["choice"] == "A" else 1]
        # These are within-prompt order codes solely for the existing pairwise matrix builder.
        # They never feed unary grade history, popularity or graded relevance metrics.
        parts[group].append(dict(menuDayId=p["id"], owner=p["owner"], candidates=items, winner=winner,
                                 grades=[int(i["id"] == winner) if winner else None for i in items],
                                 sparse=sparse, unseen=any(not i["known"] for i in items), period=p["period"]))
    return parts, popularity(pop_rows), assignments, cohorts


def evaluate(rows, models, pop):
    def summarize(samples):
        hits = defaultdict(list)
        for owner, correct, _ in samples:
            if correct is not None:
                hits[owner].append(correct)
        by_owner = {k: mean(v) for k, v in hits.items()}
        total = len(samples)
        supported = sum(reason is None for _, _, reason in samples)
        return dict(prompts=total, owners=len({r[0] for r in samples}), judgedOwners=len(hits),
                    pairs=sum(map(len, hits.values())), correct=sum(map(sum, hits.values())),
                    macro=mean(by_owner.values()) if hits else None,
                    coverage=supported/total if total else None,
                    fallback=(total-supported)/total if total else None), by_owner

    report, participant = {}, {}
    for name in METHODS:
        samples = []
        for s in rows:
            order, reason = method_order(name, s, models.get(name), pop, SEED)
            first = s["candidates"][order[0]]["id"]
            correct = int(first == s["winner"]) if s["winner"] is not None else None
            samples.append((s["owner"], correct, reason))
        overall, participant[name] = summarize(samples)
        overall["slices"] = {}
        for tag in SLICES:
            subset = [r for r, s in zip(samples, rows)
                      if (s[tag] if tag in ("sparse", "unseen") else s["period"] == tag)]
            overall["slices"][tag] = summarize(subset)[0]
        report[name] = overall
    for name, r in report.items():
        diffs = [v - participant["history"][owner] for owner, v in sorted(participant[name].items())]
        r["gainOverHistory"] = mean(diffs) if diffs else None
        # Resample paired whole-participant differences; prompts are correlated.
        r["paired95"] = None
        if len(diffs) >= 2:
            rng = np.random.default_rng(SEED)
            bootstrap = rng.choice(diffs, size=(2000, len(diffs))).mean(axis=1)
            r["paired95"] = np.quantile(bootstrap, [.025,.975]).tolist()
    return report


def choose(validation):
    incumbent = "history"
    for name in MODELS:
        a, b = validation[name], validation[incumbent]
        if a["macro"] is None or b["macro"] is None:
            raise ValueError("Insufficient validation outcomes")
        supported = [tag for tag in SLICES if a["slices"][tag]["judgedOwners"] >= 5]
        if (a["macro"] >= b["macro"]+.02 and a["coverage"] >= b["coverage"] and supported
                and all(a["slices"][tag]["macro"] >= b["slices"][tag]["macro"]-.05 for tag in supported)):
            incumbent = name
    return incumbent


def run():
    data = generate()
    parts, pop, assignments, cohorts = prepare(data)
    frozen = digest(canonical([cohorts, assignments]))
    models, traces = {}, {}
    for kind in MODELS:
        params, epoch, trace = fit(kind, SEED, parts["train"], parts["validation"], CONFIG)
        models[kind] = (kind, params)
        traces[kind] = dict(epoch=epoch, loss=trace, parameterSha256=digest(canonical(
            [[w.tolist(), b.tolist()] for w,b in params])))
    validation = evaluate(parts["validation"], models, pop)
    selected = choose(validation)
    held_out = {k:evaluate(parts[k], models, pop) for k in ("returning","independent")}
    return dict(source=data["source"], contract=data["schema"], rawSha256=data["rawSha256"],
                preparedSha256=EXPECTED, partitionSha256=frozen, seed=SEED, config=CONFIG,
                selection=selected, counts=data["counts"], choices=dict(Counter(
                    p["choice"] or "UNANSWERED" for p in data["rows"])),
                partitionCounts=dict(Counter(assignments.values())),
                trainJudged=sum(s["winner"] is not None for s in parts["train"]),
                traces=traces, validation=validation, evaluation=held_out,
                participantTraining="BLOCKED", deployment="NONE")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--verify", action="store_true",
                        help="Repeat training and compare with the reviewed aggregate report")
    args = parser.parse_args()
    result = run()
    if args.verify:
        reference = ROOT / "reference/pilot-prep/report.json"
        if canonical(result) != reference.read_bytes():
            raise SystemExit("Reproduction mismatch")
        print("Verified fictional dataset, partitions, all three fits, selection and evaluation.")
    else:
        print(json.dumps(result, indent=2, sort_keys=True, allow_nan=False))
