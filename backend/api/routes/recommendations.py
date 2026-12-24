from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database.db import get_db
from models.models import (
    User,
    Skill,
    SkillPrerequisite,
    LearnerSkillMastery,
    MasteryUpdate,
    RecommendationHistory,
)
from utils.auth_utils import get_current_user
from learning.recommendations import RankCandidate, rank_candidates


router = APIRouter()


class RecommendationAction(BaseModel):
    status: str
    subsequent_activity: dict = {}


def _prerequisite_readiness(db: Session, skill_id: int, user_id: int) -> float:
    prerequisite_ids = [
        row.prerequisite_skill_id
        for row in db.query(SkillPrerequisite).filter(SkillPrerequisite.skill_id == skill_id).all()
    ]
    if not prerequisite_ids:
        return 1.0
    probabilities = []
    for prerequisite_id in prerequisite_ids:
        row = (
            db.query(LearnerSkillMastery)
            .filter(
                LearnerSkillMastery.user_id == user_id,
                LearnerSkillMastery.skill_id == prerequisite_id,
            )
            .first()
        )
        probabilities.append(row.mastery_probability if row else 0.0)
    return sum(probabilities) / len(probabilities)


@router.get("/")
def get_recommendations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    skills = db.query(Skill).filter(Skill.is_active == True).all()
    candidates = []
    goals = " ".join(current_user.learning_goal or "").lower()
    now = datetime.utcnow()
    for skill in skills:
        mastery = (
            db.query(LearnerSkillMastery)
            .filter(
                LearnerSkillMastery.user_id == current_user.id,
                LearnerSkillMastery.skill_id == skill.id,
            )
            .first()
        )
        attempts = mastery.attempts if mastery else 0
        probability = mastery.mastery_probability if mastery else None
        readiness = _prerequisite_readiness(db, skill.id, current_user.id)
        updates = (
            db.query(MasteryUpdate)
            .filter(MasteryUpdate.user_id == current_user.id, MasteryUpdate.skill_id == skill.id)
            .order_by(MasteryUpdate.created_at.desc())
            .limit(1)
            .all()
        )
        revision = 0.0
        if updates:
            age_days = max(0.0, (now - updates[0].created_at).total_seconds() / 86400)
            revision = min(1.0, age_days / 7.0)
        goal_relevance = 1.0 if goals and (skill.name.lower() in goals or skill.subject.lower() in goals) else 0.25
        repetition = min(1.0, attempts / 10.0)
        candidates.append(RankCandidate(
            skill_id=skill.id,
            topic=skill.name,
            mastery_probability=probability,
            attempts=attempts,
            prerequisite_readiness=readiness,
            difficulty_suitability=0.5,
            revision_urgency=revision,
            goal_relevance=goal_relevance,
            repetition=repetition,
            action_url=f"/quiz",
        ))
    ranked = rank_candidates(candidates)
    for item in ranked:
        row = RecommendationHistory(
            user_id=current_user.id,
            skill_id=item["skill_id"],
            recommendation_type=item["type"],
            topic=item["topic"],
            reason=item["reason"],
            score=item["score"],
            action_url=item["action_url"],
        )
        db.add(row)
        db.flush()
        item["id"] = row.id
    db.commit()
    return ranked


@router.post("/{recommendation_id}/action")
def act_on_recommendation(
    recommendation_id: int,
    payload: RecommendationAction,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.status not in ("accepted", "dismissed"):
        raise HTTPException(422, "Status must be accepted or dismissed")
    row = (
        db.query(RecommendationHistory)
        .filter(
            RecommendationHistory.id == recommendation_id,
            RecommendationHistory.user_id == current_user.id,
        )
        .first()
    )
    if not row:
        raise HTTPException(404, "Recommendation not found")
    row.status = payload.status
    row.acted_at = datetime.utcnow()
    row.subsequent_activity = payload.subsequent_activity
    db.commit()
    return {"id": row.id, "status": row.status}
