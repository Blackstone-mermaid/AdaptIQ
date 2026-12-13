"""
Quiz submission with integrated
Q-Learning adaptive engine.

Features:
- Personalized RL per user
- Adaptive difficulty
- Topic mastery tracking
- Spaced repetition
- XP progression
- RL analytics
"""

from datetime import (
    datetime,
    date,
    timedelta,
)

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
)

from sqlalchemy import func
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import (
    flag_modified,
)

from database.db import get_db

from models.models import (
    User,
    Question,
    QuizAttempt,
    TopicMastery,
    RLState,
    DailyStats,
    GeneratedQuizSession,
)

from schemas.schemas import (
    AnswerSubmit,
    AnswerResult,
    UserOut,
)

from utils.auth_utils import (
    get_current_user,
)

from rl.q_learning import (
    DIFFICULTIES,
    determine_next_difficulty,
    update_q_table,
    get_adaptive_action,
    calculate_spaced_repetition_days,
    calculate_learning_quality,
    get_learning_stage,
    get_policy_confidence,
    get_epsilon,
    update_q_table_personalized,
    get_adaptive_action_personalized,
)

from rl.user_params import (
    normalize_params,
    normalize_stats,
    effective_alpha,
    compute_reward_personalized,
    adapt_after_answer,
    params_for_display,
)

from rl.profile_store import (
    get_or_create_rl_state,
    get_or_create_params,
    load_rl_profile,
    save_params,
    record_experience,
    export_dataset,
    dataset_to_csv,
)

from rl.memory import (
    build_state_key,
    state_features,
    update_memory,
    memory_summary,
    get_session_memory,
)

from utils.cache import (
    cache_get,
    cache_set,
    invalidate_user,
)
from utils.rate_limit import rate_limit

from fastapi import Query
from fastapi.responses import Response

router = APIRouter()


# =============================================================================
# RL HELPERS
# =============================================================================

def _get_or_create_rl(
    user_id: int,
    db: Session,
) -> RLState:
    """
    Creates RL profile for new users (shared implementation).
    """

    return get_or_create_rl_state(db, user_id)


# =============================================================================
# TOPIC MASTERY HELPERS
# =============================================================================

def _get_mastery_obj(
    user_id: int,
    topic: str,
    db: Session,
) -> TopicMastery:
    """
    Returns mastery object
    or creates a new one.
    """

    mastery = (
        db.query(TopicMastery)
        .filter(
            TopicMastery.user_id == user_id,
            TopicMastery.topic == topic,
        )
        .first()
    )

    if mastery:
        return mastery

    mastery = TopicMastery(
        user_id=user_id,
        topic=topic,

        mastery_score=0.0,
        accuracy=0.0,

        attempts=0,
        correct=0,

        retention_score=100.0,
        streak=0,
    )

    db.add(mastery)
    db.flush()

    return mastery


# =============================================================================
# ACCURACY WINDOW
# =============================================================================

def _compute_accuracy_window(
    user_id: int,
    current_result: bool,
    db: Session,
) -> float:
    """
    Rolling accuracy using
    last 10 attempts.
    """

    WINDOW_SIZE = 10

    previous_attempts = (
        db.query(
            QuizAttempt.is_correct
        )
        .filter(
            QuizAttempt.user_id == user_id
        )
        .order_by(
            QuizAttempt.created_at.desc()
        )
        .limit(
            WINDOW_SIZE - 1
        )
        .all()
    )

    results = [
        current_result
    ] + [
        value
        for (value,)
        in previous_attempts
    ]

    if not results:
        return 0.5

    accuracy = (
        sum(results)
        / len(results)
    )

    return round(
        accuracy,
        3,
    )


# =============================================================================
# DAILY STATS
# =============================================================================

def _get_or_create_daily_stats(
    user_id: int,
    db: Session,
) -> DailyStats:
    """
    Returns today's analytics row.
    """

    today = (
        date.today()
        .isoformat()
    )

    daily = (
        db.query(DailyStats)
        .filter(
            DailyStats.user_id == user_id,
            DailyStats.date == today,
        )
        .first()
    )

    if daily:
        return daily

    daily = DailyStats(
        user_id=user_id,

        date=today,

        questions_attempted=0,
        correct=0,

        accuracy=0.0,

        time_spent=0.0,

        xp_earned=0,

        topics_studied=[],
    )

    db.add(daily)
    db.flush()

    return daily


