from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database.db import get_db
from models.models import (
    User,
    Skill,
    LearnerSkillMastery,
    SkillRevision,
)
from utils.auth_utils import get_current_user
from learning.spaced_repetition import next_review_date


router = APIRouter(prefix="/api/revisions", tags=["Revisions"])


class RevisionComplete(BaseModel):
    correct: bool
    attempt_id: int | None = None


def _ensure_schedule(db: Session, user_id: int, skill: Skill) -> SkillRevision:
    mastery = (
        db.query(LearnerSkillMastery)
        .filter(LearnerSkillMastery.user_id == user_id, LearnerSkillMastery.skill_id == skill.id)
        .first()
    )
    probability = mastery.mastery_probability if mastery else 0.2
    attempts = mastery.attempts if mastery else 0
    now = datetime.utcnow()
    event_key = now.strftime("%Y-%m")
    row = (
        db.query(SkillRevision)
        .filter(
            SkillRevision.user_id == user_id,
            SkillRevision.skill_id == skill.id,
            SkillRevision.event_key == event_key,
        )
        .first()
    )
    if row:
        return row
    row = SkillRevision(
        user_id=user_id,
        skill_id=skill.id,
        event_key=event_key,
        next_review=next_review_date(now, probability, attempts, 0, None, 0.5),
    )
    db.add(row)
    db.flush()
    return row


@router.get("/")
def list_revisions(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    skills = db.query(Skill).filter(Skill.is_active == True).all()
    for skill in skills:
        _ensure_schedule(db, user.id, skill)
    db.commit()
    now = datetime.utcnow()
    rows = (
        db.query(SkillRevision, Skill)
        .join(Skill, Skill.id == SkillRevision.skill_id)
        .filter(SkillRevision.user_id == user.id)
        .order_by(SkillRevision.next_review.asc())
        .all()
    )
    output = []
    for row, skill in rows:
        due = row.next_review.replace(tzinfo=None) <= now
        output.append({
            "id": row.id,
            "skill_id": skill.id,
            "skill": skill.name,
            "status": row.status,
            "last_reviewed": row.last_reviewed,
            "next_review": row.next_review,
            "revision_attempts": row.revision_attempts,
            "previous_outcome": row.previous_outcome,
            "due": due,
            "overdue": due and row.status != "completed",
        })
    return output


@router.post("/{revision_id}/complete")
def complete_revision(
    revision_id: int,
    payload: RevisionComplete,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row = (
        db.query(SkillRevision)
        .filter(SkillRevision.id == revision_id, SkillRevision.user_id == user.id)
        .first()
    )
    if not row:
        raise HTTPException(404, "Revision not found")
    now = datetime.utcnow()
    mastery = (
        db.query(LearnerSkillMastery)
        .filter(LearnerSkillMastery.user_id == user.id, LearnerSkillMastery.skill_id == row.skill_id)
        .first()
    )
    probability = mastery.mastery_probability if mastery else 0.2
    attempts = mastery.attempts if mastery else 0
    if payload.attempt_id:
        from learning.bkt import apply_attempt
        apply_attempt(db, user.id, payload.attempt_id, payload.correct)
        mastery = (
            db.query(LearnerSkillMastery)
            .filter(LearnerSkillMastery.user_id == user.id, LearnerSkillMastery.skill_id == row.skill_id)
            .first()
        )
        probability = mastery.mastery_probability if mastery else probability
        attempts = mastery.attempts if mastery else attempts
    row.last_reviewed = now
    row.revision_attempts += 1
    row.previous_outcome = "correct" if payload.correct else "incorrect"
    row.status = "completed"
    row.next_review = next_review_date(now, probability, attempts, 0, payload.correct, 0.5)
    db.commit()
    return {
        "id": row.id,
        "status": row.status,
        "next_review": row.next_review,
    }
