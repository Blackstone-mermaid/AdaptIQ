"""
Learning Platform routes:

  Study Rooms (subjects)
    -> Topic Rooms (sub-topics)
      -> Learning Resources (uploads)
      -> Generated Study Notes (RAG + LLM)
      -> Mixed-format Assessments
      -> RL events + adaptive revision plan

All routes are per-user, rate-limited where expensive, and every learning
interaction is recorded as an RLEvent so the RL/memory layer sees it.
"""

import io
import logging
import re
from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
)
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from database.db import get_db
from models.models import (
    User,
    StudyRoom,
    TopicRoom,
    LearningResource,
    LearningContent,
    RLEvent,
    TopicMastery,
    QuizAttempt,
)
from utils.auth_utils import get_current_user
from utils.rate_limit import rate_limit
from utils.cache import invalidate_user as cache_invalidate_user
from rl.memory import observe_learning_event
from rl.q_learning import calculate_spaced_repetition_days
import ai.rag as rag
import ai.grok_engine as grok

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["learning-platform"])

MAX_UPLOAD_BYTES = 15 * 1024 * 1024          # 15 MB per file
ALLOWED_EXT = {".txt", ".md", ".pdf", ".docx", ".pptx"}

VALID_ASSESSMENT_TYPES = set(grok.ASSESSMENT_TYPES)


# =============================================================================
# HELPERS
# =============================================================================

def _room_or_404(room_id: int, user_id: int, db: Session) -> StudyRoom:
    room = (
        db.query(StudyRoom)
        .filter(StudyRoom.id == room_id, StudyRoom.user_id == user_id)
        .first()
    )
    if not room:
        raise HTTPException(status_code=404, detail="Study room not found")
    return room


def _topic_or_404(topic_id: int, user_id: int, db: Session) -> TopicRoom:
    topic = (
        db.query(TopicRoom)
        .filter(TopicRoom.id == topic_id, TopicRoom.user_id == user_id)
        .first()
    )
    if not topic:
        raise HTTPException(status_code=404, detail="Topic room not found")
    return topic


def _log_event(
    db: Session,
    user_id: int,
    event_type: str,
    topic_room: Optional[TopicRoom] = None,
    payload: Optional[dict] = None,
    reward_hint: float = 0.0,
) -> RLEvent:
    ev = RLEvent(
        user_id=user_id,
        topic_room_id=topic_room.id if topic_room else None,
        topic=topic_room.name if topic_room else None,
        event_type=event_type,
        payload=payload or {},
        reward_hint=reward_hint,
    )
    db.add(ev)
    observe_learning_event(db, user_id, topic_room, event_type, payload or {})
    return ev


def _extract_text(filename: str, data: bytes) -> str:
    """Best-effort text extraction for txt/md/pdf/docx/pptx."""
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    if ext in (".txt", ".md"):
        return data.decode("utf-8", errors="replace")

    if ext == ".pdf":
        try:
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(data))
            return "\n\n".join(
                (p.extract_text() or "") for p in reader.pages
            )[:200_000]
        except Exception as e:
            raise HTTPException(400, f"Could not read PDF: {e}")

    if ext == ".docx":
        try:
            import docx
            doc = docx.Document(io.BytesIO(data))
            return "\n".join(p.text for p in doc.paragraphs)[:200_000]
        except Exception as e:
            raise HTTPException(400, f"Could not read DOCX: {e}")

    if ext == ".pptx":
        try:
            from pptx import Presentation
            prs = Presentation(io.BytesIO(data))
            lines = []
            for slide in prs.slides:
                for shape in slide.shapes:
                    if shape.has_text_frame:
                        lines.append(shape.text_frame.text)
            return "\n".join(lines)[:200_000]
        except Exception as e:
            raise HTTPException(400, f"Could not read PPTX: {e}")

    raise HTTPException(
        400, f"Unsupported file type '{ext}'. Use PDF, DOCX, PPTX, TXT or MD."
    )


def _mastery_for_topic(db: Session, user_id: int, topic_name: str) -> Optional[TopicMastery]:
    return (
        db.query(TopicMastery)
        .filter(TopicMastery.user_id == user_id, TopicMastery.topic == topic_name)
        .first()
    )


# =============================================================================
# SCHEMAS
# =============================================================================

class RoomCreate(BaseModel):
    name: str
    description: Optional[str] = None


