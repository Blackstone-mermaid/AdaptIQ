import os
from dataclasses import dataclass
from typing import Iterable


def _weight(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, str(default)))
    except ValueError:
        return default


WEIGHTS = {
    "mastery_gap": "REC_WEIGHT_MASTERY_GAP",
    "prerequisite_readiness": "REC_WEIGHT_PREREQUISITE",
    "difficulty_suitability": "REC_WEIGHT_DIFFICULTY",
    "revision_urgency": "REC_WEIGHT_REVISION",
    "goal_relevance": "REC_WEIGHT_GOAL",
    "repetition": "REC_WEIGHT_REPETITION",
}


@dataclass
class RankCandidate:
    skill_id: int
    topic: str
    mastery_probability: float | None
    attempts: int
    prerequisite_readiness: float
    difficulty_suitability: float
    revision_urgency: float
    goal_relevance: float
    repetition: float
    action_url: str | None = None
    resource_title: str | None = None


def normalized_weights() -> dict[str, float]:
    defaults = {
        "mastery_gap": 0.30,
        "prerequisite_readiness": 0.20,
        "difficulty_suitability": 0.15,
        "revision_urgency": 0.15,
        "goal_relevance": 0.10,
        "repetition": 0.10,
    }
    raw = {key: max(0.0, _weight(env, default)) for key, (env, default) in [
        (key, (env, defaults[key])) for key, env in WEIGHTS.items()
    ]}
    total = sum(raw.values())
    if total <= 0:
        return defaults
    return {key: value / total for key, value in raw.items()}


def clamp(value: float) -> float:
    return max(0.0, min(1.0, value))


def rank_candidates(candidates: Iterable[RankCandidate]) -> list[dict]:
    weights = normalized_weights()
    ranked = []
    insufficient = lambda c: c.attempts < 5 or c.mastery_probability is None
    for candidate in candidates:
        p = candidate.mastery_probability
        mastery_gap = 1.0 - p if p is not None else 0.50
        prerequisite_ready = candidate.prerequisite_readiness
        if prerequisite_ready < 0.5:
            # Prerequisite gate: do not rank advanced/target practice above readiness.
            continue
        score = (
            weights["mastery_gap"] * clamp(mastery_gap)
            + weights["prerequisite_readiness"] * clamp(prerequisite_ready)
            + weights["difficulty_suitability"] * clamp(candidate.difficulty_suitability)
            + weights["revision_urgency"] * clamp(candidate.revision_urgency)
            + weights["goal_relevance"] * clamp(candidate.goal_relevance)
            + weights["repetition"] * clamp(candidate.repetition)
        )
        if insufficient(candidate):
            reason = f"Insufficient data ({candidate.attempts} attempts); start with foundational practice."
            recommendation_type = "practice"
        elif candidate.revision_urgency >= 0.7:
            reason = "Recommended because this concept is due for revision."
            recommendation_type = "review"
        elif p is not None and p < 0.5:
            reason = f"Recent evidence indicates {candidate.topic} needs more practice."
            recommendation_type = "practice"
        elif p is not None and p >= 0.75:
            reason = f"Evidence indicates {candidate.topic} is established; a more challenging activity may be suitable."
            recommendation_type = "challenge"
        else:
            reason = f"{candidate.topic} has moderate mastery evidence and may benefit from focused practice."
            recommendation_type = "practice"
        ranked.append({
            "skill_id": candidate.skill_id,
            "topic": candidate.topic,
            "type": recommendation_type,
            "score": round(score, 6),
            "reason": reason,
            "action_url": candidate.action_url,
            "resource_title": candidate.resource_title,
        })
    return sorted(ranked, key=lambda item: (-item["score"], item["topic"], item["skill_id"]))
