from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from datetime import datetime

from database.db import get_db
from models.models import User, TopicMastery
from schemas.schemas import TopicMasteryOut
from utils.auth_utils import get_current_user
from utils.cache import cache_get, cache_set

router = APIRouter()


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
