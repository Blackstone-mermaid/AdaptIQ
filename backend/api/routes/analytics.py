from datetime import (
    date,
    timedelta,
)

from fastapi import (
    APIRouter,
    Depends,
)

from sqlalchemy import func
from sqlalchemy.orm import Session

from database.db import get_db

from models.models import (
    User,
    QuizAttempt,
    TopicMastery,
    DailyStats,
    RLState,
)

from schemas.schemas import (
    AnalyticsSummary,
    DailyStatsOut,
)

from utils.auth_utils import (
    get_current_user,
)

from utils.cache import (
    cache_get,
    cache_set,
)

router = APIRouter()


# =============================================================================
# ANALYTICS SUMMARY
# =============================================================================

@router.get(
    "/summary",
    response_model=AnalyticsSummary,
)
def get_summary(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(
        get_db
    ),
):

    cache_key = f"u{current_user.id}:analytics-summary"
    cached = cache_get(cache_key, ttl=30)
    if cached is not None:
        return cached

    # ---------------------------------------------------------
    # Overall Performance
    # ---------------------------------------------------------

    total_questions = (
        db.query(
            func.count(
                QuizAttempt.id
            )
        )
        .filter(
            QuizAttempt.user_id
            == current_user.id
        )
        .scalar()
        or 0
    )

    total_correct = (
        db.query(
            func.count(
                QuizAttempt.id
            )
        )
        .filter(
            QuizAttempt.user_id
            == current_user.id,
            QuizAttempt.is_correct.is_(
                True
            ),
        )
        .scalar()
        or 0
    )

    overall_accuracy = (
        round(
            (
                total_correct
                / total_questions
            ) * 100,
            1,
        )
        if total_questions > 0
        else 0.0
    )

    avg_response_time = (
        db.query(
            func.avg(
                QuizAttempt.response_time
            )
        )
        .filter(
            QuizAttempt.user_id
            == current_user.id
        )
        .scalar()
        or 0.0
    )

    # ---------------------------------------------------------
    # Topic Mastery
    # ---------------------------------------------------------

    masteries = (
        db.query(
            TopicMastery
        )
        .filter(
            TopicMastery.user_id
            == current_user.id
        )
        .all()
    )

    retention_score = (
        round(
            sum(
                m.retention_score or 0
                for m in masteries
            )
            / len(masteries),
            1,
        )
        if masteries
        else 100.0
    )

    mastered_topics = [
        m
        for m in masteries
        if (
            m.mastery_score or 0
        ) >= 75
    ]

    weak_topics = sorted(
        [
            m
            for m in masteries
            if (
                (m.mastery_score or 0)
                < 50
                and
                (m.attempts or 0)
                > 0
            )
        ],
        key=lambda x:
            x.mastery_score,
    )[:3]

    strong_topics = sorted(
        [
            m
            for m in masteries
            if (
                m.mastery_score or 0
            ) >= 75
        ],
        key=lambda x:
            x.mastery_score,
        reverse=True,
    )[:3]

    # ---------------------------------------------------------
    # RL Analytics
    # ---------------------------------------------------------

    rl = (
        db.query(
            RLState
        )
        .filter(
            RLState.user_id
            == current_user.id
        )
        .first()
    )

    if rl:

        rl_learning_stage = (
            rl.learning_stage
        )

        rl_policy_confidence = (
            rl.policy_confidence
        )

        rl_learning_quality = (
            rl.learning_quality
        )

        rl_avg_reward = (
            rl.avg_reward
        )

    else:

        rl_learning_stage = (
            "Bootstrapping"
        )

        rl_policy_confidence = 0.0

        rl_learning_quality = 0.0

        rl_avg_reward = 0.0

    # ---------------------------------------------------------
    # Last 14 Days  (ONE query instead of 14)
    # ---------------------------------------------------------

    cutoff = (
        date.today() - timedelta(days=13)
    ).isoformat()

    recent_rows = (
        db.query(DailyStats)
        .filter(
            DailyStats.user_id == current_user.id,
            DailyStats.date >= cutoff,
        )
        .all()
    )

    stats_by_date = {row.date: row for row in recent_rows}

    daily_stats = []

    for i in range(
        13,
        -1,
        -1,
    ):

        current_date = (
            date.today()
            - timedelta(
                days=i
            )
        ).isoformat()

        stats = stats_by_date.get(current_date)

        daily_stats.append(
            DailyStatsOut(
                date=current_date,

                questions_attempted=
                    stats.questions_attempted
                    if stats else 0,

                correct=
                    stats.correct
                    if stats else 0,

                accuracy=
                    stats.accuracy
                    if stats else 0.0,

                time_spent=
                    stats.time_spent
                    if stats else 0.0,

                xp_earned=
                    stats.xp_earned
                    if stats else 0,

                topics_studied=
                    stats.topics_studied
                    if stats else [],
            )
        )
            # ---------------------------------------------------------
    # Top Subjects
    # ---------------------------------------------------------

    top_subjects = sorted(
        [
            {
                "topic":
                    mastery.topic,

                "attempts":
                    mastery.attempts,

                "accuracy":
                    round(
                        mastery.accuracy,
                        3,
                    ),

                "mastery":
                    round(
                        mastery.mastery_score,
                        1,
                    ),

                "retention":
                    round(
                        mastery.retention_score,
                        1,
                    ),
            }
            for mastery in masteries
            if mastery.attempts > 0
        ],
        key=lambda x:
            x["attempts"],
        reverse=True,
    )[:10]

    # ---------------------------------------------------------
    # Response
    # ---------------------------------------------------------

    result = AnalyticsSummary(

        # Overall
        overall_accuracy=
            overall_accuracy,

        total_questions=
            total_questions,

        total_correct=
            total_correct,

        current_streak=
            current_user.streak or 0,

        level=
            current_user.level or 1,

        xp=
            current_user.xp or 0,

        avg_response_time=
            round(
                float(
                    avg_response_time
                ),
                1,
            ),

        # Learning
        retention_score=
            retention_score,

        topics_mastered=
            len(
                mastered_topics
            ),

        weak_topics=[
            topic.topic
            for topic
            in weak_topics
        ],

        strong_topics=[
            topic.topic
            for topic
            in strong_topics
        ],

        # RL
        rl_learning_stage=
            rl_learning_stage,

        rl_policy_confidence=
            round(
                rl_policy_confidence,
                2,
            ),

        rl_learning_quality=
            round(
                rl_learning_quality,
                3,
            ),

        rl_avg_reward=
            round(
                rl_avg_reward,
                3,
            ),

        # Charts
        daily_stats=
            daily_stats,

        top_subjects=
            top_subjects,
    )

    cache_set(cache_key, result, ttl=30)
    return result


