"""
AI Tutor - per-topic-room chat agent.

Grounded in:
  * the topic's RAG corpus (uploaded resources + generated notes)
  * the student's memory profile (short + long term)
  * mastery / RL outputs for that topic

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
    UserRLParams,
)
from utils.auth_utils import get_current_user
from utils.rate_limit import rate_limit
import ai.rag as rag
import ai.grok_engine as grok
from rl.memory import get_session_memory, get_longterm_memory, memory_summary

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["ai-tutor"])

TUTOR_MODES = {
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
    mode: str = "doubt"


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
    row = db.query(UserRLParams).filter(UserRLParams.user_id == user_id).first()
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

    return f"""You are an expert AI Tutor for the topic "{topic.name}"
{f'(learning goal: {topic.learning_goal})' if topic.learning_goal else ''}
{f'(topic description: {topic.description[:300]})' if topic.description else ''}

MODE: {mode_instruction}
{mastery_line}
{memory_brief}
{context}{hist}

Answer the student's latest message. Be concise, accurate, and pedagogical.
If the reference material doesn't cover it, say so briefly and answer from
general knowledge. Use markdown formatting."""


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
    _rl=Depends(rate_limit(30, 60, prefix="tutor")),
):
    topic = _topic_or_404(topic_id, user.id, db)
    message = (body.message or "").strip()
    if not message:
        raise HTTPException(400, "Message is required")
    if len(message) > 4000:
        raise HTTPException(400, "Message too long (max 4000 chars)")

    mode = (body.mode or "doubt").lower()
    if mode not in TUTOR_MODES:
        mode = "doubt"

    # persist user message
    db.add(TutorMessage(topic_room_id=topic.id, user_id=user.id,
                        role="user", content=message))
    db.commit()

    # context assembly
    chunks = rag.retrieve(db, topic.id, message, k=4)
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

    prompt = _build_tutor_prompt(topic, mode, history, chunks, mastery, mem_brief)

    reply, meta = await grok.chat_completion(
        [{"role": "user", "content": prompt}],
        temperature=0.4,
    )

    if not reply:
        reply = (
            "Sorry, the AI tutor is temporarily unavailable "
            f"({meta.get('error') or 'unknown error'}). Please try again."
        )

    db.add(TutorMessage(topic_room_id=topic.id, user_id=user.id,
                        role="assistant", content=reply))
    db.commit()

    # RL event: tutor usage feeds engagement memory
    try:
        from models.models import RLEvent
        db.add(RLEvent(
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
        "model": meta.get("model"),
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