class TopicCreate(BaseModel):
    name: str
    description: Optional[str] = None
    learning_goal: Optional[str] = None   # e.g. "interview prep", "exam"


class EventIn(BaseModel):
    event_type: str
    payload: Optional[dict] = {}
    seconds: Optional[float] = None        # for study_session events


class AssessmentRequest(BaseModel):
    count: int = 10
    difficulty: str = "adaptive"           # easy|medium|hard|adaptive
    types: Optional[List[str]] = None      # subset of ASSESSMENT_TYPES


class AssessmentAnswer(BaseModel):
    question_index: int
    selected: Optional[int] = None         # option index for mcq/truefalse
    text_answer: Optional[str] = None      # self-graded types
    time_taken: Optional[float] = None


class AssessmentSubmit(BaseModel):
    questions: List[dict]                  # echo back generated questions
    answers: List[AssessmentAnswer]


# =============================================================================
# STUDY ROOMS
# =============================================================================

@router.post("/rooms", status_code=201)
def create_room(
    body: RoomCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "Room name is required")
    if len(name) > 150:
        raise HTTPException(400, "Room name too long (max 150 chars)")

    room = StudyRoom(user_id=user.id, name=name, description=body.description)
    db.add(room)
    db.commit()
    db.refresh(room)
    cache_invalidate_user(user.id)
    return {"id": room.id, "name": room.name, "description": room.description}


