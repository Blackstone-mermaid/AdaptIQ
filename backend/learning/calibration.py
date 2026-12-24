import math
from typing import Iterable


def log_loss(predictions: Iterable[tuple[float, bool]]) -> float:
    rows = list(predictions)
    if not rows:
        return 0.0
    total = 0.0
    for probability, outcome in rows:
        p = min(0.999, max(0.001, probability))
        total -= math.log(p if outcome else 1.0 - p)
    return total / len(rows)


def brier_score(predictions: Iterable[tuple[float, bool]]) -> float:
    rows = list(predictions)
    if not rows:
        return 0.0
    return sum((probability - (1.0 if outcome else 0.0)) ** 2 for probability, outcome in rows) / len(rows)


def calibration_error(predictions: Iterable[tuple[float, bool]], bins: int = 10) -> float:
    rows = list(predictions)
    if not rows:
        return 0.0
    grouped = [[] for _ in range(bins)]
    for probability, outcome in rows:
        index = min(bins - 1, int(max(0.0, min(1.0, probability)) * bins))
        grouped[index].append((probability, outcome))
    error = 0.0
    for group in grouped:
        if not group:
            continue
        mean_p = sum(p for p, _ in group) / len(group)
        frequency = sum(1.0 if outcome else 0.0 for _, outcome in group) / len(group)
        error += (len(group) / len(rows)) * abs(mean_p - frequency)
    return error
