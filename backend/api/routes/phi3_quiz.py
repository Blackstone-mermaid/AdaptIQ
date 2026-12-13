"""
AI quiz generation routes (Grok / xAI).

URL prefix stays /api/phi3 so the existing frontend keeps working.
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ai.grok_engine import generate_questions_with_meta, validate_subject, get_status
from database.db import get_db
from models.models import Question, GeneratedQuizSession, RLState, User
from utils.auth_utils import get_current_user
from utils.rate_limit import rate_limit
from utils.cache import cache_get, cache_set

router = APIRouter()


class GenerateRequest(BaseModel):
    topic: str = Field(min_length=1, max_length=100)
    subtopic: str = ""
    difficulty: str = "medium"
    count: int = Field(default=5, ge=1, le=20)


class ValidateSubjectRequest(BaseModel):
    subject: str


@router.get("/status")
async def status():
    cached = cache_get("phi3:status", ttl=60)
    if cached is not None:
        return cached
    result = await get_status()
    cache_set("phi3:status", result, ttl=60)
    return result


@router.post("/validate-subject")
async def validate_subject_route(req: ValidateSubjectRequest):
    return await validate_subject(req.subject)


@router.post("/generate")
async def generate_quiz(
    req: GenerateRequest,
    _rl=Depends(rate_limit(10, 60, prefix="ai-gen")),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    topic = req.topic.strip()
    subtopic = req.subtopic.strip() or None
    count = req.count

    # "auto" -> let the learner memory pick the difficulty:
    # the RL state's current difficulty, nudged down if the rolling
    # accuracy says the user is struggling.
    difficulty = (req.difficulty or "").strip().lower()
    if difficulty == "auto":
        rl = (
            db.query(RLState)
            .filter(RLState.user_id == current_user.id)
            .first()
        )
        if rl and rl.current_difficulty in ("easy", "medium", "hard"):
            difficulty = rl.current_difficulty
            acc = rl.accuracy_window if rl.accuracy_window is not None else 0.5
            order = ["easy", "medium", "hard"]
            idx = order.index(difficulty)
            if acc < 0.40 and idx > 0:
                difficulty = order[idx - 1]
            elif acc >= 0.85 and idx < 2:
                difficulty = order[idx + 1]
        else:
            difficulty = "medium"
    elif difficulty not in ("easy", "medium", "hard"):
        difficulty = "medium"

    # Recent questions on this topic -> tell Grok not to repeat them
    recent = (
        db.query(Question.question_text)
        .filter(Question.topic == topic)
        .order_by(Question.id.desc())
        .limit(20)
        .all()
    )
    existing_texts = [r[0] for r in recent if r[0]]

    raw_questions, meta = await generate_questions_with_meta(
        topic=topic,
        subtopic=subtopic,
        difficulty=difficulty,
        count=count,
        existing_texts=existing_texts,
    )

    if not raw_questions:
        raise HTTPException(status_code=500, detail="Failed to generate questions")

    saved = []
    for idx, q in enumerate(raw_questions):
        is_ai = idx < meta["ai_count"]
        question = Question(
            topic=topic,
            subtopic=q.get("subtopic", subtopic),
            difficulty=difficulty,
            question_text=q["question_text"],
            options=q["options"],
            correct_answer=q["correct_answer"],
            explanation=q.get("explanation"),
            tags=q.get("tags", [topic.lower()]),
            estimated_time=q.get("estimated_time", 30),
            ai_generated=is_ai,
            model_used=meta["model"] if is_ai else "template-fallback",
        )
        db.add(question)
        db.flush()
        saved.append(question)

    session = GeneratedQuizSession(
        user_id=current_user.id,
        topic=topic,
        subtopic=subtopic,
        difficulty=difficulty,
        question_ids=[q.id for q in saved],
        current_index=0,
        score=0,
    )
    db.add(session)

    db.commit()

    return {
        "session_id": session.id,
        "topic": topic,
        "subtopic": subtopic,
        "difficulty": difficulty,
        "ai_source": meta["source"],
        "ai_error": meta["error"],
        "questions": [
            {
                "id": q.id,
                "topic": q.topic,
                "subtopic": q.subtopic,
                "difficulty": q.difficulty,
                "question_text": q.question_text,
                "options": q.options,
            }
            for q in saved
        ],
    }
