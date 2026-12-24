from datetime import datetime, date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from database.db import get_db
from models.models import (
    User,
    Question,
    QuizAttempt,
    TopicMastery,
    DailyStats,
    LearningSession,
)
from schemas.schemas import AnswerSubmit, AnswerResult, UserOut
from utils.auth_utils import get_current_user
from utils.cache import invalidate_user
from utils.rate_limit import rate_limit
from learning.spaced_repetition import calculate_spaced_repetition_days
from learning.bkt import apply_attempt

router = APIRouter()


def _get_mastery(user_id: int, topic: str, db: Session) -> TopicMastery:
    mastery = (
        db.query(TopicMastery)
        .filter(TopicMastery.user_id == user_id, TopicMastery.topic == topic)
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


def _get_session(user_id: int, topic: str, db: Session) -> LearningSession:
    cutoff = datetime.utcnow() - timedelta(hours=2)
    session = (
        db.query(LearningSession)
        .filter(
            LearningSession.user_id == user_id,
            LearningSession.topic == topic,
            LearningSession.difficulty_mode == "manual",
            LearningSession.ended_at.is_(None),
            LearningSession.started_at >= cutoff,
        )
        .order_by(LearningSession.started_at.desc())
        .first()
    )
    if session:
        return session
    mastery = _get_mastery(user_id, topic, db)
    session = LearningSession(
        user_id=user_id,
        topic=topic,
        difficulty_mode="manual",
        mastery_before=mastery.mastery_score,
        started_at=datetime.utcnow(),
    )
    db.add(session)
    db.flush()
    return session


def _daily_stats(user_id: int, db: Session) -> DailyStats:
    today = date.today().isoformat()
    row = (
        db.query(DailyStats)
        .filter(DailyStats.user_id == user_id, DailyStats.date == today)
        .first()
    )
    if row:
        return row
    row = DailyStats(
        user_id=user_id,
        date=today,
        questions_attempted=0,
        correct=0,
        accuracy=0.0,
        time_spent=0.0,
        xp_earned=0,
        topics_studied=[],
    )
    db.add(row)
    db.flush()
    return row


def _xp(difficulty: str, is_correct: bool, streak: int) -> int:
    xp = {"easy": 5, "medium": 10, "hard": 20}.get(difficulty, 10) if is_correct else 2
    return int(xp * 1.5) if streak >= 3 else xp


@router.post("/submit", response_model=AnswerResult)
def submit_answer(
    payload: AnswerSubmit,
    _rate=Depends(rate_limit(300, 60, prefix="quiz")),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if payload.client_token:
        existing = (
            db.query(QuizAttempt)
            .filter(
                QuizAttempt.user_id == current_user.id,
                QuizAttempt.question_id == payload.question_id,
                QuizAttempt.client_token == payload.client_token,
            )
            .first()
        )
        if existing:
            question = db.query(Question).filter(Question.id == payload.question_id).first()
            mastery = _get_mastery(current_user.id, existing.topic or "", db)
            return AnswerResult(
                correct=bool(existing.is_correct),
                correct_answer=question.correct_answer,
                explanation=question.explanation,
                xp_earned=existing.xp_earned,
                next_difficulty=existing.difficulty_at_attempt or "medium",
                mastery_score=mastery.mastery_score,
                user=UserOut.model_validate(current_user),
            )

    question = db.query(Question).filter(Question.id == payload.question_id).first()
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")

    is_correct = payload.selected_answer == question.correct_answer
    mastery = _get_mastery(current_user.id, question.topic, db)
    session = _get_session(current_user.id, question.topic, db)

    mastery.attempts += 1
    if is_correct:
        mastery.correct += 1
        mastery.streak += 1
        mastery.mastery_score = min(mastery.mastery_score + 4, 100)
    else:
        mastery.streak = 0
        mastery.mastery_score = max(mastery.mastery_score - 2, 0)
    mastery.accuracy = round(mastery.correct / max(mastery.attempts, 1), 3)
    mastery.last_practiced = datetime.utcnow()
    mastery.next_review = datetime.utcnow() + timedelta(
        days=calculate_spaced_repetition_days(
            mastery.mastery_score,
            mastery.retention_score,
        )
    )

    session.questions_attempted += 1
    session.correct += 1 if is_correct else 0
    session.total_time += payload.response_time
    session.accuracy = round(session.correct / max(session.questions_attempted, 1), 3)
    session.mastery_after = mastery.mastery_score

    question.attempts += 1
    if is_correct:
        question.correct_count += 1

    streak = mastery.streak if is_correct else 0
    xp_earned = _xp(question.difficulty or "medium", is_correct, streak)
    current_user.xp += xp_earned
    current_user.level = (current_user.xp // 100) + 1

    attempt = QuizAttempt(
            user_id=current_user.id,
            question_id=question.id,
            selected_answer=payload.selected_answer,
            is_correct=is_correct,
            response_time=payload.response_time,
            confidence=payload.confidence,
            hint_used=payload.hint_used,
            difficulty_at_attempt=question.difficulty,
            topic=question.topic,
            xp_earned=xp_earned,
            difficulty_mode="manual",
            client_token=payload.client_token,
        )
    db.add(attempt)
    db.flush()
    apply_attempt(db, current_user.id, attempt.id, is_correct)

    daily = _daily_stats(current_user.id, db)
    daily.questions_attempted += 1
    daily.correct += 1 if is_correct else 0
    daily.accuracy = round(daily.correct / max(daily.questions_attempted, 1), 3)
    daily.time_spent += payload.response_time
    daily.xp_earned += xp_earned
    topics = daily.topics_studied or []
    if question.topic not in topics:
        topics.append(question.topic)
        daily.topics_studied = topics
        flag_modified(daily, "topics_studied")

    db.commit()
    db.refresh(current_user)
    invalidate_user(current_user.id)
    return AnswerResult(
        correct=is_correct,
        correct_answer=question.correct_answer,
        explanation=question.explanation,
        xp_earned=xp_earned,
        next_difficulty=question.difficulty or "medium",
        mastery_score=round(mastery.mastery_score, 2),
        user=UserOut.model_validate(current_user),
    )


@router.get("/learning-profile")
def get_learning_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    records = (
        db.query(TopicMastery)
        .filter(TopicMastery.user_id == current_user.id)
        .all()
    )
    if not records:
        return {"mastered_topics": [], "weak_topics": [], "average_mastery": 0}
    return {
        "average_mastery": round(sum(m.mastery_score for m in records) / len(records), 2),
        "mastered_topics": [{"topic": m.topic, "mastery": round(m.mastery_score, 2)} for m in records if m.mastery_score >= 80],
        "weak_topics": [{"topic": m.topic, "mastery": round(m.mastery_score, 2)} for m in records if m.mastery_score < 50],
        "total_topics": len(records),
    }


@router.get("/mastery")
def get_topic_mastery(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return [
        {
            "topic": item.topic,
            "mastery_score": round(item.mastery_score, 2),
            "accuracy": round(item.accuracy, 2),
            "retention": round(item.retention_score, 2),
            "next_review": item.next_review,
        }
        for item in (
            db.query(TopicMastery)
            .filter(TopicMastery.user_id == current_user.id)
            .order_by(TopicMastery.mastery_score.desc())
            .all()
        )
    ]


@router.get("/learning-progress")
def get_learning_progress(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    attempts = db.query(QuizAttempt).filter(QuizAttempt.user_id == current_user.id).count()
    correct = (
        db.query(QuizAttempt)
        .filter(QuizAttempt.user_id == current_user.id, QuizAttempt.is_correct == True)
        .count()
    )
    records = db.query(TopicMastery).filter(TopicMastery.user_id == current_user.id).all()
    practiced = [m for m in records if m.attempts > 0]
    avg_mastery = (
        round(sum(m.mastery_score for m in practiced) / len(practiced), 1)
        if practiced else 0.0
    )
    cutoff = datetime.utcnow() - timedelta(days=30)
    sessions = (
        db.query(LearningSession)
        .filter(
            LearningSession.user_id == current_user.id,
            LearningSession.started_at >= cutoff,
        )
        .all()
    )
    completed = [s for s in sessions if s.ended_at is not None]
    strong = [m.topic for m in practiced if m.mastery_score >= 75][:5]
    weak = [m.topic for m in sorted(practiced, key=lambda m: m.mastery_score) if m.mastery_score < 50][:5]
    insights = []
    if weak:
        insights.append(f"Focus recommended on: {', '.join(weak[:3])}.")
    if avg_mastery >= 70:
        insights.append("Strong overall mastery - consider exploring advanced topics.")
    elif avg_mastery >= 40:
        insights.append("Good progress - continue consistent practice.")
    else:
        insights.append("Starting point - focus on fundamentals.")
    return {
        "overall": {
            "attempts": attempts,
            "accuracy": round(correct / attempts, 3) if attempts else 0.0,
            "avg_mastery": avg_mastery,
            "topics_practiced": len(practiced),
        },
        "topics": {"strong": strong, "weak": weak},
        "consistency": {
            "completed_sessions": len(completed),
            "avg_session_accuracy": (
                round(sum(s.accuracy for s in completed) / len(completed), 3)
                if completed else None
            ),
        },
        "insights": insights,
    }
