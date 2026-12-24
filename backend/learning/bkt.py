import os
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy.orm import Session

from models.models import (
    LearnerSkillMastery,
    MasteryUpdate,
    QuestionSkillMapping,
)


MODEL_VERSION = "bkt-v1"


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, str(default)))
    except ValueError:
        return default


@dataclass(frozen=True)
class BKTParameters:
    p_init: float
    p_learn: float
    p_guess: float
    p_slip: float


def default_parameters() -> BKTParameters:
    # Standard documented starting values; override via environment for calibration.
    return BKTParameters(
        p_init=min(0.99, max(0.01, _env_float("BKT_P_INIT", 0.20))),
        p_learn=min(0.99, max(0.01, _env_float("BKT_P_LEARN", 0.10))),
        p_guess=min(0.99, max(0.01, _env_float("BKT_P_GUESS", 0.20))),
        p_slip=min(0.99, max(0.01, _env_float("BKT_P_SLIP", 0.10))),
    )


def update_probability(prior: float, correct: bool, params: BKTParameters) -> float:
    """Standard BKT evidence update followed by transition learning."""
    prior = min(0.999, max(0.001, prior))
    if correct:
        evidence_known = 1.0 - params.p_slip
        evidence_unknown = params.p_guess
    else:
        evidence_known = params.p_slip
        evidence_unknown = 1.0 - params.p_guess
    denominator = prior * evidence_known + (1.0 - prior) * evidence_unknown
    if denominator <= 0:
        posterior = prior
    else:
        posterior = (prior * evidence_known) / denominator
    posterior = posterior + (1.0 - posterior) * params.p_learn
    return min(0.999, max(0.001, posterior))


def get_or_create_mastery(db: Session, user_id: int, skill_id: int) -> LearnerSkillMastery:
    row = (
        db.query(LearnerSkillMastery)
        .filter(LearnerSkillMastery.user_id == user_id, LearnerSkillMastery.skill_id == skill_id)
        .first()
    )
    if row:
        return row
    params = default_parameters()
    row = LearnerSkillMastery(
        user_id=user_id,
        skill_id=skill_id,
        mastery_probability=params.p_init,
        p_init=params.p_init,
        p_learn=params.p_learn,
        p_guess=params.p_guess,
        p_slip=params.p_slip,
        attempts=0,
        model_version=MODEL_VERSION,
    )
    db.add(row)
    db.flush()
    return row


def apply_attempt(db: Session, user_id: int, attempt_id: int, correct: bool) -> list[dict]:
    from models.models import QuizAttempt

    attempt = db.query(QuizAttempt).filter(QuizAttempt.id == attempt_id, QuizAttempt.user_id == user_id).first()
    if not attempt:
        return []
    mappings = (
        db.query(QuestionSkillMapping)
        .filter(
            QuestionSkillMapping.question_id == attempt.question_id,
            QuestionSkillMapping.mapping_status == "validated",
        )
        .all()
    )
    results = []
    for mapping in mappings:
        existing = (
            db.query(MasteryUpdate)
            .filter(MasteryUpdate.attempt_id == attempt_id, MasteryUpdate.skill_id == mapping.skill_id)
            .first()
        )
        if existing:
            continue
        mastery = get_or_create_mastery(db, user_id, mapping.skill_id)
        params = BKTParameters(
            p_init=mastery.p_init,
            p_learn=mastery.p_learn,
            p_guess=mastery.p_guess,
            p_slip=mastery.p_slip,
        )
        prior = mastery.mastery_probability
        posterior = update_probability(prior, correct, params)
        mastery.mastery_probability = posterior
        mastery.attempts += 1
        mastery.last_update = datetime.utcnow()
        db.add(MasteryUpdate(
            user_id=user_id,
            skill_id=mapping.skill_id,
            attempt_id=attempt_id,
            observed_correct=correct,
            prior_probability=prior,
            posterior_probability=posterior,
            model_version=mastery.model_version,
        ))
        results.append({"skill_id": mapping.skill_id, "prior": prior, "posterity": posterior})
    db.flush()
    return results
