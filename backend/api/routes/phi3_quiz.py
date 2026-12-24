"""
AI quiz generation routes (Grok / xAI).

URL prefix stays /api/phi3 so the existing frontend keeps working.
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ai.grok_engine import _fallback_questions
from ai.llm import get_provider, get_status, LLMProviderError
from ai.prompts import render_prompt
from ai.schemas import GeneratedQuestionSet
import ai.grok_engine as legacy_ai
from ai.observability import RequestTracker
from database.db import get_db
from models.models import Question, GeneratedQuizSession, User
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
    return await legacy_ai.validate_subject(req.subject)


@router.post("/generate")
async def generate_quiz(
    req: GenerateRequest,
    _throttle=Depends(rate_limit(10, 60, prefix="ai-gen")),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    topic = req.topic.strip()
    subtopic = req.subtopic.strip() or None
    count = req.count

    difficulty = (req.difficulty or "").strip().lower()
    if difficulty not in ("easy", "medium", "hard"):
        difficulty = "medium"

    prompt_template, prompt = render_prompt(
        "quiz_generation",
        count=count,
        topic=topic,
        subtopic=f" ({subtopic})" if subtopic else "",
        difficulty=difficulty,
        existing_questions="",
    )
    tracker = RequestTracker(
        db,
        user_id=current_user.id,
        feature="quiz_generation",
        prompt_version=prompt_template.version,
    )

    # Recent questions on this topic -> tell Grok not to repeat them
    with tracker.phase("retrieval"):
        recent = (
            db.query(Question.question_text)
            .filter(Question.topic == topic)
            .order_by(Question.id.desc())
            .limit(20)
            .all()
        )
    existing_texts = [r[0] for r in recent if r[0]]
    prompt_template, prompt = render_prompt(
        "quiz_generation",
        count=count,
        topic=topic,
        subtopic=f" ({subtopic})" if subtopic else "",
        difficulty=difficulty,
        existing_questions=", ".join(existing_texts[:20]) or "None",
    )

    error = None
    try:
        provider = get_provider()
        tracker.trace.provider = provider.get_model_info().get("provider")
        tracker.trace.model = provider.get_model_info().get("model")
        with tracker.phase("generation"):
            generated, llm_meta = await provider.generate_structured(
                [
                    {"role": "system", "content": prompt_template.system},
                    {"role": "user", "content": prompt},
                ],
                GeneratedQuestionSet,
                prompt_version=prompt_template.version,
            )
        raw_questions = [q.model_dump() for q in generated.questions]
        meta = {
            "source": "ai",
            "ai_count": len(raw_questions),
            "fallback_count": 0,
            "model": llm_meta.model,
            "error": None,
            "prompt_version": prompt_template.version,
            "usage": llm_meta.usage,
        }
        tracker.finish(
            validation_status="valid",
            input_tokens=(llm_meta.usage or {}).get("prompt_tokens"),
            output_tokens=(llm_meta.usage or {}).get("completion_tokens"),
        )
    except (LLMProviderError, ValueError) as exc:
        error = str(exc)
        raw_questions = _fallback_questions(topic, subtopic, difficulty, count)
        meta = {
            "source": "fallback",
            "ai_count": 0,
            "fallback_count": len(raw_questions),
            "model": get_provider().get_model_info().get("model"),
            "error": error,
            "prompt_version": prompt_template.version,
        }
        tracker.finish(validation_status="invalid", error_category=exc.__class__.__name__)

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
            skill_mapping_status=q.get("skill_mapping_status", "pending_review"),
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
