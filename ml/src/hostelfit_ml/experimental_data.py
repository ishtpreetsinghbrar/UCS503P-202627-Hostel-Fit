"""Synthetic comparative prompts; no participant import or external data source."""
from collections import defaultdict
from datetime import date, timedelta
from itertools import combinations
from random import Random
from uuid import NAMESPACE_URL, uuid5
from hashlib import sha256

from .preference_features import encode

PERIODS = ("BREAKFAST", "LUNCH", "DINNER", "SNACK")
MECHANISMS = ("stable", "context", "interaction", "drift", "noise")
DEFINITIONS = {
    "stable": "One fixed ordinal taste per fictional participant and food.",
    "context": "Meal period shifts which taste in the fictional catalogue applies.",
    "interaction": "Food and period parity interact with participant cohort to reverse taste.",
    "drift": "Individual food taste reverses halfway through the simulated calendar.",
    "noise": "Every explicit rating is drawn independently of history.",
}
RATINGS = ("DISLIKE", "NEUTRAL", "LIKE")
FEATURE = "preference-experimental-v2"


def identity(seed, *parts):
    return str(uuid5(NAMESPACE_URL, "/".join(map(str, ("hostelfit-synthetic-v2", seed, *parts)))))


def features(period, history, day):
    last = history[-1][1] if history else None
    base = encode(period, last)
    count = len(history)
    freshness = 1 / (1 + day - history[-1][0]) if count else 0
    mean = sum(RATINGS.index(value) - 1 for _, value in history) / count if count else 0
    return base + [min(count, 10) / 10, freshness, mean]


def comparisons(grades):
    return [(i, j) if a > b else (j, i)
            for (i, a), (j, b) in combinations(enumerate(grades), 2)
            if a is not None and b is not None and a != b]


def simulate(seed, participants, days):
    if not 12 <= participants <= 200 or not 15 <= days <= 180:
        raise ValueError("Unsupported simulation size")
    rng = Random(seed)
    tastes = [[rng.choice((-1, 0, 1)) for _ in range(12)] for _ in range(participants)]
    history = defaultdict(list)
    slates, observations = [], []
    train_end, validation_end = days * 3 // 5, days * 4 // 5
    for day in range(days):
        split = "train" if day < train_end else "validation" if day < validation_end else "test"
        calendar = (date(2030, 1, 1) + timedelta(days=day)).isoformat()
        for u in range(participants):
            cohort = u % 8
            if (cohort == 6 and split != "validation") or (cohort == 7 and split != "test"):
                continue
            mechanism = MECHANISMS[u % len(MECHANISMS)]
            period_index = rng.randrange(4)
            period = PERIODS[period_index]
            menu = rng.sample(range(10), 4)
            novel = split != "train" and rng.random() < .2
            if novel:
                menu[-1] = 10 if split == "validation" else 11
            rng.shuffle(menu)
            owner = sha256(f"synthetic:{seed}:{u}".encode()).hexdigest()
            # One fictional menu per prompt; pairing never crosses participants, days or periods.
            menu_day = identity(seed, "menu", u, day)
            slate = dict(participant=owner, menuDayId=menu_day, date=calendar, period=period,
                         split=split, mechanism=mechanism, cold=cohort >= 6, novel=novel,
                         sparse=u % 7 == 0, candidates=[], grades=[])
            for position, food in enumerate(menu):
                pref = tastes[u][food]
                if mechanism == "context":
                    pref = tastes[u][(food + 3 * period_index) % 12]
                elif mechanism == "interaction":
                    if (food % 2 == period_index % 2) != (u % 3 == 0):
                        pref = -pref
                elif mechanism == "drift" and day >= days // 2:
                    pref = -pref
                if mechanism == "noise" or rng.random() < .12:
                    pref = rng.choice((-1, 0, 1))
                label = None if rng.random() < (.75 if slate["sparse"] else .16) else pref + 1
                food_id = identity(seed, "food", food)
                row = dict(id=food_id, available=True, published=True, known=food < 10,
                           x=features(period, history[u, food], day))
                slate["candidates"].append(row)
                slate["grades"].append(label)
                if label is not None:
                    observations.append(dict(participant=owner, menuDayId=menu_day, foodId=food_id,
                        menuItemId=identity(seed,"item",u,day,food), revisionId=identity(seed,"revision",food),
                        date=calendar, timezone="Asia/Kolkata", period=period, position=position,
                        rating=RATINGS[label], recordedAt=calendar+"T16:00:00.000Z", nutritionMissing=food%4==0))
                    if split == "train":
                        history[u, food].append((day, RATINGS[label]))
            slates.append(slate)
    return slates, observations