@router.get("/rooms")
def list_rooms(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rooms = (
        db.query(StudyRoom)
        .filter(StudyRoom.user_id == user.id)
        .order_by(StudyRoom.created_at.desc())
        .all()
    )

    out = []
    for r in rooms:
        topic_count = db.query(func.count(TopicRoom.id)).filter(
            TopicRoom.study_room_id == r.id
        ).scalar() or 0

        # mastery rollup across topics in this room
        topic_names = [
            t[0] for t in db.query(TopicRoom.name).filter(
                TopicRoom.study_room_id == r.id
            ).all()
        ]
        mastery_rows = (
            db.query(TopicMastery.mastery_score)
            .filter(
                TopicMastery.user_id == user.id,
                TopicMastery.topic.in_(topic_names) if topic_names else False,
            )
            .all()
        )
        scores = [float(m[0]) for m in mastery_rows if m[0] is not None]
        out.append({
            "id": r.id,
            "name": r.name,
            "description": r.description,
            "topic_count": topic_count,
            "room_mastery": round(sum(scores) / len(scores), 1) if scores else 0.0,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        })

    return {"rooms": out}


@router.get("/rooms/{room_id}")
def get_room(
    room_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    room = _room_or_404(room_id, user.id, db)
    topics = (
        db.query(TopicRoom)
        .filter(TopicRoom.study_room_id == room.id)
        .order_by(TopicRoom.created_at.desc())
        .all()
    )

    topic_out = []
    for t in topics:
        m = _mastery_for_topic(db, user.id, t.name)
        last_attempt = (
            db.query(QuizAttempt)
            .filter(
                QuizAttempt.user_id == user.id,
                QuizAttempt.topic == t.name,
            )
            .order_by(QuizAttempt.created_at.desc())
            .first()
        )
        topic_out.append({
            "id": t.id,
            "name": t.name,
            "description": t.description,
            "learning_goal": t.learning_goal,
            "status": t.status,
            "mastery_score": float(m.mastery_score) if m else 0.0,
            "accuracy": float(m.accuracy) if m else 0.0,
            "attempts": int(m.attempts) if m else 0,
            "last_attempt_at": (
                last_attempt.created_at.isoformat() if last_attempt and last_attempt.created_at else None
            ),
            "created_at": t.created_at.isoformat() if t.created_at else None,
        })

    return {
        "id": room.id,
        "name": room.name,
        "description": room.description,
        "topics": topic_out,
    }


@router.delete("/rooms/{room_id}")
def delete_room(
    room_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    room = _room_or_404(room_id, user.id, db)
    db.delete(room)   # cascades topics -> resources/content/messages
    db.commit()
    cache_invalidate_user(user.id)
    return {"deleted": True}


# =============================================================================
# TOPIC ROOMS
# =============================================================================

@router.post("/rooms/{room_id}/topics", status_code=201)
def create_topic(
    room_id: int,
    body: TopicCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    room = _room_or_404(room_id, user.id, db)
    name = body.name.strip()
    if not name:
        raise HTTPException(400, "Topic name is required")

    topic = TopicRoom(
        user_id=user.id,
        study_room_id=room.id,
        name=name[:200],
        description=body.description,
        learning_goal=body.learning_goal,
    )
    db.add(topic)
    db.commit()
    db.refresh(topic)
    cache_invalidate_user(user.id)
    return {
        "id": topic.id,
        "name": topic.name,
        "status": topic.status,
        "study_room_id": room.id,
    }


@router.post("/topics/{topic_id}/resources")
async def upload_resource(
    topic_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _rl=Depends(rate_limit(20, 60, prefix="upload")),
):
    """Upload PDF/DOCX/PPTX/TXT/MD -> extract text into the RAG corpus."""
    topic = _topic_or_404(topic_id, user.id, db)

    filename = file.filename or "upload"
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED_EXT:
        raise HTTPException(
            400,
            f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXT))}",
        )

    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(400, "File too large (max 15 MB)")
    if not data:
        raise HTTPException(400, "Empty file")

    text = _extract_text(filename, data)
    if not text.strip():
        raise HTTPException(
            400, "No readable text found in this file (scanned images are not supported)."
        )

    res = LearningResource(
        topic_room_id=topic.id,
        filename=filename[:300],
        file_type=ext.lstrip("."),
        extracted_text=text,
        char_count=len(text),
    )
    db.add(res)
    rag.invalidate_index(topic.id)
    db.commit()

    _log_event(db, user.id, "resource_uploaded", topic,
               {"filename": filename, "chars": len(text)})
    db.commit()

    return {
        "id": res.id,
        "filename": res.filename,
        "chars": res.char_count,
        "status": "indexed",
    }


@router.delete("/topics/{topic_id}/resources/{resource_id}")
def delete_resource(
    topic_id: int,
    resource_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = _topic_or_404(topic_id, user.id, db)
    res = (
        db.query(LearningResource)
        .filter(LearningResource.id == resource_id,
                LearningResource.topic_room_id == topic.id)
        .first()
    )
    if not res:
        raise HTTPException(404, "Resource not found")
    db.delete(res)
    rag.invalidate_index(topic.id)
    db.commit()
    return {"deleted": True}


# =============================================================================
# NOTE GENERATION  (RAG + LLM -> structured study guide)
# =============================================================================

@router.post("/topics/{topic_id}/generate-notes")
def generate_notes(
    topic_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _rl=Depends(rate_limit(6, 60, prefix="gennotes")),
):
    """
    Generate the full structured study guide for a topic room.
    Synchronous: LLM call ~30-60s. Poll topic status via GET /topics/{id}.
    """
    topic = _topic_or_404(topic_id, user.id, db)

    # corpus: uploaded resources + any existing notes
    context = rag.corpus_text(db, topic.id, max_chars=14000)

    has_context = bool(context.strip())
    if not has_context and not topic.description:
        raise HTTPException(
            400,
            "Add a topic description or upload a resource first so the AI "
            "has something to work with.",
        )

    if not has_context:
        context = f"Topic description: {topic.description}"

    topic.status = "processing"
    db.commit()

    notes, meta = _run_async(grok.generate_study_notes(
        topic=topic.name,
        goal=topic.learning_goal or topic.description,
        context_text=context,
    ))

    if not notes:
        topic.status = "ready" if topic.content_sections else "created"
        db.commit()
        raise HTTPException(
            502,
            f"AI note generation failed: {meta.get('error') or 'unknown error'}. "
            "Check your API key / provider status at /api/phi3/status.",
        )

    # wipe previous generated sections, keep uploads untouched
    db.query(LearningContent).filter(
        LearningContent.topic_room_id == topic.id
    ).delete()

    titles = {
        "concept": "Concept Explanation",
        "intermediate": "Intermediate Understanding",
        "advanced": "Advanced Concepts",
        "definitions": "Important Definitions",
        "formulas": "Key Formulas",
        "cheatsheet": "Cheat Sheet",
        "mindmap": "Mind Map",
        "examples": "Real-Life Examples",
        "mistakes": "Common Mistakes",
        "interview": "Interview Questions",
        "summary": "Summary Notes",
    }
    for section, body in notes.items():
        db.add(LearningContent(
            topic_room_id=topic.id,
            section=section,
            title=titles.get(section, section.replace("_", " ").title()),
            body=body,
        ))

    topic.status = "ready"
    db.commit()
    rag.invalidate_index(topic.id)

    _log_event(db, user.id, "notes_generated", topic,
               {"sections": len(notes), "model": meta.get("model")})
    db.commit()

    return {
        "status": "ready",
        "sections": len(notes),
        "model": meta.get("model"),
    }


def _run_async(coro):
    """Run an async coroutine from sync FastAPI endpoint safely."""
    import asyncio
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = None
    if loop and loop.is_running():
        # shouldn't happen inside def endpoint, but be safe
        import concurrent.futures
        with concurrent.futures.ThreadPoolExecutor() as pool:
            return pool.submit(asyncio.run, coro).result()
    return asyncio.run(coro)


# =============================================================================
# TOPIC DETAIL + LEARNING LOOP
# =============================================================================

@router.get("/topics/{topic_id}")
def get_topic(
    topic_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = _topic_or_404(topic_id, user.id, db)

    resources = (
        db.query(LearningResource)
        .filter(LearningResource.topic_room_id == topic.id)
        .order_by(LearningResource.created_at)
        .all()
    )
    content = (
        db.query(LearningContent)
        .filter(LearningContent.topic_room_id == topic.id)
        .order_by(LearningContent.id)
        .all()
    )
    mastery = _mastery_for_topic(db, user.id, topic.name)

    # revision state: last revision event + spaced repetition due date
    last_revision = (
        db.query(RLEvent)
        .filter(
            RLEvent.user_id == user.id,
            RLEvent.topic_room_id == topic.id,
            RLEvent.event_type == "mark_revised",
        )
        .order_by(RLEvent.created_at.desc())
        .first()
    )

    next_review_days = None
    revision_due = None
    if mastery:
        next_review_days = calculate_spaced_repetition_days(
            float(mastery.mastery_score or 0),
            float(mastery.retention_score or 0),
        )
        if last_revision and last_revision.created_at:
            due = last_revision.created_at + timedelta(days=next_review_days)
            revision_due = due.isoformat()
        elif mastery.attempts and mastery.attempts > 0:
            revision_due = "due"   # never revised -> due now

    return {
        "id": topic.id,
        "name": topic.name,
        "description": topic.description,
        "learning_goal": topic.learning_goal,
        "status": topic.status,
        "study_room_id": topic.study_room_id,
        "resources": [
            {
                "id": r.id,
                "filename": r.filename,
                "file_type": r.file_type,
                "chars": r.char_count,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in resources
        ],
        "content": [
            {"id": c.id, "section": c.section, "title": c.title, "body": c.body}
            for c in content
        ],
        "mastery": {
            "score": float(mastery.mastery_score) if mastery else 0.0,
            "accuracy": float(mastery.accuracy) if mastery else 0.0,
            "attempts": int(mastery.attempts) if mastery else 0,
            "correct": int(mastery.correct) if mastery else 0,
            "retention": float(mastery.retention_score) if mastery else 100.0,
            "next_review_days": next_review_days,
            "revision_due": revision_due,
        },
        "created_at": topic.created_at.isoformat() if topic.created_at else None,
    }


@router.delete("/topics/{topic_id}")
def delete_topic(
    topic_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = _topic_or_404(topic_id, user.id, db)
    rag.invalidate_index(topic.id)
    db.delete(topic)
    db.commit()
    cache_invalidate_user(user.id)
    return {"deleted": True}


# =============================================================================
# ASSESSMENTS (Test Yourself)
# =============================================================================

def _performance_hint(db: Session, user: User, topic: TopicRoom) -> str:
    m = _mastery_for_topic(db, user.id, topic.name)
    if not m or not m.attempts:
        return "No prior attempts on this topic yet - start with a balanced mix."
    acc = float(m.accuracy or 0)
    parts = [f"prior accuracy {acc:.0f}% over {m.attempts} attempts"]
    if acc < 50:
        parts.append("struggling - favour easy/medium and include more explanations")
    elif acc < 75:
        parts.append("moderate - include medium and some hard questions")
    else:
        parts.append("strong - include hard and interview-level questions")
    return "; ".join(parts) + "."


@router.post("/topics/{topic_id}/assessments")
def create_assessment(
    topic_id: int,
    body: AssessmentRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _rl=Depends(rate_limit(6, 60, prefix="assess")),
):
    """Generate a mixed-format assessment grounded in the topic's RAG corpus."""
    topic = _topic_or_404(topic_id, user.id, db)

    count = max(3, min(int(body.count or 10), 20))
    difficulty = (body.difficulty or "adaptive").lower()
    if difficulty not in ("easy", "medium", "hard", "adaptive"):
        difficulty = "adaptive"

    types = body.types or list(grok.ASSESSMENT_TYPES)
    types = [t for t in types if t in VALID_ASSESSMENT_TYPES]
    if not types:
        raise HTTPException(400, f"Invalid types. Allowed: {sorted(VALID_ASSESSMENT_TYPES)}")

    context = rag.corpus_text(db, topic.id, max_chars=12000)
    hint = _performance_hint(db, user, topic)

    questions, meta = _run_async(grok.generate_assessment(
        topic=topic.name,
        difficulty=difficulty,
        count=count,
        context_text=context,
        performance_hint=hint,
        allowed_types=types,
    ))

    if not questions:
        raise HTTPException(
            502,
            f"Assessment generation failed: {meta.get('error') or 'unknown error'}",
        )

    _log_event(db, user.id, "assessment_generated", topic,
               {"count": len(questions), "difficulty": difficulty,
                "types": sorted({q['type'] for q in questions})})
    db.commit()

    return {
        "topic_id": topic.id,
        "topic": topic.name,
        "difficulty": difficulty,
        "questions": questions,
        "model": meta.get("model"),
    }


@router.post("/topics/{topic_id}/assessments/submit")
def submit_assessment(
    topic_id: int,
    body: AssessmentSubmit,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Grade an assessment. mcq/truefalse auto-graded; other types self-graded
    (marked correct only if the user flags them — we store model answers for
    review). Updates TopicMastery + RL memory.
    """
    topic = _topic_or_404(topic_id, user.id, db)

    questions = body.questions or []
    answers = {a.question_index: a for a in body.answers}
    if not questions:
        raise HTTPException(400, "No questions to grade")

    results = []
    correct = 0
    gradable = 0
    total_time = 0.0

    for i, q in enumerate(questions):
        ans = answers.get(i)
        qtype = q.get("type", "mcq")

        if qtype in ("mcq", "truefalse"):
            gradable += 1
            right = (
                ans is not None
                and ans.selected is not None
                and int(ans.selected) == int(q.get("correct_answer", -1))
            )
            if right:
                correct += 1
            results.append({
                "index": i, "type": qtype,
                "correct": right,
                "auto_graded": True,
            })
        else:
            # self-graded: we surface the model answer; user reviews after
            results.append({
                "index": i, "type": qtype,
                "correct": None,
                "auto_graded": False,
                "model_answer": q.get("model_answer", ""),
                "explanation": q.get("explanation", ""),
                "user_answer": (ans.text_answer if ans else "") or "",
            })

        if ans and ans.time_taken:
            total_time += float(ans.time_taken)

    accuracy = round(100.0 * correct / gradable, 1) if gradable else None

    # ---- mastery update (same TopicMastery pipeline as quizzes) ----
    mastery = _mastery_for_topic(db, user.id, topic.name)
    if mastery is None:
        mastery = TopicMastery(
            user_id=user.id, topic=topic.name,
            mastery_score=0.0, accuracy=0.0,
            attempts=0, correct=0,
            retention_score=100.0, streak=0,
        )
        db.add(mastery)
        db.flush()

    if gradable:
        mastery.attempts = (mastery.attempts or 0) + gradable
        mastery.correct = (mastery.correct or 0) + correct
        # EMA-style accuracy + mastery nudges
        new_acc = 100.0 * correct / gradable
        mastery.accuracy = round(
            0.6 * float(mastery.accuracy or 0) + 0.4 * new_acc, 1
        )
        delta = (new_acc - 50.0) / 100.0   # -0.5 .. +0.5
        mastery.mastery_score = round(
            max(0.0, min(100.0,
                float(mastery.mastery_score or 0) + delta * 12.0)), 1
        )
        # forgetting-pattern signal: low score after prior mastery -> decay
        if float(mastery.mastery_score or 0) > 70 and new_acc < 50:
            mastery.retention_score = round(
                max(0.0, float(mastery.retention_score or 100) - 8), 1
            )
        else:
            mastery.retention_score = round(
                min(100.0, float(mastery.retention_score or 100) + 1.5), 1
            )

    # ---- RL event ----
    _log_event(
        db, user.id, "assessment_attempt", topic,
        {
            "gradable": gradable,
            "correct": correct,
            "accuracy": accuracy,
            "total_questions": len(questions),
            "time_taken": round(total_time, 1),
            "types": sorted({q.get("type") for q in questions}),
        },
        reward_hint=(accuracy or 0) / 100.0,
    )

    db.commit()
    cache_invalidate_user(user.id)

    return {
        "topic_id": topic.id,
        "topic": topic.name,
        "gradable": gradable,
        "correct": correct,
        "accuracy": accuracy,
        "total_time": round(total_time, 1),
        "results": results,
        "mastery": {
            "score": float(mastery.mastery_score),
            "accuracy": float(mastery.accuracy),
            "attempts": int(mastery.attempts),
        },
    }


# =============================================================================
# RL EVENTS + ADAPTIVE REVISION
# =============================================================================

@router.post("/topics/{topic_id}/events", status_code=201)
def log_topic_event(
    topic_id: int,
    body: EventIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Record a learning event: read_notes, mark_revised, study_session,
    content_reopened, hint_requested, weak_area_flagged, ...
    """
    topic = _topic_or_404(topic_id, user.id, db)
    etype = (body.event_type or "").strip().lower()
    if not etype or len(etype) > 40:
        raise HTTPException(400, "Invalid event_type")

    payload = dict(body.payload or {})
    if body.seconds is not None:
        payload["seconds"] = float(body.seconds)

    reward = 0.0
    if etype == "mark_revised":
        reward = 0.05
    elif etype == "content_reopened":
        reward = -0.03   # forgetting signal
    elif etype == "study_session" and (body.seconds or 0) > 0:
        reward = min(0.1, (body.seconds or 0) / 3600.0)

    _log_event(db, user.id, etype, topic, payload, reward_hint=reward)
    db.commit()
    return {"logged": True, "event_type": etype}


@router.get("/topics/{topic_id}/events")
def list_topic_events(
    topic_id: int,
    limit: int = 50,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = _topic_or_404(topic_id, user.id, db)
    events = (
        db.query(RLEvent)
        .filter(RLEvent.topic_room_id == topic.id, RLEvent.user_id == user.id)
        .order_by(RLEvent.created_at.desc())
        .limit(min(limit, 200))
        .all()
    )
    return {
        "events": [
            {
                "id": e.id,
                "event_type": e.event_type,
                "payload": e.payload,
                "reward_hint": e.reward_hint,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in events
        ]
    }


@router.get("/topics/{topic_id}/revision-plan")
def revision_plan(
    topic_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Adaptive revision engine: decides WHAT / WHEN / HOW MUCH / HOW HARD
    to revise using mastery + spaced repetition + forgetting signals.
    """
    topic = _topic_or_404(topic_id, user.id, db)
    m = _mastery_for_topic(db, user.id, topic.name)

    mastery_score = float(m.mastery_score or 0) if m else 0.0
    retention = float(m.retention_score or 100) if m else 100.0
    attempts = int(m.attempts or 0) if m else 0

    # --- forgetting signal: reopened content + failed assessments recently ---
    reopen_count = db.query(func.count(RLEvent.id)).filter(
        RLEvent.user_id == user.id,
        RLEvent.topic_room_id == topic.id,
        RLEvent.event_type == "content_reopened",
    ).scalar() or 0

    last_assess = (
        db.query(RLEvent)
        .filter(
            RLEvent.user_id == user.id,
            RLEvent.topic_room_id == topic.id,
            RLEvent.event_type == "assessment_attempt",
        )
        .order_by(RLEvent.created_at.desc())
        .first()
    )
    last_accuracy = (last_assess.payload or {}).get("accuracy") if last_assess else None

    # --- schedule (spaced repetition) ---
    interval_days = calculate_spaced_repetition_days(mastery_score, retention)

    last_revision = (
        db.query(RLEvent)
        .filter(
            RLEvent.user_id == user.id,
            RLEvent.topic_room_id == topic.id,
            RLEvent.event_type == "mark_revised",
        )
        .order_by(RLEvent.created_at.desc())
        .first()
    )
    if last_revision and last_revision.created_at:
        due_at = last_revision.created_at + timedelta(days=interval_days)
        overdue_days = max(0, (datetime.utcnow() - due_at.replace(tzinfo=None)).days)
    else:
        overdue_days = interval_days if attempts else 0

    # --- what to revise ---
    weak_sections = []
    if m and attempts:
        acc = float(m.accuracy or 0)
        if acc < 50:
            weak_sections = ["concept", "cheatsheet", "mistakes", "summary"]
        elif acc < 75:
            weak_sections = ["intermediate", "examples", "interview"]
        else:
            weak_sections = ["advanced", "interview", "summary"]
    else:
        weak_sections = ["concept", "definitions", "examples", "summary"]

    # reopen penalty increases how much + how hard
    intensity = "light"
    if overdue_days > interval_days or reopen_count >= 3 or (last_accuracy is not None and last_accuracy < 50):
        intensity = "intensive"
    elif overdue_days > 0 or reopen_count >= 1 or (last_accuracy is not None and last_accuracy < 75):
        intensity = "moderate"

    difficulty_map = {"light": "easy", "moderate": "medium", "intensive": "hard"}
    duration_map = {"light": "10-15 min", "moderate": "20-30 min", "intensive": "30-45 min"}

    return {
        "topic": topic.name,
        "mastery": mastery_score,
        "retention": retention,
        "attempts": attempts,
        "recommendation": {
            "what": weak_sections,
            "when": "now" if overdue_days > 0 else f"in {interval_days} days",
            "overdue_days": overdue_days,
            "how_much": duration_map[intensity],
            "how_difficult": difficulty_map[intensity],
            "intensity": intensity,
            "reopen_count": reopen_count,
            "reason": (
                f"mastery {mastery_score:.0f}%, retention {retention:.0f}%, "
                f"{reopen_count} reopens, last accuracy {last_accuracy}%"
            ),
        },
    }


# =============================================================================
# ANALYTICS: subject / topic / concept rollup for one user
# =============================================================================

@router.get("/analytics/learning")
def learning_analytics(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Three-level analytics: subject -> topic -> recent performance."""
    rooms = (
        db.query(StudyRoom)
        .filter(StudyRoom.user_id == user.id)
        .order_by(StudyRoom.created_at)
        .all()
    )

    subjects = []
    total_events = db.query(func.count(RLEvent.id)).filter(
        RLEvent.user_id == user.id
    ).scalar() or 0
    total_time = db.query(func.coalesce(func.sum(RLEvent.payload["seconds"].as_float()), 0.0)).filter(
        RLEvent.user_id == user.id,
        RLEvent.event_type == "study_session",
    ).scalar() or 0.0

    for r in rooms:
        topics = (
            db.query(TopicRoom)
            .filter(TopicRoom.study_room_id == r.id)
            .all()
        )
        topic_rows = []
        scores = []
        for t in topics:
            m = _mastery_for_topic(db, user.id, t.name)
            score = float(m.mastery_score) if m else 0.0
            scores.append(score)
            topic_rows.append({
                "id": t.id,
                "name": t.name,
                "mastery": score,
                "accuracy": float(m.accuracy) if m else 0.0,
                "attempts": int(m.attempts) if m else 0,
                "status": t.status,
            })

        # study time per topic in this room
        room_topic_ids = [t.id for t in topics]
        time_row = (
            db.query(func.coalesce(func.sum(RLEvent.payload["seconds"].as_float()), 0.0))
            .filter(
                RLEvent.user_id == user.id,
                RLEvent.topic_room_id.in_(room_topic_ids) if room_topic_ids else False,
                RLEvent.event_type == "study_session",
            )
            .scalar() or 0.0
        )

        subjects.append({
            "id": r.id,
            "name": r.name,
            "mastery": round(sum(scores) / len(scores), 1) if scores else 0.0,
            "topics": topic_rows,
            "study_seconds": round(float(time_row), 1),
        })

    return {
        "subjects": subjects,
        "totals": {
            "subjects": len(subjects),
            "topics": sum(len(s["topics"]) for s in subjects),
            "rl_events": total_events,
            "study_seconds": round(float(total_time), 1),
        },
    }
