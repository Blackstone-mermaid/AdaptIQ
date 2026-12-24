from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from datetime import datetime

from database.db import get_db
from models.models import User, TopicMastery
from schemas.schemas import TopicMasteryOut
from utils.auth_utils import get_current_user
from utils.cache import cache_get, cache_set
from pydantic import BaseModel, Field

router = APIRouter()


class SkillIn(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    description: str | None = None
    subject: str = Field(min_length=1, max_length=150)
    parent_skill_id: int | None = None
    canonical_topic_id: int | None = None
    difficulty_level: str | None = None
    level_metadata: dict = Field(default_factory=dict)


class MappingIn(BaseModel):
    skill_id: int
    role: str = "primary"
    mapping_status: str = "validated"
    confidence: float | None = Field(default=None, ge=0, le=1)
    cognitive_level: str | None = None


@router.post("/skills")
def create_skill(
    payload: SkillIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from models.models import Skill
    skill = Skill(**payload.model_dump(), is_active=True)
    db.add(skill)
    db.commit()
    db.refresh(skill)
    return {"id": skill.id, "name": skill.name, "subject": skill.subject}


@router.get("/taxonomy")
def taxonomy(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    from models.models import Skill
    skills = db.query(Skill).filter(Skill.is_active == True).order_by(Skill.subject, Skill.name).all()
    return [
        {
            "id": skill.id,
            "name": skill.name,
            "description": skill.description,
            "subject": skill.subject,
            "parent_skill_id": skill.parent_skill_id,
            "canonical_topic_id": skill.canonical_topic_id,
            "difficulty_level": skill.difficulty_level,
        }
        for skill in skills
    ]


@router.get("/calibration")
def calibration(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from models.models import MasteryUpdate
    from learning.calibration import log_loss, brier_score, calibration_error

    updates = db.query(MasteryUpdate).filter(MasteryUpdate.user_id == current_user.id).all()
    predictions = [(row.prior_probability, bool(row.observed_correct)) for row in updates]
    baseline = [(0.5, outcome) for _, outcome in predictions]
    return {
        "observations": len(predictions),
        "bkt": {
            "next_question_log_loss": log_loss(predictions),
            "brier_score": brier_score(predictions),
            "calibration_error": calibration_error(predictions),
        },
        "constant_0_5_baseline": {
            "log_loss": log_loss(baseline),
            "brier_score": brier_score(baseline),
        },
        "limitations": "Small interaction counts are not evidence of calibrated or learned parameters.",
    }


@router.post("/questions/{question_id}/skills")
def map_question(
    question_id: int,
    payload: MappingIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from models.models import Question, Skill, QuestionSkillMapping
    if not db.query(Question).filter(Question.id == question_id).first():
        raise HTTPException(404, "Question not found")
    if not db.query(Skill).filter(Skill.id == payload.skill_id).first():
        raise HTTPException(404, "Skill not found")
    if payload.mapping_status not in ("validated", "pending_review"):
        raise HTTPException(422, "Invalid mapping status")
    mapping = QuestionSkillMapping(question_id=question_id, **payload.model_dump())
    db.add(mapping)
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(409, "Question skill mapping already exists")
    db.refresh(mapping)
    return {"id": mapping.id, "mapping_status": mapping.mapping_status}


@router.get("/skills")
def get_skill_mastery(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from models.models import LearnerSkillMastery, Skill

    rows = (
        db.query(LearnerSkillMastery, Skill)
        .join(Skill, Skill.id == LearnerSkillMastery.skill_id)
        .filter(LearnerSkillMastery.user_id == current_user.id)
        .all()
    )
    result = []
    for mastery, skill in rows:
        from models.models import MasteryUpdate
        updates = (
            db.query(MasteryUpdate)
            .filter(MasteryUpdate.user_id == current_user.id, MasteryUpdate.skill_id == skill.id)
            .order_by(MasteryUpdate.created_at.desc())
            .limit(10)
            .all()
        )
        trend = (
            "up" if len(updates) >= 2 and updates[0].posterior_probability > updates[-1].posterior_probability
            else "down" if len(updates) >= 2 and updates[0].posterior_probability < updates[-1].posterior_probability
            else "stable"
        )
        result.append({
            "skill_id": skill.id,
            "skill": skill.name,
            "subject": skill.subject,
            "mastery_probability": round(mastery.mastery_probability, 4),
            "attempts": mastery.attempts,
            "model_version": mastery.model_version,
            "last_update": mastery.last_update,
            "uncertain": mastery.attempts < 5,
            "data_sufficiency": "limited" if mastery.attempts < 5 else "more_data",
            "trend": trend,
        })
    return result


@router.get("/", response_model=list[TopicMasteryOut])
def get_mastery(
    cursor: int = Query(0, ge=0, description="Keyset cursor: last seen row id"),
    limit: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Return mastery records for all subjects,
    ordered by most practiced topics first.

    Cursor pagination: pass `cursor` = last row's id and `limit` to page
    through large mastery tables (id > cursor, stable ordering by attempts).
    """
    cache_key = f"u{current_user.id}:mastery:{cursor}:{limit}"
    cached = cache_get(cache_key, ttl=60)
    if cached is not None:
        return cached

    rows = (
        db.query(TopicMastery)
        .filter(
            TopicMastery.user_id == current_user.id,
            TopicMastery.id > cursor,
        )
        .order_by(
            TopicMastery.attempts.desc(),
            TopicMastery.id.asc(),
        )
        .limit(limit)
        .all()
    )

    # serialize while the session is open so cached dicts stay valid
    result = [
        TopicMasteryOut.model_validate(row).model_dump(mode="json")
        for row in rows
    ]

    cache_set(cache_key, result, ttl=60)
    return result


@router.get("/reviews/upcoming")
def get_upcoming_reviews(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Return topics that are due for review.
    """
    cache_key = f"u{current_user.id}:reviews-upcoming"
    cached = cache_get(cache_key, ttl=60)
    if cached is not None:
        return cached

    now = datetime.utcnow()

    reviews = (
        db.query(TopicMastery)
        .filter(
            TopicMastery.user_id == current_user.id,
            TopicMastery.next_review <= now,
            TopicMastery.attempts > 0,
        )
        .order_by(TopicMastery.next_review.asc())
        .all()
    )

    result = [
        {
            "topic": review.topic,
            "mastery_score": review.mastery_score,
            "retention_score": review.retention_score,
            "next_review": review.next_review,
        }
        for review in reviews
    ]

    cache_set(cache_key, result, ttl=60)
    return result


@router.get("/weak-topics/list")
def get_weak_topics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Return topics that need attention.
    """
    cache_key = f"u{current_user.id}:weak-topics"
    cached = cache_get(cache_key, ttl=60)
    if cached is not None:
        return cached

    weak_topics = (
        db.query(TopicMastery)
        .filter(
            TopicMastery.user_id == current_user.id,
            TopicMastery.mastery_score < 50,
            TopicMastery.attempts > 0,
        )
        .order_by(
            TopicMastery.mastery_score.asc(),
            TopicMastery.retention_score.asc(),
        )
        .all()
    )

    result = [
        {
            "topic": topic.topic,
            "mastery_score": topic.mastery_score,
            "accuracy": topic.accuracy,
            "retention_score": topic.retention_score,
            "attempts": topic.attempts,
        }
        for topic in weak_topics
    ]

    cache_set(cache_key, result, ttl=60)
    return result


@router.get("/{topic}", response_model=TopicMasteryOut)
def get_topic_mastery(
    topic: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Return mastery details for a specific topic.
    """
    mastery = (
        db.query(TopicMastery)
        .filter(
            TopicMastery.user_id == current_user.id,
            TopicMastery.topic == topic,
        )
        .first()
    )

    if mastery is None:
        raise HTTPException(
            status_code=404,
            detail="Topic mastery record not found",
        )

    return mastery
