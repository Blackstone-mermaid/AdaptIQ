from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database.db import get_db

from models.models import (
    User,
    TopicMastery,
    RLState,
)

from schemas.schemas import (
    RecommendationOut,
)

from utils.auth_utils import (
    get_current_user,
)

from utils.cache import (
    cache_get,
    cache_set,
)

router = APIRouter()


@router.get(
    "/",
    response_model=list[RecommendationOut],
)
def get_recommendations(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(
        get_db
    ),
):

    cache_key = f"u{current_user.id}:recommendations"
    cached = cache_get(cache_key, ttl=60)
    if cached is not None:
        return cached

    recommendations = []

    seen_topics = set()

    masteries = (
        db.query(TopicMastery)
        .filter(
            TopicMastery.user_id
            == current_user.id
        )
        .order_by(
            TopicMastery.mastery_score.asc()
        )
        .all()
    )

    rl_state = (
        db.query(RLState)
        .filter(
            RLState.user_id
            == current_user.id
        )
        .first()
    )

    now = datetime.utcnow()

    # =========================================================
    # DUE REVIEWS
    # =========================================================

    for mastery in masteries:

        if (
            mastery.attempts > 0
            and mastery.next_review
            and mastery.next_review <= now
        ):

            recommendations.append(
                RecommendationOut(
                    type="review",
                    topic=mastery.topic,
                    message=f"Review {mastery.topic} today.",
                    reason=f"Spaced repetition due ({mastery.retention_score:.0f}% retention).",
                    priority=1,
                )
            )

            seen_topics.add(
                mastery.topic
            )

    # =========================================================
    # RL STRUGGLE SIGNAL
    # =========================================================

    if (
        rl_state
        and rl_state.consecutive_wrong >= 3
        and rl_state.current_topic
        and rl_state.current_topic
        not in seen_topics
    ):

        recommendations.append(
            RecommendationOut(
                type="revise",
                topic=rl_state.current_topic,
                message=f"Revise {rl_state.current_topic} fundamentals.",
                reason="Multiple recent incorrect answers detected.",
                priority=2,
            )
        )

        seen_topics.add(
            rl_state.current_topic
        )

    # =========================================================
    # LOW LEARNING QUALITY
    # =========================================================

    if (
        rl_state
        and rl_state.learning_quality < 0
        and rl_state.current_topic
        and rl_state.current_topic
        not in seen_topics
    ):

        recommendations.append(
            RecommendationOut(
                type="revise",
                topic=rl_state.current_topic,
                message=f"Reinforce concepts in {rl_state.current_topic}.",
                reason="Learning quality has recently declined.",
                priority=2,
            )
        )

        seen_topics.add(
            rl_state.current_topic
        )

    # =========================================================
    # WEAK TOPICS
    # =========================================================

    for mastery in masteries:

        if mastery.topic in seen_topics:
            continue

        if (
            mastery.attempts > 0
            and mastery.mastery_score < 40
        ):

            recommendations.append(
                RecommendationOut(
                    type="revise",
                    topic=mastery.topic,
                    message=f"Strengthen your understanding of {mastery.topic}.",
                    reason=f"Low mastery ({mastery.mastery_score:.0f}%).",
                    priority=3,
                )
            )

            seen_topics.add(
                mastery.topic
            )

    # =========================================================
    # PRACTICE TOPICS
    # =========================================================

    for mastery in masteries:

        if mastery.topic in seen_topics:
            continue

        if (
            mastery.attempts > 0
            and 40 <= mastery.mastery_score < 75
        ):

            recommendations.append(
                RecommendationOut(
                    type="practice",
                    topic=mastery.topic,
                    message=f"Practice more {mastery.topic} questions.",
                    reason=f"Mastery currently at {mastery.mastery_score:.0f}%.",
                    priority=4,
                )
            )

            seen_topics.add(
                mastery.topic
            )

    # =========================================================
    # ADVANCED TOPICS
    # =========================================================

    for mastery in masteries:

        if mastery.topic in seen_topics:
            continue

        if mastery.mastery_score >= 85:

            recommendations.append(
                RecommendationOut(
                    type="advance",
                    topic=mastery.topic,
                    message=f"Challenge yourself with harder {mastery.topic} questions.",
                    reason=f"Excellent mastery ({mastery.mastery_score:.0f}%).",
                    priority=5,
                )
            )

            seen_topics.add(
                mastery.topic
            )

    # =========================================================
    # COLD START
    # =========================================================

    if not recommendations:

        focus_subjects = (
            current_user.focus_subjects
            or []
        )

        for subject in focus_subjects[:3]:

            recommendations.append(
                RecommendationOut(
                    type="explore",
                    topic=subject,
                    message=f"Start practicing {subject}.",
                    reason="Selected as a focus subject.",
                    priority=6,
                )
            )

    result = sorted(
        recommendations,
        key=lambda rec: (
            rec.priority,
            rec.topic,
        ),
    )[:6]

    cache_set(cache_key, result, ttl=60)
    return result