# =============================================================================
# XP SYSTEM
# =============================================================================

def _calculate_xp(
    difficulty: str,
    is_correct: bool,
    streak: int,
) -> int:
    """
    XP reward system.
    """

    xp_map = {
        "easy": 5,
        "medium": 10,
        "hard": 20,
    }

    xp = (
        xp_map.get(
            difficulty,
            10,
        )
        if is_correct
        else 2
    )

    if streak >= 3:
        xp = int(
            xp * 1.5
        )

    return xp
# =============================================================================
# SUBMIT ANSWER
# =============================================================================

@router.post(
    "/submit",
    response_model=AnswerResult,
)
def submit_answer(
    payload: AnswerSubmit,
    _rl=Depends(rate_limit(300, 60, prefix="quiz")),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):
    """
    Main quiz submission endpoint.

    Handles:

    - correctness evaluation
    - RL reward calculation
    - Q-learning update
    - mastery update
    - spaced repetition
    - XP progression
    - RL analytics
    """

    question = (
        db.query(Question)
        .filter(
            Question.id
            == payload.question_id
        )
        .first()
    )

    if not question:
        raise HTTPException(
            status_code=404,
            detail="Question not found",
        )

    # ---------------------------------------------------------
    # Correctness
    # ---------------------------------------------------------

    is_correct = (
        payload.selected_answer
        == question.correct_answer
    )

    # ---------------------------------------------------------
    # RL State + THIS USER'S learned parameters (loaded from DB)
    # ---------------------------------------------------------

    rl = _get_or_create_rl(
        current_user.id,
        db,
    )

    user_params = get_or_create_params(
        db,
        current_user.id,
        rl,
    )

    params = normalize_params(user_params.params)

    stats = normalize_stats(
        user_params.stats,
        rl.accuracy_window,
    )

    mastery = _get_mastery_obj(
        current_user.id,
        question.topic,
        db,
    )

    difficulty_before = rl.current_difficulty

    # ---------------------------------------------------------
    # Memory snapshots taken BEFORE this answer is applied
    # ---------------------------------------------------------

    mastery_before = mastery.mastery_score

    # Pre-answer streaks (reward uses pre-increment values)
    streak_cc_before = rl.consecutive_correct
    streak_cw_before = rl.consecutive_wrong

    estimated_time_q = question.estimated_time or 0

    # Was this question served because spaced review was due?
    # (first-ever attempt on a topic is learning, not retention)
    review_due = bool(
        mastery.attempts > 0
        and mastery.next_review
        and mastery.next_review <= datetime.utcnow()
    )

    # Pre-answer frustration level from short-term memory
    frustration_now = float(
        get_session_memory(stats).get("frustration", 0.0) or 0.0
    )

    # Memory-aware RL state key (v2): folds short-term session memory
    # and long-term knowledge tracing into the state.
    current_state = build_state_key(
        accuracy=rl.accuracy_window,
        mastery=mastery.mastery_score,
        difficulty=rl.current_difficulty,
        consec_correct=rl.consecutive_correct,
        consec_wrong=rl.consecutive_wrong,
        stats=stats,
        topic_attempts=mastery.attempts,
    )

    # ---------------------------------------------------------
    # Current State + Adaptive Action (user's own epsilon / trust)
    # ---------------------------------------------------------

    (
        action,
        action_reason,
        action_idx,
        action_source,
        current_state,
    ) = get_adaptive_action_personalized(
        rl_state_data={
            "current_difficulty":
                rl.current_difficulty,

            "accuracy_window":
                rl.accuracy_window,

            "q_table":
                rl.q_table or {},
        },

        topic_mastery=
            mastery.mastery_score,

        consec_correct=
            rl.consecutive_correct,

        consec_wrong=
            rl.consecutive_wrong,

        total_answers=
            rl.total_answers,

        params=params,

        state_key_override=
            current_state,
    )

    # ---------------------------------------------------------
    # Difficulty Transition
    # ---------------------------------------------------------

    next_difficulty = (
        determine_next_difficulty(
            action,
            rl.current_difficulty,
        )
    )

    # ---------------------------------------------------------
    # Update Streaks
    # ---------------------------------------------------------

    if is_correct:

        rl.consecutive_correct += 1
        rl.consecutive_wrong = 0

    else:

        rl.consecutive_wrong += 1
        rl.consecutive_correct = 0

    # ---------------------------------------------------------
    # Rolling Accuracy
    # ---------------------------------------------------------

    rl.accuracy_window = (
        _compute_accuracy_window(
            current_user.id,
            is_correct,
            db,
        )
    )

    # ---------------------------------------------------------
    # Topic Mastery (updated BEFORE the Q-update so that the
    # next state reflects the result of this answer)
    # ---------------------------------------------------------

    mastery.attempts += 1

    if is_correct:

        mastery.correct += 1

        mastery.streak += 1

        mastery.mastery_score = min(
            mastery.mastery_score
            + 4,
            100,
        )

    else:

        mastery.streak = 0

        mastery.mastery_score = max(
            mastery.mastery_score
            - 2,
            0,
        )

    mastery.accuracy = round(
        mastery.correct
        / max(
            mastery.attempts,
            1,
        ),
        3,
    )

    mastery.last_practiced = (
        datetime.utcnow()
    )

    review_days = (
        calculate_spaced_repetition_days(
            mastery.mastery_score,
            mastery.retention_score,
        )
    )

    mastery.next_review = (
        datetime.utcnow()
        + timedelta(
            days=review_days
        )
    )

    # ---------------------------------------------------------
    # Reward (user's own weights + memory context)
    # ---------------------------------------------------------

    mastery_delta = (
        mastery.mastery_score - mastery_before
    )

    reward = compute_reward_personalized(
        params=params,
        is_correct=is_correct,
        response_time=payload.response_time,
        estimated_time=estimated_time_q,
        consec_correct=streak_cc_before,
        consec_wrong=streak_cw_before,
        confidence=payload.confidence,
        hint_used=payload.hint_used,
        ctx={
            "mastery_delta": mastery_delta,
            "review_due": review_due,
            "frustration": frustration_now,
        },
    )

    # ---------------------------------------------------------
    # Update learner memory (short-term + long-term)
    # ---------------------------------------------------------

    stats = update_memory(
        stats,
        {
            "is_correct": is_correct,
            "hint_used": payload.hint_used,
            "response_ratio": (
                payload.response_time / estimated_time_q
                if estimated_time_q > 0
                else None
            ),
            "confidence": payload.confidence,
            "mastery_delta": mastery_delta,
            "review_due": review_due,
        },
    )

    # ---------------------------------------------------------
    # Next State (AFTER the answer has been applied)
    # ---------------------------------------------------------

    next_state = build_state_key(
        accuracy=
            rl.accuracy_window,

        mastery=
            mastery.mastery_score,

        difficulty=
            next_difficulty,

        consec_correct=
            rl.consecutive_correct,

        consec_wrong=
            rl.consecutive_wrong,

        stats=
            stats,

        topic_attempts=
            mastery.attempts,
    )

    # ---------------------------------------------------------
    # Update Q Table with THIS USER'S alpha / gamma
    # ---------------------------------------------------------

    alpha_used = effective_alpha(
        params,
        stats,
        current_state,
        action_idx,
    )

    (
        rl.q_table,
        q_old,
        q_new,
        td_error,
    ) = update_q_table_personalized(
        q_table=rl.q_table or {},
        state_key=current_state,
        action_idx=action_idx,
        reward=reward,
        next_state_key=next_state,
        alpha=alpha_used,
        gamma=params["gamma"],
    )

    flag_modified(
        rl,
        "q_table",
    )

    # ---------------------------------------------------------
    # Learn THIS USER'S parameters from this experience
    # ---------------------------------------------------------

    estimated = estimated_time_q

    params, stats, param_changes = adapt_after_answer(
        params,
        stats,
        {
            "reward": reward,
            "td_error": td_error,
            "is_correct": is_correct,
            "response_ratio": (
                payload.response_time / estimated
                if estimated > 0
                else None
            ),
            "confidence": payload.confidence,
            "hint_used": payload.hint_used,
            "source": action_source,
            "state_key": current_state,
            "action_idx": action_idx,
        },
    )

    save_params(
        user_params,
        params,
        stats,
    )

    # ---------------------------------------------------------
    # RL Analytics
    # ---------------------------------------------------------

    rl.total_answers += 1

    rl.episodes += 1

    rl.last_reward = reward

    rl.total_reward += reward

    rl.avg_reward = round(
        rl.total_reward
        / max(
            rl.total_answers,
            1,
        ),
        3,
    )

    rl.learning_quality = (
        calculate_learning_quality(
            rl.total_reward,
            rl.total_answers,
        )
    )

    rl.policy_confidence = (
        get_policy_confidence(
            params["epsilon"]
        )
    )

    rl.learning_stage = (
        get_learning_stage(
            rl.total_answers
        )
    )

    rl.last_action = action

    rl.current_difficulty = (
        next_difficulty
    )

    rl.current_topic = question.topic

    # ---------------------------------------------------------
    # Record to the training dataset (one row per answer)
    # ---------------------------------------------------------

    record_experience(
        db,
        user_id=current_user.id,
        step=rl.total_answers,
        question_id=question.id,
        topic=question.topic,
        state_key=current_state,
        action=action,
        action_idx=action_idx,
        action_source=action_source,
        reward=reward,
        next_state_key=next_state,
        is_correct=is_correct,
        response_time=payload.response_time,
        confidence=payload.confidence,
        hint_used=payload.hint_used,
        difficulty_before=difficulty_before,
        difficulty_after=next_difficulty,
        accuracy_window=rl.accuracy_window,
        mastery_score=mastery.mastery_score,
        q_old=q_old,
        q_new=q_new,
        td_error=td_error,
        alpha_used=round(alpha_used, 5),
        gamma=params["gamma"],
        epsilon=params["epsilon"],
        params_snapshot=params,
    )

    # ---------------------------------------------------------
    # Question Analytics
    # ---------------------------------------------------------

    question.attempts += 1

    if is_correct:
        question.correct_count += 1

    # ---------------------------------------------------------
    # XP System
    # ---------------------------------------------------------

    xp_earned = _calculate_xp(
        difficulty=
            question.difficulty,

        is_correct=
            is_correct,

        streak=
            rl.consecutive_correct,
    )

    current_user.xp += xp_earned

    current_user.level = (
        current_user.xp // 100
    ) + 1

    # ---------------------------------------------------------
    # Attempt Record
    # ---------------------------------------------------------

    attempt = QuizAttempt(
        user_id=current_user.id,

        question_id=question.id,

        selected_answer=
            payload.selected_answer,

        is_correct=is_correct,

        response_time=
            payload.response_time,

        confidence=
            payload.confidence,

        hint_used=
            payload.hint_used,

        difficulty_at_attempt=
            question.difficulty,

        topic=
            question.topic,

        xp_earned=
            xp_earned,
    )

    db.add(attempt)

    # ---------------------------------------------------------
    # Daily Stats
    # ---------------------------------------------------------

    daily = (
        _get_or_create_daily_stats(
            current_user.id,
            db,
        )
    )

    daily.questions_attempted += 1

    if is_correct:
        daily.correct += 1

    daily.accuracy = round(
        daily.correct
        / max(
            daily.questions_attempted,
            1,
        ),
        3,
    )

    daily.time_spent += (
        payload.response_time
    )

    daily.xp_earned += xp_earned

    topics = (
        daily.topics_studied
        or []
    )

    if question.topic not in topics:

        topics.append(
            question.topic
        )

        daily.topics_studied = topics

        flag_modified(
            daily,
            "topics_studied",
        )

    # ---------------------------------------------------------
    # Save
    # ---------------------------------------------------------

    db.commit()
    db.refresh(current_user)

    # every write invalidates this user's cached views
    invalidate_user(current_user.id)

    # ---------------------------------------------------------
    # Response (include updated user)
    # ---------------------------------------------------------

    return AnswerResult(
        correct=is_correct,

        correct_answer=
            question.correct_answer,

        explanation=
            question.explanation,

        xp_earned=
            xp_earned,

        next_difficulty=
            next_difficulty,

        rl_action=
            action,

        rl_reason=
            action_reason,

        mastery_score=
            round(
                mastery.mastery_score,
                2,
            ),

        learning_stage=
            rl.learning_stage,

        policy_confidence=
            rl.policy_confidence,

        avg_reward=
            rl.avg_reward,
        user=UserOut.model_validate(current_user),
    )
