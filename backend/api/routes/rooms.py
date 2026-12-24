"""
Learning Platform routes:

  Study Rooms (subjects)
    -> Topic Rooms (sub-topics)
      -> Learning Resources (uploads)
      -> Generated Study Notes (RAG + LLM)
      -> Mixed-format Assessments
      -> learning events + revision plan

All routes are per-user, rate-limited where expensive, and every learning
interaction is recorded as a LearningEvent for learner memory.
"""

import io
import logging
import re
from datetime import datetime, timedelta
from typing import Dict, List, Optional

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
    NoteVersion,
    AssessmentAttempt,
    LearningEvent,
    TopicMastery,
    QuizAttempt,
)
from utils.auth_utils import get_current_user
from utils.rate_limit import rate_limit
from utils.cache import invalidate_user as cache_invalidate_user
from learning.memory import observe_learning_event
from learning.spaced_repetition import calculate_spaced_repetition_days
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
) -> LearningEvent:
    ev = LearningEvent(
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


def _topic_subject(db: Session, topic: TopicRoom) -> str:
    room = db.query(StudyRoom).filter(StudyRoom.id == topic.study_room_id).first()
    if room and room.subject:
        return room.subject
    return room.name if room else ""


def _notes_context(db: Session, topic: TopicRoom, max_chars: int = 14000) -> str:
    """
    Grounding text for generation: prefer the LAST SAVED note version
    (stable reference), then uploaded resources via RAG.
    """
    saved = (
        db.query(NoteVersion)
        .filter(NoteVersion.topic_room_id == topic.id)
        .order_by(NoteVersion.version.desc())
        .first()
    )
    parts = []
    if saved and saved.sections:
        for sec in saved.sections:
            head = sec.get("title") or sec.get("section") or "section"
            parts.append(f"[{head}]\n{sec.get('body', '')}")
    rag_text = rag.corpus_text(db, topic.id, max_chars=max_chars)
    # avoid duplicating note text already included
    base = "\n\n".join(parts)
    if rag_text and rag_text not in base:
        base = (base + "\n\n" + rag_text) if base else rag_text
    return base[:max_chars]


# =============================================================================
# SCHEMAS
# =============================================================================

class RoomCreate(BaseModel):
    subject: str                     # must be one of the user's focus subjects
    name: Optional[str] = None       # defaults to the subject name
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


class ModifyNotesIn(BaseModel):
    instruction: str


class AssessmentSubmit(BaseModel):
    questions: List[dict]                  # echo back generated questions
    answers: List[AssessmentAnswer]
    client_token: Optional[str] = None     # idempotency key (frontend-generated)
    test_started_at: Optional[str] = None


# =============================================================================
# STUDY ROOMS
# =============================================================================

@router.post("/rooms", status_code=201)
def create_room(
    body: RoomCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Create a study room for one of the user's OWN focus subjects.
    Enforced server-side: the subject must appear in user.focus_subjects,
    and a user cannot have two rooms for the same subject.
    """
    subject = (body.subject or "").strip()
    if not subject:
        raise HTTPException(400, "Select a subject for this study room")

    subjects = [str(x).strip() for x in (user.focus_subjects or [])]
    if subject not in subjects:
        raise HTTPException(
            403,
            "You can only create study rooms for subjects you've added "
            "to your profile. Add it under Profile → Subjects first.",
        )

    existing = (
        db.query(StudyRoom)
        .filter(StudyRoom.user_id == user.id, StudyRoom.subject == subject)
        .first()
    )
    if existing:
        raise HTTPException(
            409,
            f"You already have a study room for '{subject}'. "
            f"Open it instead of creating a duplicate.",
        )

    name = (body.name or "").strip() or subject
    if len(name) > 150:
        raise HTTPException(400, "Room name too long (max 150 chars)")

    room = StudyRoom(
        user_id=user.id,
        name=name,
        subject=subject,
        description=body.description,
    )
    db.add(room)
    db.commit()
    db.refresh(room)
    cache_invalidate_user(user.id)
    _log_event(db, user.id, "room_created", None,
               {"room_id": room.id, "subject": subject})
    db.commit()
    return {
        "id": room.id,
        "name": room.name,
        "subject": room.subject,
        "description": room.description,
    }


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
            "subject": r.subject,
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
            "notes_saved": bool(t.notes_saved),
            "notes_version": int(t.notes_version or 0),
            "draft_modified": bool(t.draft_modified),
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
        "subject": room.subject,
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
    _log_event(db, user.id, "topic_created", topic,
               {"room_id": room.id, "room_subject": room.subject})
    db.commit()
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
    _throttle=Depends(rate_limit(20, 60, prefix="upload")),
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

    # Check file size before reading entire file into memory
    # Read in chunks to validate size
    chunk_size = 65536  # 64KB chunks
    total_size = 0
    chunks = []
    
    while True:
        chunk = await file.read(chunk_size)
        if not chunk:
            break
        total_size += len(chunk)
        if total_size > MAX_UPLOAD_BYTES:
            raise HTTPException(400, f"File too large (max {MAX_UPLOAD_BYTES // (1024*1024)} MB)")
        chunks.append(chunk)
    
    if total_size == 0:
        raise HTTPException(400, "Empty file")
    
    data = b"".join(chunks)
    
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


@router.post("/topics/{topic_id}/resources/batch")
async def upload_resources_batch(
    topic_id: int,
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _throttle=Depends(rate_limit(30, 60, prefix="upload")),
):
    """
    Upload MULTIPLE study materials at once (up to 10 per call).
    Each file is validated + text-extracted independently; per-file
    failures are reported without discarding the successful ones.
    """
    topic = _topic_or_404(topic_id, user.id, db)

    if not files:
        raise HTTPException(400, "No files provided")
    if len(files) > 10:
        raise HTTPException(400, "Maximum 10 files per upload batch")

    results = []
    any_ok = False
    chunk_size = 65536  # 64KB chunks
    
    for f in files:
        filename = f.filename or "upload"
        ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        try:
            if ext not in ALLOWED_EXT:
                raise ValueError(f"unsupported type '{ext}'")
            
            # Read file in chunks to validate size before full read
            total_size = 0
            chunks = []
            while True:
                chunk = await f.read(chunk_size)
                if not chunk:
                    break
                total_size += len(chunk)
                if total_size > MAX_UPLOAD_BYTES:
                    raise ValueError(f"file too large (max {MAX_UPLOAD_BYTES // (1024*1024)} MB)")
                chunks.append(chunk)
            
            if total_size == 0:
                raise ValueError("empty file")
            
            data = b"".join(chunks)
            text = _extract_text(filename, data)
            if not text.strip():
                raise ValueError("no readable text (scanned images unsupported)")

            res = LearningResource(
                topic_room_id=topic.id,
                filename=filename[:300],
                file_type=ext.lstrip("."),
                extracted_text=text,
                char_count=len(text),
            )
            db.add(res)
            results.append({
                "filename": filename, "status": "indexed",
                "chars": len(text), "id": None,
            })
            any_ok = True
        except Exception as e:
            results.append({
                "filename": filename, "status": "failed",
                "error": str(e)[:200],
            })

    if not any_ok:
        db.rollback()
        raise HTTPException(
            400,
            "All files failed processing: "
            + "; ".join(r.get("error", "?") for r in results),
        )

    rag.invalidate_index(topic.id)
    _log_event(db, user.id, "resource_uploaded", topic,
               {"batch": True, "files": [r["filename"] for r in results
                                          if r["status"] == "indexed"]})
    db.commit()

    # fill ids post-commit
    db.expire_all()
    return {"results": results, "indexed": sum(1 for r in results if r["status"] == "indexed")}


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
    _throttle=Depends(rate_limit(6, 60, prefix="gennotes")),
):
    """
    Generate the full structured study guide for a topic room.
    Synchronous: LLM call ~30-60s. Poll topic status via GET /topics/{id}.
    """
    topic = _topic_or_404(topic_id, user.id, db)

    # corpus: uploaded resources + any existing notes
    context = _notes_context(db, topic)

    # Topic name is sufficient. Uploaded material is optional enrichment;
    # study-note generation should not require a topic description.
    if not context.strip():
        context = f"Topic: {topic.name}"

    topic.status = "processing"
    db.commit()

    room = db.query(StudyRoom).filter(StudyRoom.id == topic.study_room_id).first()
    subject = (room.subject if room and room.subject else room.name) if room else ""

    notes, meta = _run_async(grok.generate_study_notes(
        topic=topic.name,
        goal=topic.learning_goal or topic.description,
        context_text=context,
        subject=subject,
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
        "introduction": "Introduction",
        "concept": "Core Concepts",
        "definitions": "Important Definitions",
        "subtopics": "Subtopics",
        "detailed": "Detailed Explanation",
        "examples": "Examples",
        "formulas": "Key Formulas",
        "comparison": "Comparison Tables",
        "advantages": "Advantages, Disadvantages & Applications",
        "misconceptions": "Common Misconceptions",
        "exam_points": "Important Examination Points",
        "interview": "Interview & Exam Questions",
        "summary": "Summary",
        "key_takeaways": "Key Takeaways & Revision Points",
        # legacy section keys (notes generated before the upgrade)
        "intermediate": "Intermediate Understanding",
        "advanced": "Advanced Concepts",
        "cheatsheet": "Cheat Sheet",
        "mindmap": "Mind Map",
        "mistakes": "Common Mistakes",
    }
    for section, body in notes.items():
        db.add(LearningContent(
            topic_room_id=topic.id,
            section=section,
            title=titles.get(section, section.replace("_", " ").title()),
            body=body,
        ))

    topic.status = "ready"
    topic.draft_modified = True   # draft differs from last saved version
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
# NOTES: modify / save / versions
# =============================================================================

def _sections_dict(db: Session, topic_id: int) -> Dict[str, str]:
    rows = (
        db.query(LearningContent)
        .filter(LearningContent.topic_room_id == topic_id)
        .all()
    )
    return {r.section: r.body for r in rows}


@router.post("/topics/{topic_id}/notes/modify")
def modify_notes(
    topic_id: int,
    body: ModifyNotesIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _throttle=Depends(rate_limit(10, 60, prefix="notemod")),
):
    """
    Natural-language edit of the current DRAFT notes.
    Only affected sections change; everything else is preserved.
    The draft is NOT saved until the user clicks Save Notes.
    """
    topic = _topic_or_404(topic_id, user.id, db)
    instruction = (body.instruction or "").strip()
    if not instruction:
        raise HTTPException(400, "Instruction is required")
    if len(instruction) > 2000:
        raise HTTPException(400, "Instruction too long (max 2000 chars)")

    sections = _sections_dict(db, topic.id)
    if not sections:
        raise HTTPException(400, "Generate notes first before modifying them")

    subject = _topic_subject(db, topic)
    updated, meta = _run_async(grok.modify_study_notes(
        subject=subject, topic=topic.name,
        instruction=instruction, sections=sections,
    ))

    if meta.get("error"):
        raise HTTPException(502, f"AI modification failed: {meta['error']}")

    titles = {
        "introduction": "Introduction", "concept": "Core Concepts",
        "definitions": "Important Definitions", "subtopics": "Subtopics",
        "detailed": "Detailed Explanation", "examples": "Examples",
        "formulas": "Key Formulas", "comparison": "Comparison Tables",
        "advantages": "Advantages, Disadvantages & Applications",
        "misconceptions": "Common Misconceptions",
        "exam_points": "Important Examination Points",
        "interview": "Interview & Exam Questions", "summary": "Summary",
        "key_takeaways": "Key Takeaways & Revision Points",
    }

    existing = {r.section: r for r in db.query(LearningContent).filter(
        LearningContent.topic_room_id == topic.id).all()}

    for sec, text in updated.items():
        if sec in existing:
            existing[sec].body = text
        else:
            db.add(LearningContent(
                topic_room_id=topic.id, section=sec,
                title=titles.get(sec, sec.replace("_", " ").title()),
                body=text,
            ))

    topic.draft_modified = True
    db.commit()
    rag.invalidate_index(topic.id)

    _log_event(db, user.id, "notes_modified", topic,
               {"instruction": instruction[:200],
                "sections_changed": sum(1 for k in updated if updated[k] != sections.get(k))})
    db.commit()

    return {
        "status": "draft_updated",
        "sections": len(updated),
        "notes_saved": bool(topic.notes_saved),
        "draft_modified": True,
        "model": meta.get("model"),
        "message": "Notes updated in draft. Click 'Save Notes' to keep them.",
    }


@router.post("/topics/{topic_id}/notes/save")
def save_notes(
    topic_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    Persist the current draft as an immutable saved version.
    Saved notes survive logout/login and feed Test Yourself + Tutor.
    """
    topic = _topic_or_404(topic_id, user.id, db)

    rows = (
        db.query(LearningContent)
        .filter(LearningContent.topic_room_id == topic.id)
        .order_by(LearningContent.id)
        .all()
    )
    if not rows:
        raise HTTPException(400, "No notes to save - generate them first")

    sections = [
        {"section": r.section, "title": r.title, "body": r.body}
        for r in rows
    ]

    new_version = int(topic.notes_version or 0) + 1
    version = NoteVersion(
        topic_room_id=topic.id,
        user_id=user.id,
        version=new_version,
        sections=sections,
    )
    db.add(version)

    topic.notes_saved = True
    topic.notes_saved_at = datetime.utcnow()
    topic.notes_version = new_version
    topic.draft_modified = False
    db.commit()

    _log_event(db, user.id, "notes_saved", topic,
               {"version": new_version, "sections": len(sections)})
    db.commit()

    return {
        "status": "saved",
        "version": new_version,
        "sections": len(sections),
        "message": "Your study notes have been saved successfully!",
    }


@router.get("/topics/{topic_id}/notes/versions")
def list_note_versions(
    topic_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = _topic_or_404(topic_id, user.id, db)
    versions = (
        db.query(NoteVersion)
        .filter(NoteVersion.topic_room_id == topic.id)
        .order_by(NoteVersion.version.desc())
        .all()
    )
    return {
        "versions": [
            {
                "version": v.version,
                "sections": len(v.sections or []),
                "instruction": v.instruction,
                "created_at": v.created_at.isoformat() if v.created_at else None,
            }
            for v in versions
        ],
        "current_version": int(topic.notes_version or 0),
    }


@router.post("/topics/{topic_id}/notes/restore/{version}")
def restore_note_version(
    topic_id: int,
    version: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Load an old saved version back into the DRAFT for editing."""
    topic = _topic_or_404(topic_id, user.id, db)
    snap = (
        db.query(NoteVersion)
        .filter(NoteVersion.topic_room_id == topic.id,
                NoteVersion.version == version)
        .first()
    )
    if not snap:
        raise HTTPException(404, "Version not found")

    db.query(LearningContent).filter(
        LearningContent.topic_room_id == topic.id
    ).delete()
    for sec in snap.sections or []:
        db.add(LearningContent(
            topic_room_id=topic.id,
            section=sec.get("section", "custom"),
            title=sec.get("title"),
            body=sec.get("body", ""),
        ))
    topic.draft_modified = True
    db.commit()
    rag.invalidate_index(topic.id)
    return {"status": "restored_to_draft", "version": version}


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
        db.query(LearningEvent)
        .filter(
            LearningEvent.user_id == user.id,
            LearningEvent.topic_room_id == topic.id,
            LearningEvent.event_type == "mark_revised",
        )
        .order_by(LearningEvent.created_at.desc())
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
        "subject": _topic_subject(db, topic),
        "notes_saved": bool(topic.notes_saved),
        "notes_saved_at": topic.notes_saved_at.isoformat() if topic.notes_saved_at else None,
        "notes_version": int(topic.notes_version or 0),
        "draft_modified": bool(topic.draft_modified),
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
    _throttle=Depends(rate_limit(6, 60, prefix="assess")),
):
    """
    Generate a mixed-format assessment. Requires SAVED study notes -
    tests are grounded in the saved version + uploaded documents.
    """
    topic = _topic_or_404(topic_id, user.id, db)

    if not topic.notes_saved:
        raise HTTPException(
            400,
            "Save your study notes first - 'Test Yourself' unlocks after "
            "you click 'Save Notes' on the Study Notes tab.",
        )

    count = max(3, min(int(body.count or 10), 20))
    difficulty = (body.difficulty or "adaptive").lower()
    if difficulty not in ("easy", "medium", "hard", "adaptive"):
        difficulty = "adaptive"

    types = body.types or list(grok.ASSESSMENT_TYPES)
    types = [t for t in types if t in VALID_ASSESSMENT_TYPES]
    if not types:
        raise HTTPException(400, f"Invalid types. Allowed: {sorted(VALID_ASSESSMENT_TYPES)}")

    context = _notes_context(db, topic, max_chars=12000)
    hint = _performance_hint(db, user, topic)
    subject = _topic_subject(db, topic)

    questions, meta = _run_async(grok.generate_assessment(
        topic=topic.name,
        difficulty=difficulty,
        count=count,
        context_text=context,
        performance_hint=hint,
        allowed_types=types,
        subject=subject,
    ))

    if not questions:
        raise HTTPException(
            502,
            f"Assessment generation failed: {meta.get('error') or 'unknown error'}",
        )

    _log_event(db, user.id, "test_started", topic,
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
    Grade a "Test Yourself" attempt.

    - mcq / truefalse / assertion_reason: deterministic auto-grading.
    - all other types: AI rubric grading (conceptual correctness,
      completeness, reasoning) - scores are estimates, shown as such.

    The attempt is stored once (idempotent via client_token), mastery is
    updated exactly once, and a learning event feeds learner memory.
    """
    topic = _topic_or_404(topic_id, user.id, db)

    # ---- idempotency: same client_token returns the stored attempt ----
    if body.client_token:
        existing = (
            db.query(AssessmentAttempt)
            .filter(AssessmentAttempt.client_token == body.client_token,
                    AssessmentAttempt.user_id == user.id)
            .first()
        )
        if existing:
            return {
                "attempt_id": existing.id,
                "duplicate": True,
                "topic_id": topic.id,
                "topic": topic.name,
                "accuracy": existing.accuracy,
                "ai_score": existing.ai_score,
                "results": existing.results,
                "mastery": _mastery_snapshot(db, user.id, topic.name),
            }

    questions = body.questions or []
    if not questions:
        raise HTTPException(400, "No questions to grade")
    if len(questions) > 30:
        raise HTTPException(400, "Too many questions in one attempt")

    answers = {a.question_index: a for a in body.answers}
    auto_types = {"mcq", "truefalse", "assertion_reason"}

    results = []
    auto_correct = 0
    auto_total = 0
    ai_items = []          # for batch AI grading
    total_time = 0.0
    type_stats = {}        # type -> {total, score, graded}

    for i, q in enumerate(questions):
        ans = answers.get(i)
        qtype = q.get("type", "mcq")
        st = type_stats.setdefault(qtype, {"total": 0, "score": 0.0, "graded": 0})
        st["total"] += 1

        user_text = (ans.text_answer if ans else "") or ""
        user_sel = ans.selected if ans else None
        if ans and ans.time_taken:
            total_time += float(ans.time_taken)

        if qtype in auto_types:
            auto_total += 1
            right = (
                user_sel is not None
                and int(user_sel) == int(q.get("correct_answer", -1))
            )
            if right:
                auto_correct += 1
                st["score"] += 100.0
            st["graded"] += 1
            correct_opt = None
            user_opt = None
            opts = q.get("options") or []
            try:
                ci = int(q.get("correct_answer", -1))
                if 0 <= ci < len(opts):
                    correct_opt = opts[ci]
                if user_sel is not None:
                    ui = int(user_sel)
                    if 0 <= ui < len(opts):
                        user_opt = opts[ui]
            except (TypeError, ValueError):
                pass
            results.append({
                "index": i, "type": qtype,
                "correct": right, "auto_graded": True,
                "user_answer": user_opt if user_opt is not None else user_sel,
                "correct_answer": correct_opt,
                "explanation": q.get("explanation", ""),
            })
        else:
            ai_items.append({
                "index": i, "question": q, "user_text": user_text,
                "type_stats": st,
            })
            results.append({
                "index": i, "type": qtype,
                "correct": None, "auto_graded": False,
                "user_answer": user_text,
                "model_answer": q.get("model_answer", ""),
                "explanation": q.get("explanation", ""),
                "score": None, "feedback": "", "missing": "",
            })

    # ---- AI grading pass (one batched call) ----
    graded_count = 0
    ai_meta_error = None
    if ai_items:
        hint = _performance_hint(db, user, topic)
        synth_questions = [it["question"] for it in ai_items]
        grades, gmeta = _run_async(grok.grade_answers(
            topic=topic.name,
            questions=synth_questions,
            answers=[{"index": k, "text": it["user_text"]}
                     for k, it in enumerate(ai_items)],
            performance_hint=hint,
        ))
        ai_meta_error = gmeta.get("error")

        for k, it in enumerate(ai_items):
            g = grades.get(k)
            res = results[it["index"]]
            if g:
                res["score"] = g["score"]
                res["feedback"] = g["feedback"]
                res["missing"] = g["missing"]
                it["type_stats"]["score"] += g["score"]
                it["type_stats"]["graded"] += 1
                graded_count += 1
            else:
                res["feedback"] = (
                    "AI grading unavailable - self-review against the "
                    "model answer."
                )

    # ---- scores ----
    accuracy = round(100.0 * auto_correct / auto_total, 1) if auto_total else None
    score_sum = auto_correct * 100.0
    score_n = auto_total
    for it in ai_items:
        g = results[it["index"]]
        if g.get("score") is not None:
            score_sum += g["score"]
            score_n += 1
    blended = round(score_sum / score_n, 1) if score_n else None

    # per-type performance -> recommendations
    type_perf = {
        t: {
            "avg": round(st["score"] / st["graded"], 1) if st["graded"] else None,
            "count": st["total"],
        }
        for t, st in type_stats.items()
    }
    weakest = sorted(
        ((t, v["avg"]) for t, v in type_perf.items() if v["avg"] is not None),
        key=lambda x: x[1],
    )[:2]
    recommendations = [
        f"Revise '{t}' questions - avg {a:.0f}%" for t, a in weakest if a < 60
    ] or ["Solid performance - try the Hard difficulty next time."]

    # ---- mastery update (once per attempt) ----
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

    perf_value = blended if blended is not None else accuracy
    strong_count = auto_correct + sum(
        1 for it in ai_items
        if results[it["index"]].get("score") is not None
        and results[it["index"]]["score"] >= 70
    )
    if perf_value is not None and score_n:
        mastery.attempts = (mastery.attempts or 0) + score_n
        mastery.correct = (mastery.correct or 0) + strong_count
        new_acc = perf_value
        mastery.accuracy = round(
            0.6 * float(mastery.accuracy or 0) + 0.4 * new_acc, 1
        )
        delta = (new_acc - 50.0) / 100.0
        mastery.mastery_score = round(
            max(0.0, min(100.0,
                float(mastery.mastery_score or 0) + delta * 12.0)), 1
        )
        if float(mastery.mastery_score or 0) > 70 and new_acc < 50:
            mastery.retention_score = round(
                max(0.0, float(mastery.retention_score or 100) - 8), 1
            )
        else:
            mastery.retention_score = round(
                min(100.0, float(mastery.retention_score or 100) + 1.5), 1
            )

    # ---- persist attempt ----
    attempt = AssessmentAttempt(
        user_id=user.id,
        topic_room_id=topic.id,
        client_token=body.client_token,
        questions=questions,
        answers=[a.model_dump() for a in body.answers],
        results=results,
        gradable=score_n,
        correct=strong_count,
        accuracy=accuracy,
        ai_score=blended,
        total_time=round(total_time, 1),
    )
    db.add(attempt)
    db.flush()

    # ---- learning events ----
    _log_event(
        db, user.id, "test_completed", topic,
        {
            "attempt_id": attempt.id,
            "gradable": score_n,
            "accuracy": accuracy,
            "ai_score": blended,
            "correct": strong_count,
            "total_questions": len(questions),
            "time_taken": round(total_time, 1),
            "types": sorted({q.get("type") for q in questions}),
            "type_performance": type_perf,
            "ai_grading": "ok" if graded_count or not ai_items else "unavailable",
        },
        reward_hint=(blended or accuracy or 0) / 100.0,
    )

    db.commit()
    cache_invalidate_user(user.id)

    return {
        "attempt_id": attempt.id,
        "topic_id": topic.id,
        "topic": topic.name,
        "gradable": score_n,
        "correct": strong_count,
        "accuracy": accuracy,
        "ai_score": blended,
        "ai_grading_error": ai_meta_error,
        "total_time": round(total_time, 1),
        "type_performance": type_perf,
        "recommendations": recommendations,
        "results": results,
        "mastery": _mastery_snapshot(db, user.id, topic.name),
    }


def _mastery_snapshot(db: Session, user_id: int, topic_name: str) -> dict:
    m = _mastery_for_topic(db, user_id, topic_name)
    if not m:
        return {"score": 0.0, "accuracy": 0.0, "attempts": 0}
    return {
        "score": float(m.mastery_score or 0),
        "accuracy": float(m.accuracy or 0),
        "attempts": int(m.attempts or 0),
        "retention": float(m.retention_score or 100),
    }


@router.get("/topics/{topic_id}/attempts")
def list_attempts(
    topic_id: int,
    limit: int = 20,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Past Test Yourself attempts for this topic (results history)."""
    topic = _topic_or_404(topic_id, user.id, db)
    rows = (
        db.query(AssessmentAttempt)
        .filter(AssessmentAttempt.topic_room_id == topic.id,
                AssessmentAttempt.user_id == user.id)
        .order_by(AssessmentAttempt.created_at.desc())
        .limit(min(limit, 50))
        .all()
    )
    return {
        "attempts": [
            {
                "id": a.id,
                "accuracy": a.accuracy,
                "ai_score": a.ai_score,
                "correct": a.correct,
                "gradable": a.gradable,
                "total_questions": len(a.questions or []),
                "total_time": a.total_time,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in rows
        ]
    }


@router.get("/topics/{topic_id}/attempts/{attempt_id}")
def get_attempt(
    topic_id: int,
    attempt_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    topic = _topic_or_404(topic_id, user.id, db)
    a = (
        db.query(AssessmentAttempt)
        .filter(AssessmentAttempt.id == attempt_id,
                AssessmentAttempt.topic_room_id == topic.id,
                AssessmentAttempt.user_id == user.id)
        .first()
    )
    if not a:
        raise HTTPException(404, "Attempt not found")
    return {
        "id": a.id,
        "questions": a.questions,
        "answers": a.answers,
        "results": a.results,
        "accuracy": a.accuracy,
        "ai_score": a.ai_score,
        "correct": a.correct,
        "gradable": a.gradable,
        "total_time": a.total_time,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


# =============================================================================
# LEARNING EVENTS + REVISION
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
        db.query(LearningEvent)
        .filter(LearningEvent.topic_room_id == topic.id, LearningEvent.user_id == user.id)
        .order_by(LearningEvent.created_at.desc())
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
    reopen_count = db.query(func.count(LearningEvent.id)).filter(
        LearningEvent.user_id == user.id,
        LearningEvent.topic_room_id == topic.id,
        LearningEvent.event_type == "content_reopened",
    ).scalar() or 0

    last_assess = (
        db.query(LearningEvent)
        .filter(
            LearningEvent.user_id == user.id,
            LearningEvent.topic_room_id == topic.id,
            LearningEvent.event_type == "test_completed",
        )
        .order_by(LearningEvent.created_at.desc())
        .first()
    )
    last_accuracy = (last_assess.payload or {}).get("accuracy") if last_assess else None

    # --- schedule (spaced repetition) ---
    interval_days = calculate_spaced_repetition_days(mastery_score, retention)

    last_revision = (
        db.query(LearningEvent)
        .filter(
            LearningEvent.user_id == user.id,
            LearningEvent.topic_room_id == topic.id,
            LearningEvent.event_type == "mark_revised",
        )
        .order_by(LearningEvent.created_at.desc())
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
    total_events = db.query(func.count(LearningEvent.id)).filter(
        LearningEvent.user_id == user.id
    ).scalar() or 0
    total_time = db.query(func.coalesce(func.sum(LearningEvent.payload["seconds"].as_float()), 0.0)).filter(
        LearningEvent.user_id == user.id,
        LearningEvent.event_type == "study_session",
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
            db.query(func.coalesce(func.sum(LearningEvent.payload["seconds"].as_float()), 0.0))
            .filter(
                LearningEvent.user_id == user.id,
                LearningEvent.topic_room_id.in_(room_topic_ids) if room_topic_ids else False,
                LearningEvent.event_type == "study_session",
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
            "learning_events": total_events,
            "study_seconds": round(float(total_time), 1),
        },
    }
