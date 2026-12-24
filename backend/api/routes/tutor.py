"""
AI Tutor - per-topic-room chat agent.

Grounded in:
  * the topic's RAG corpus (uploaded resources + generated notes)
  * the student's memory profile (short + long term)
  * mastery and learner context for that topic

Modes: explain | doubt | hint | revision | oral | mock_interview | examples
"""

import logging
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database.db import get_db
from models.models import (
    User,
    TopicRoom,
    TutorMessage,
    TopicMastery,
    LearnerMemory,
)
from utils.auth_utils import get_current_user
from utils.rate_limit import rate_limit
import ai.rag as rag
from ai.observability import RequestTracker
from ai.llm import get_provider, LLMProviderError
from ai.prompts import render_prompt
from ai.schemas import TutorResponse
from learning.memory import get_session_memory, get_longterm_memory, memory_summary
from learning.tutor_context import (
    ConversationContext,
    LearnerContext,
    DocumentContext,
    assemble_tutor_context,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["ai-tutor"])

TUTOR_MODES = {
    "teacher": "Explain concepts clearly at the learner's level.",
    "practice": "Guide the learner through questions without immediately giving the answer.",
    "socratic": "Encourage the learner to reason through focused questions.",
    "revision": "Summarize and reinforce known material.",
    "explain": "Explain the concept clearly at the student's level.",
    "doubt": "Answer the student's specific doubt precisely.",
    "hint": "Give a HINT only - do NOT reveal the full answer.",
    "revision": "Run a quick oral revision: ask 3-5 rapid questions, one at a time.",
    "oral": "Conduct an oral revision session: quiz the student verbally, adapt to their answers.",
    "mock_interview": "Run a mock interview: ask interview-style questions one at a time, then give feedback.",
    "examples": "Give concrete real-life / coding examples to build intuition.",
    "next": "Recommend what the student should study next and why.",
}

MAX_HISTORY = 20


class ChatIn(BaseModel):
    message: str
    mode: str = "teacher"


def _topic_or_404(topic_id: int, user_id: int, db: Session) -> TopicRoom:
    t = (
        db.query(TopicRoom)
        .filter(TopicRoom.id == topic_id, TopicRoom.user_id == user_id)
        .first()
    )
    if not t:
        raise HTTPException(404, "Topic room not found")
    return t


def _memory_brief(db: Session, user_id: int) -> str:
    row = db.query(LearnerMemory).filter(LearnerMemory.user_id == user_id).first()
    if not row:
        return ""
    summ = memory_summary(row.stats)
    sess, long_sum = summ["session"], summ["longterm"]
    long_raw = get_longterm_memory(row.stats)
    weak = ", ".join(summ.get("weak_topics") or []) or "none recorded"
    strong = ", ".join(summ.get("strong_topics") or []) or "none recorded"
    return (
        f"Student memory - session: {sess['questions']} answers, "
        f"accuracy {sess['accuracy']}, frustration {sess['state']}; "
        f"long-term: learning_rate {long_sum['learning_rate']}, "
        f"hint_rate {long_sum['hint_rate']}, mastery_growth {long_sum['mastery_growth']}, "
        f"study_seconds {float(long_raw.get('study_seconds_total', 0) or 0):.0f}, "
        f"revisions {int(long_raw.get('revisions_total', 0) or 0)}; "
        f"weak topics: {weak}; strong topics: {strong}."
    )


def _build_tutor_prompt(
    topic: TopicRoom,
    mode: str,
    message: str,
    history: List[TutorMessage],
    rag_chunks: List[dict],
    mastery, memory_brief: str,
) -> str:
    mode_instruction = TUTOR_MODES.get(mode, TUTOR_MODES["doubt"])

    context = ""
    if rag_chunks:
        context = "\n\nREFERENCE MATERIAL (ground your answer in this):\n" + "\n---\n".join(
            f"[{c['source']}]\n{c['text'][:1200]}" for c in rag_chunks
        )

    mastery_line = ""
    if mastery:
        mastery_line = (
            f"\nStudent mastery on '{topic.name}': "
            f"score {float(mastery.mastery_score or 0):.0f}%, "
            f"accuracy {float(mastery.accuracy or 0):.0f}%, "
            f"{int(mastery.attempts or 0)} attempts."
        )

    hist = ""
    if history:
        hist = "\n\nCONVERSATION SO FAR:\n" + "\n".join(
            f"{'Student' if m.role == 'user' else 'Tutor'}: {m.content[:500]}"
            for m in history[-10:]
        )

    prompt_template, prompt = render_prompt(
        "tutor",
        topic=topic.name,
        mode=f"{mode_instruction}{mastery_line}",
        context=memory_brief,
        reference_material=context,
        history=hist,
        message=message,
    )
    return prompt_template.system + "\n" + prompt


