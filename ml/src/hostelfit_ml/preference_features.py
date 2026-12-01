"""Six deterministic inputs for proposed preference experiments; no learned weights."""
def encode(period, previous):
    periods = ("BREAKFAST", "LUNCH", "DINNER", "SNACK")
    ratings = {None: 0, "NEUTRAL": 0, "LIKE": 1, "DISLIKE": -1}
    if period not in periods:
        raise ValueError("Unsupported meal period")
    return [int(p == period) for p in periods] + [ratings[previous], int(previous is None)]