# =============================================================================
# RL STATE
# =============================================================================

@router.get(
    "/rl-state"
)
def get_rl_state(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):
    """
    Current RL status.
    """

    cache_key = f"u{current_user.id}:rl-state"
    cached = cache_get(cache_key, ttl=10)
    if cached is not None:
        return cached

    rl = (
        db.query(RLState)
        .filter(
            RLState.user_id
            == current_user.id
        )
        .first()
    )

    if not rl:
        return {
            "message":
                "RL state not initialized"
        }

    user_params = get_or_create_params(
        db,
        current_user.id,
        rl,
    )

    params = normalize_params(user_params.params)

    stats = normalize_stats(
        user_params.stats,
        rl.accuracy_window,
    )

    epsilon = params["epsilon"]

    # ---------------------------------------------------------
    # Learner memory (short-term session + long-term profile)
    # ---------------------------------------------------------

    mastery_rows = (
        db.query(TopicMastery)
        .filter(TopicMastery.user_id == current_user.id)
        .all()
    )

    strong_topics = [
        m.topic for m in mastery_rows
        if (m.mastery_score or 0) >= 75
    ][:5]

    weak_topics = [
        m.topic for m in sorted(
            [m for m in mastery_rows if 0 < (m.mastery_score or 0) < 50],
            key=lambda x: x.mastery_score,
        )
    ][:5]

    current_mastery = next(
        (m for m in mastery_rows if m.topic == rl.current_topic),
        None,
    )

    features = state_features(
        accuracy=rl.accuracy_window,
        mastery=current_mastery.mastery_score if current_mastery else 0.0,
        difficulty=rl.current_difficulty,
        consec_correct=rl.consecutive_correct,
        consec_wrong=rl.consecutive_wrong,
        stats=stats,
        topic_attempts=current_mastery.attempts if current_mastery else 0,
    )

    result = {
        "learned_params":
            params_for_display(
                params,
                stats,
            ),

        "memory":
            memory_summary(
                stats,
                strong_topics,
                weak_topics,
            ),

        "state_features":
            features,

        "difficulty":
            rl.current_difficulty,

        "accuracy_window":
            rl.accuracy_window,

        "consecutive_correct":
            rl.consecutive_correct,

        "consecutive_wrong":
            rl.consecutive_wrong,

        "total_answers":
            rl.total_answers,

        "episodes":
            rl.episodes,

        "total_reward":
            rl.total_reward,

        "avg_reward":
            rl.avg_reward,

        "learning_quality":
            rl.learning_quality,

        "policy_confidence":
            rl.policy_confidence,

        "learning_stage":
            rl.learning_stage,

        "epsilon":
            round(
                epsilon,
                4,
            ),

        "last_action":
            rl.last_action,

        "last_reward":
            rl.last_reward,
    }

    cache_set(cache_key, result, ttl=10)
    return result


