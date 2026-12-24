import os
from datetime import datetime, timedelta


def calculate_spaced_repetition_days(
    mastery_score: float,
    retention_score: float,
) -> int:
    combined_score = (
        float(mastery_score or 0.0) * 0.70
        + float(retention_score or 0.0) * 0.30
    )
    if combined_score < 30:
        return 1
    if combined_score < 45:
        return 2
    if combined_score < 60:
        return 4
    if combined_score < 75:
        return 7
    if combined_score < 85:
        return 10
    if combined_score < 95:
        return 14
    return 21


def schedule_revision_days(
    mastery_probability: float,
    attempts: int,
    days_since_practice: int,
    recent_correct: bool | None,
    importance: float = 0.5,
) -> int:
    """Explainable configurable scheduling formula; not a forgetting curve."""
    if attempts <= 0:
        base = int(os.getenv("SR_INITIAL_DAYS", "1"))
    else:
        base = int(os.getenv("SR_BASE_DAYS", "2"))
        p = max(0.0, min(1.0, mastery_probability))
        base = max(1, round(base * (1.0 + 3.0 * p)))
        if recent_correct is False:
            base = max(1, round(base * 0.5))
        elif recent_correct is True and p >= 0.75:
            base = max(1, round(base * 1.25))
    importance = max(0.0, min(1.0, importance))
    if importance >= 0.8:
        base = max(1, base - 1)
    return max(1, min(60, base))


def next_review_date(
    now: datetime,
    mastery_probability: float,
    attempts: int,
    days_since_practice: int,
    recent_correct: bool | None,
    importance: float = 0.5,
) -> datetime:
    interval = schedule_revision_days(
        mastery_probability,
        attempts,
        days_since_practice,
        recent_correct,
        importance,
    )
    if days_since_practice > interval:
        interval = 1
    return now + timedelta(days=interval)