@router.get("/topics/{topic_id}/tutor/history")
def tutor_history(
    topic_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = _topic_or_404(topic_id, user.id, db)
    msgs = (
        db.query(TutorMessage)
        .filter(TutorMessage.topic_room_id == topic.id,
                TutorMessage.user_id == user.id)
        .order_by(TutorMessage.id.desc())
        .limit(MAX_HISTORY)
        .all()
    )
    msgs.reverse()
    return {
        "messages": [
            {"id": m.id, "role": m.role, "content": m.content,
             "created_at": m.created_at.isoformat() if m.created_at else None}
            for m in msgs
        ]
    }


@router.post("/topics/{topic_id}/tutor/chat")
async def tutor_chat(
    topic_id: int,
    body: ChatIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _throttle=Depends(rate_limit(30, 60, prefix="tutor")),
):
    topic = _topic_or_404(topic_id, user.id, db)
    message = (body.message or "").strip()
    if not message:
        raise HTTPException(400, "Message is required")
    if len(message) > 4000:
        raise HTTPException(400, "Message too long (max 4000 chars)")

    mode = (body.mode or "teacher").lower()
    if mode not in TUTOR_MODES:
        mode = "teacher"

    # persist user message
    db.add(TutorMessage(topic_room_id=topic.id, user_id=user.id,
                        role="user", content=message))
    db.commit()

    prompt_template = __import__("ai.prompts", fromlist=["get_prompt"]).get_prompt("tutor")
    tracker = RequestTracker(
        db,
        user_id=user.id,
        feature="tutor",
        prompt_version=prompt_template.version,
    )

    # context assembly
    with tracker.phase("retrieval"):
        chunks = rag.retrieve(db, topic.id, message, k=4, method="hybrid", user_id=user.id)
    mastery = (
        db.query(TopicMastery)
        .filter(TopicMastery.user_id == user.id,
                TopicMastery.topic == topic.name)
        .first()
    )
    mem_brief = _memory_brief(db, user.id)

    history = (
        db.query(TutorMessage)
        .filter(TutorMessage.topic_room_id == topic.id,
                TutorMessage.user_id == user.id)
        .order_by(TutorMessage.id.desc())
        .limit(MAX_HISTORY)
        .all()
    )
    history.reverse()

    learner_mastery = {}
    strong = []
    weak = []
    from models.models import LearnerSkillMastery, Skill, QuizAttempt
    skill_rows = (
        db.query(LearnerSkillMastery, Skill)
        .join(Skill, Skill.id == LearnerSkillMastery.skill_id)
        .filter(LearnerSkillMastery.user_id == user.id)
        .all()
    )
    for row, skill in skill_rows:
        learner_mastery[skill.name] = row.mastery_probability
        if row.mastery_probability >= 0.75:
            strong.append(skill.name)
        if row.mastery_probability < 0.50:
            weak.append(skill.name)
    mistakes = [
        row.topic or ""
        for row in db.query(QuizAttempt).filter(
            QuizAttempt.user_id == user.id,
            QuizAttempt.is_correct == False,
        ).order_by(QuizAttempt.created_at.desc()).limit(5).all()
    ]
    conversation = ConversationContext(
        recent_messages=[
            {"role": m.role, "content": m.content}
            for m in history[-6:]
        ],
        objective=message[:300],
        summary=mem_brief[:1200],
    )
    learner = LearnerContext(
        strong_skills=strong,
        weak_skills=weak,
        mastery=learner_mastery,
        recent_mistakes=mistakes,
        goals=[goal for goal in (user.learning_goal or "").split(",") if goal],
        revision_history=[],
    )
    documents = DocumentContext(passages=[
        {
            "source": c.get("source", ""),
            "title": c.get("source", ""),
            "location": c.get("section") or c.get("metadata", {}),
            "text": c.get("text", ""),
        }
        for c in chunks
    ])
    prompt = assemble_tutor_context(conversation, learner, documents, mode)

    try:
        provider = get_provider()
        tracker.trace.provider = provider.get_model_info().get("provider")
        tracker.trace.model = provider.get_model_info().get("model")
        with tracker.phase("generation"):
            tutor_response, meta = await provider.generate_structured(
                [
                    {"role": "system", "content": prompt_template.system},
                    {"role": "user", "content": prompt},
                ],
                TutorResponse,
                prompt_version=prompt_template.version,
            )
        reply = tutor_response.answer
        usage = meta.usage or {}
        tracker.finish(
            validation_status="valid",
            input_tokens=usage.get("prompt_tokens"),
            output_tokens=usage.get("completion_tokens"),
        )
    except LLMProviderError as exc:
        reply = f"Sorry, the AI tutor is temporarily unavailable ({exc}). Please try again."
        meta = {"error": str(exc)}
        tracker.finish(validation_status="invalid", error_category=exc.__class__.__name__)

    db.add(TutorMessage(topic_room_id=topic.id, user_id=user.id,
                        role="assistant", content=reply))
    db.commit()

    # Learning event: tutor usage feeds engagement memory
    try:
        from models.models import LearningEvent
        db.add(LearningEvent(
            user_id=user.id, topic_room_id=topic.id, topic=topic.name,
            event_type="tutor_question",
            payload={"mode": mode, "question": message[:200]},
        ))
        db.commit()
    except Exception:
        pass

    return {
        "reply": reply,
        "mode": mode,
        "sources": [c["source"] for c in chunks],
        "teaching_modes": ["teacher", "revision", "practice", "socratic"],
        "model": getattr(meta, "model", meta.get("model") if isinstance(meta, dict) else None),
        "prompt_version": prompt_template.version,
    }


@router.delete("/topics/{topic_id}/tutor/history")
def clear_tutor_history(
    topic_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = _topic_or_404(topic_id, user.id, db)
    db.query(TutorMessage).filter(
        TutorMessage.topic_room_id == topic.id,
        TutorMessage.user_id == user.id,
    ).delete()
    db.commit()
    return {"cleared": True}