# =============================================================================
# LEARNING PROFILE
# =============================================================================

@router.get(
    "/learning-profile"
)
def get_learning_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):
    """
    User learning summary.
    """

    cache_key = f"u{current_user.id}:learning-profile"
    cached = cache_get(cache_key, ttl=30)
    if cached is not None:
        return cached

    mastery_records = (
        db.query(
            TopicMastery
        )
        .filter(
            TopicMastery.user_id
            == current_user.id
        )
        .all()
    )

    if not mastery_records:

        return {
            "mastered_topics": [],
            "weak_topics": [],
            "average_mastery": 0,
        }

    average_mastery = (
        sum(
            m.mastery_score
            for m in mastery_records
        )
        / len(
            mastery_records
        )
    )

    mastered_topics = [
        {
            "topic": m.topic,
            "mastery":
                round(
                    m.mastery_score,
                    2,
                ),
        }
        for m in mastery_records
        if m.mastery_score >= 80
    ]

    weak_topics = [
        {
            "topic": m.topic,
            "mastery":
                round(
                    m.mastery_score,
                    2,
                ),
        }
        for m in mastery_records
        if m.mastery_score < 50
    ]

    result = {
        "average_mastery":
            round(
                average_mastery,
                2,
            ),

        "mastered_topics":
            mastered_topics,

        "weak_topics":
            weak_topics,

        "total_topics":
            len(
                mastery_records
            ),
    }

    cache_set(cache_key, result, ttl=30)
    return result