# =============================================================================
# ACTIVITY HEATMAP
# =============================================================================

@router.get(
    "/heatmap"
)
def get_heatmap(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(
        get_db
    ),
):

    cache_key = f"u{current_user.id}:heatmap"
    cached = cache_get(cache_key, ttl=60)
    if cached is not None:
        return cached

    # ONE grouped query instead of 84 per-day lookups
    cutoff = (
        date.today() - timedelta(days=83)
    ).isoformat()

    rows = (
        db.query(
            DailyStats.date,
            func.sum(DailyStats.questions_attempted).label("total"),
        )
        .filter(
            DailyStats.user_id == current_user.id,
            DailyStats.date >= cutoff,
        )
        .group_by(DailyStats.date)
        .all()
    )

    by_date = {
        row.date: int(row.total or 0)
        for row in rows
    }

    heatmap = {}

    for i in range(
        83,
        -1,
        -1,
    ):

        current_date = (
            date.today()
            - timedelta(
                days=i
            )
        ).isoformat()

        heatmap[current_date] = by_date.get(
            current_date,
            0,
        )

    cache_set(cache_key, heatmap, ttl=60)
    return heatmap


# =============================================================================
# ALL TOPIC MASTERY
# =============================================================================

@router.get(
    "/mastery"
)
def get_all_mastery(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(
        get_db
    ),
):

    cache_key = f"u{current_user.id}:analytics-mastery"
    cached = cache_get(cache_key, ttl=60)
    if cached is not None:
        return cached

    mastery_rows = (
        db.query(
            TopicMastery
        )
        .filter(
            TopicMastery.user_id
            == current_user.id
        )
        .order_by(
            TopicMastery.attempts.desc()
        )
        .all()
    )

    result = [
        {
            "topic":
                row.topic,

            "mastery_score":
                round(
                    row.mastery_score,
                    2,
                ),

            "accuracy":
                round(
                    row.accuracy,
                    3,
                ),

            "attempts":
                row.attempts,

            "correct":
                row.correct,

            "retention_score":
                round(
                    row.retention_score,
                    2,
                ),

            "streak":
                row.streak,

            "next_review":
                row.next_review,
        }
        for row
        in mastery_rows
    ]

    cache_set(cache_key, result, ttl=60)
    return result


# =============================================================================
# RESPONSE TIME ANALYTICS
# =============================================================================

@router.get(
    "/response-times"
)
def get_response_times(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(
        get_db
    ),
):

    cache_key = f"u{current_user.id}:response-times"
    cached = cache_get(cache_key, ttl=60)
    if cached is not None:
        return cached

    results = (
        db.query(
            QuizAttempt.topic,

            func.avg(
                QuizAttempt.response_time
            ).label(
                "avg_time"
            ),

            func.count(
                QuizAttempt.id
            ).label(
                "count"
            ),
        )
        .filter(
            QuizAttempt.user_id
            == current_user.id
        )
        .group_by(
            QuizAttempt.topic
        )
        .all()
    )

    result = [
        {
            "topic":
                result.topic,

            "avg_time":
                round(
                    float(
                        result.avg_time
                        or 0
                    ),
                    1,
                ),

            "count":
                result.count,
        }
        for result
        in results
    ]

    cache_set(cache_key, result, ttl=60)
    return result


# =============================================================================
# RL ANALYTICS
# =============================================================================

@router.get(
    "/rl"
)
def get_rl_analytics(
    current_user: User = Depends(
        get_current_user
    ),
    db: Session = Depends(
        get_db
    ),
):

    cache_key = f"u{current_user.id}:rl-analytics"
    cached = cache_get(cache_key, ttl=15)
    if cached is not None:
        return cached

    rl = (
        db.query(
            RLState
        )
        .filter(
            RLState.user_id
            == current_user.id
        )
        .first()
    )

    if not rl:

        return {
            "message":
                "RL profile not initialized"
        }

    result = {

        "learning_stage":
            rl.learning_stage,

        "policy_confidence":
            round(
                rl.policy_confidence,
                2,
            ),

        "learning_quality":
            round(
                rl.learning_quality,
                3,
            ),

        "avg_reward":
            round(
                rl.avg_reward,
                3,
            ),

        "total_answers":
            rl.total_answers,

        "episodes":
            rl.episodes,

        "current_difficulty":
            rl.current_difficulty,

        "accuracy_window":
            round(
                rl.accuracy_window,
                3,
            ),

        "last_action":
            rl.last_action,

        "last_reward":
            round(
                rl.last_reward,
                3,
            ),
    }

    cache_set(cache_key, result, ttl=15)
    return result