# =============================================================================
# ANALYTICS DASHBOARD
# =============================================================================

@router.get(
    "/analytics"
)
def get_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):
    """
    Dashboard analytics.
    """

    cache_key = f"u{current_user.id}:quiz-analytics"
    cached = cache_get(cache_key, ttl=20)
    if cached is not None:
        return cached

    attempts = (
        db.query(
            QuizAttempt
        )
        .filter(
            QuizAttempt.user_id
            == current_user.id
        )
        .count()
    )

    correct = (
        db.query(
            QuizAttempt
        )
        .filter(
            QuizAttempt.user_id
            == current_user.id,
            QuizAttempt.is_correct
            == True,
        )
        .count()
    )

    accuracy = 0.0

    if attempts > 0:

        accuracy = round(
            correct
            / attempts,
            3,
        )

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

    daily_rows = (
        db.query(
            DailyStats
        )
        .filter(
            DailyStats.user_id
            == current_user.id
        )
        .order_by(
            DailyStats.date.desc()
        )
        .limit(7)
        .all()
    )

    recent_days = []

    for row in daily_rows:

        recent_days.append(
            {
                "date":
                    row.date,

                "questions":
                    row.questions_attempted,

                "accuracy":
                    row.accuracy,

                "xp":
                    row.xp_earned,
            }
        )

    result = {

        "overall": {

            "attempts":
                attempts,

            "correct":
                correct,

            "accuracy":
                accuracy,

            "xp":
                current_user.xp,

            "level":
                current_user.level,
        },

        "rl": {

            "difficulty":
                rl.current_difficulty
                if rl else None,

            "learning_stage":
                rl.learning_stage
                if rl else None,

            "avg_reward":
                rl.avg_reward
                if rl else 0,

            "policy_confidence":
                rl.policy_confidence
                if rl else 0,

            "learning_quality":
                rl.learning_quality
                if rl else 0,
        },

        "daily":
            recent_days,
    }

    cache_set(cache_key, result, ttl=20)
    return result


# =============================================================================
# TOPIC MASTERY
# =============================================================================

@router.get(
    "/mastery"
)
def get_topic_mastery(
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):
    """
    All mastery records.
    """

    cache_key = f"u{current_user.id}:quiz-mastery"
    cached = cache_get(cache_key, ttl=30)
    if cached is not None:
        return cached

    mastery = (
        db.query(
            TopicMastery
        )
        .filter(
            TopicMastery.user_id
            == current_user.id
        )
        .order_by(
            TopicMastery.mastery_score.desc()
        )
        .all()
    )

    result = [
        {
            "topic":
                item.topic,

            "mastery_score":
                round(
                    item.mastery_score,
                    2,
                ),

            "accuracy":
                round(
                    item.accuracy,
                    2,
                ),

            "retention":
                round(
                    item.retention_score,
                    2,
                ),

            "next_review":
                item.next_review,
        }
        for item in mastery
    ]

    cache_set(cache_key, result, ttl=30)
    return result

# =============================================================================
# PER-USER RL PROFILE  (weights + learned parameters)
# =============================================================================

@router.get(
    "/rl-profile"
)
def get_rl_profile(
    include_q_table: bool = Query(
        False,
        description="Also return the full Q-table (weights).",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):
    """
    (Re)loads this user's RL weights and learned parameters from the database.
    The same loader runs automatically on login.
    """

    return load_rl_profile(
        db,
        current_user.id,
        include_q_table=include_q_table,
        mark_loaded=False,
    )


@router.get(
    "/rl-dataset"
)
def get_rl_dataset(
    format: str = Query(
        "json",
        pattern="^(json|csv)$",
    ),
    limit: int = Query(
        500,
        ge=1,
        le=100000,
    ),
    cursor: int = Query(
        0,
        ge=0,
        description="Keyset cursor: pass the previous page's next_cursor.",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(
        get_current_user
    ),
):
    """
    Download this user's RL training dataset
    (state, action, reward, next state, TD error, parameters used, ...).

    Cursor pagination: response includes `next_cursor`; pass it back as
    `?cursor=` to fetch the next page (null = no more rows).
    """

    rows = export_dataset(
        db,
        current_user.id,
        limit,
        cursor,
    )

    next_cursor = rows[-1]["id"] if len(rows) == limit else None

    if format == "csv":

        return Response(
            content=dataset_to_csv(rows),
            media_type="text/csv",
            headers={
                "Content-Disposition":
                    f"attachment; filename=rl_dataset_user_{current_user.id}.csv"
            },
        )

    return {
        "user_id": current_user.id,
        "records": len(rows),
        "next_cursor": next_cursor,
        "data": rows,
    }
