"""
Short-term + long-term learner memory.

SHORT-TERM MEMORY ("session_memory")
    What is happening RIGHT NOW: rolling session accuracy, hint usage and a
    frustration level (EMA of failure / hint / guessing signals). Resets
after SESSION_GAP_SECONDS of inactivity, so each study session starts fresh
while the long-term profile persists.

LONG-TERM MEMORY ("longterm_memory")
    Who the student IS across days/weeks: hint tendency, mastery growth per
    answer (learning rate), spaced-repetition recall rate and confidence
    calibration. This is the "knowledge tracing" layer - it lets the RL
    agent distinguish a strong learner coasting from a weak learner
    surviving, instead of treating every user identically.

Both memories live inside UserRLParams.stats (a JSON column), so they
persist across logins with zero schema changes.  Every answered question
calls update_memory(); every decision calls build_state_key(), which folds
BOTH memories into the RL state:

    state = accuracy(3) x mastery(3) x difficulty(3)
            x momentum(3) x frustration(2) x familiarity(2)
          = 324 states  (was 27)

Key format: "a_m_d_mo_fr_fa"  e.g. "2_1_0_2_0_1"  (<= 20 chars)
"""

from __future__ import annotations

import copy
from datetime import datetime
from typing import Any, Dict, Optional

from rl.q_learning import DIFFICULTIES, _accuracy_bucket, _mastery_bucket

SESSION_GAP_SECONDS = 45 * 60
FRUSTRATION_THRESHOLD = 0.45
FAMILIARITY_ATTEMPTS = 5


# ---------------------------------------------------------------------------
# Defaults / normalisation
# ---------------------------------------------------------------------------

def default_session_memory() -> Dict[str, Any]:
    return {
        "questions": 0,
        "correct": 0,
        "hints": 0,
        "frustration": 0.0,          # 0 = calm, 1 = very frustrated
        "last_answer_at": None,      # ISO timestamp (naive UTC)
    }


def default_longterm_memory() -> Dict[str, Any]:
    return {
        "attempts": 0,
        "correct": 0,
        "sessions": 0,
        "hint_rate_ema": 0.15,        # fraction of answers using a hint
        "mastery_delta_ema": 0.0,     # average mastery_score change / answer
        "review_attempts": 0,         # questions served because review was due
        "review_correct": 0,
        "vs_n": 0,                    # "very_sure" confidence answers
        "vs_correct": 0,
    }


def _merge(default: Dict[str, Any], raw: Any) -> Dict[str, Any]:
    """Fill a memory dict with defaults (tolerates partial / old rows)."""
    out = dict(default)
    if isinstance(raw, dict):
        for k, v in raw.items():
            if k in out:
                out[k] = v
    return out


def get_session_memory(stats: Optional[dict]) -> Dict[str, Any]:
    stats = stats or {}
    return _merge(default_session_memory(), stats.get("session_memory"))


def get_longterm_memory(stats: Optional[dict]) -> Dict[str, Any]:
    stats = stats or {}
    return _merge(default_longterm_memory(), stats.get("longterm_memory"))


# ---------------------------------------------------------------------------
# State features -> compact state key
# ---------------------------------------------------------------------------

def _momentum_bucket(consec_correct: int, consec_wrong: int) -> int:
    """Short-term momentum: 0 struggling, 1 neutral, 2 hot streak."""
    if consec_wrong >= 2:
        return 0
    if consec_correct >= 3:
        return 2
    return 1


def _frustration_bucket(session_mem: Dict[str, Any]) -> int:
    return 1 if float(session_mem.get("frustration", 0.0) or 0.0) >= FRUSTRATION_THRESHOLD else 0


def _familiarity_bucket(topic_attempts: int) -> int:
    """Knowledge tracing: has this topic been practised enough to be 'known'?"""
    return 1 if (topic_attempts or 0) >= FAMILIARITY_ATTEMPTS else 0


def build_state_key(
    accuracy: float,
    mastery: float,
    difficulty: str,
    consec_correct: int,
    consec_wrong: int,
    stats: Optional[dict],
    topic_attempts: int,
) -> str:
    """
    Memory-aware state key (v2).

      acc(3) mastery(3) diff(3) momentum(3) frustration(2) familiarity(2)

    Combines SHORT-TERM memory (accuracy window, streak momentum,
    session frustration) with LONG-TERM memory (topic mastery from the
    knowledge-tracing table, topic familiarity).
    """
    a = _accuracy_bucket(accuracy)
    m = _mastery_bucket(mastery)

    try:
        d = DIFFICULTIES.index(difficulty)
    except ValueError:
        d = 1

    mo = _momentum_bucket(consec_correct, consec_wrong)
    fr = _frustration_bucket(get_session_memory(stats))
    fa = _familiarity_bucket(topic_attempts)

    return f"{a}_{m}_{d}_{mo}_{fr}_{fa}"


def state_features(
    accuracy: float,
    mastery: float,
    difficulty: str,
    consec_correct: int,
    consec_wrong: int,
    stats: Optional[dict],
    topic_attempts: int,
) -> Dict[str, Any]:
    """Human-readable feature breakdown (for the /rl-state endpoint)."""
    sess = get_session_memory(stats)
    long = get_longterm_memory(stats)
    return {
        "accuracy_bucket": _accuracy_bucket(accuracy),
        "mastery_bucket": _mastery_bucket(mastery),
        "difficulty": difficulty,
        "momentum": _momentum_bucket(consec_correct, consec_wrong),
        "frustration": round(float(sess.get("frustration", 0.0) or 0.0), 3),
        "topic_familiarity": _familiarity_bucket(topic_attempts),
        "session_questions": sess.get("questions", 0),
        "session_accuracy": round(
            (sess.get("correct", 0) / sess["questions"]) if sess.get("questions") else 0.5,
            3,
        ),
        "learning_rate": learning_rate(long),
        "hint_rate": round(float(long.get("hint_rate_ema", 0.15) or 0.0), 3),
    }


# ---------------------------------------------------------------------------
# Updating memory after each answer
# ---------------------------------------------------------------------------

def learning_rate(longterm: Dict[str, Any]) -> float:
    """0..1 estimate of how fast this student's mastery grows per answer."""
    try:
        delta = float(longterm.get("mastery_delta_ema", 0.0) or 0.0)
    except (TypeError, ValueError):
        delta = 0.0
    return round(max(0.05, min(0.95, 0.5 + 0.12 * delta)), 3)


def update_memory(stats: Optional[dict], ev: Dict[str, Any]) -> Dict[str, Any]:
    """
    Fold ONE answered question into both memories.

    ev keys:
        is_correct, hint_used, response_ratio (time/estimated or None),
        confidence, mastery_delta (post - pre mastery_score), review_due

    Returns a NEW stats dict (input is not mutated).
    """
    stats = copy.deepcopy(stats or {})

    sess = get_session_memory(stats)
    long = get_longterm_memory(stats)

    now = datetime.utcnow()
    gap = None
    if sess.get("last_answer_at"):
        try:
            gap = (now - datetime.fromisoformat(sess["last_answer_at"])).total_seconds()
        except (TypeError, ValueError):
            gap = None

    # ---- session reset after a long break -------------------------------
    if sess.get("last_answer_at") is None or gap is None or gap > SESSION_GAP_SECONDS:
        if sess.get("questions", 0) > 0:
            long["sessions"] = int(long.get("sessions", 0) or 0) + 1
        sess = default_session_memory()

    # ---- short-term updates ----------------------------------------------
    sess["questions"] = int(sess.get("questions", 0) or 0) + 1
    if ev.get("is_correct"):
        sess["correct"] = int(sess.get("correct", 0) or 0) + 1
    if ev.get("hint_used"):
        sess["hints"] = int(sess.get("hints", 0) or 0) + 1
    sess["last_answer_at"] = now.isoformat()

    # frustration signal: wrong answers, hints and fast guessing all add;
    # a clean correct answer lets it decay back down.
    sig = 0.0
    if not ev.get("is_correct"):
        sig += 0.60
    if ev.get("hint_used"):
        sig += 0.25
    ratio = ev.get("response_ratio")
    if (not ev.get("is_correct")) and ratio is not None and 0 < ratio < 0.5:
        sig += 0.15  # rapid guessing on a miss
    sig = min(sig, 1.0)
    sess["frustration"] = round(
        0.65 * float(sess.get("frustration", 0.0) or 0.0) + 0.35 * sig,
        4,
    )

    # ---- long-term updates ------------------------------------------------
    long["attempts"] = int(long.get("attempts", 0) or 0) + 1
    if ev.get("is_correct"):
        long["correct"] = int(long.get("correct", 0) or 0) + 1

    hint = 1.0 if ev.get("hint_used") else 0.0
    long["hint_rate_ema"] = round(
        float(long.get("hint_rate_ema", 0.15) or 0.0) + 0.08 * (hint - float(long.get("hint_rate_ema", 0.15) or 0.0)),
        4,
    )

    try:
        delta = float(ev.get("mastery_delta", 0.0) or 0.0)
    except (TypeError, ValueError):
        delta = 0.0
    long["mastery_delta_ema"] = round(
        float(long.get("mastery_delta_ema", 0.0) or 0.0) + 0.15 * (delta - float(long.get("mastery_delta_ema", 0.0) or 0.0)),
        4,
    )

    if ev.get("review_due"):
        long["review_attempts"] = int(long.get("review_attempts", 0) or 0) + 1
        if ev.get("is_correct"):
            long["review_correct"] = int(long.get("review_correct", 0) or 0) + 1

    if ev.get("confidence") == "very_sure":
        long["vs_n"] = int(long.get("vs_n", 0) or 0) + 1
        if ev.get("is_correct"):
            long["vs_correct"] = int(long.get("vs_correct", 0) or 0) + 1

    stats["session_memory"] = sess
    stats["longterm_memory"] = long
    return stats


# ---------------------------------------------------------------------------
# Display summary (API)
# ---------------------------------------------------------------------------

def memory_summary(
    stats: Optional[dict],
    strong_topics: Optional[list] = None,
    weak_topics: Optional[list] = None,
) -> Dict[str, Any]:
    """Compact, JSON-safe snapshot of both memories for the frontend."""
    sess = get_session_memory(stats)
    long = get_longterm_memory(stats)

    q = int(sess.get("questions", 0) or 0)
    sess_acc = round(int(sess.get("correct", 0) or 0) / q, 3) if q else None

    ra = int(long.get("review_attempts", 0) or 0)
    vs = int(long.get("vs_n", 0) or 0)

    return {
        "session": {
            "questions": q,
            "accuracy": sess_acc,
            "hints": int(sess.get("hints", 0) or 0),
            "frustration": round(float(sess.get("frustration", 0.0) or 0.0), 3),
            "state": "frustrated" if float(sess.get("frustration", 0.0) or 0.0) >= FRUSTRATION_THRESHOLD else "engaged",
        },
        "longterm": {
            "learning_rate": learning_rate(long),
            "hint_rate": round(float(long.get("hint_rate_ema", 0.15) or 0.0), 3),
            "mastery_growth": round(float(long.get("mastery_delta_ema", 0.0) or 0.0), 3),
            "sessions": int(long.get("sessions", 0) or 0),
            "review_accuracy": round(int(long.get("review_correct", 0) or 0) / ra, 3) if ra else None,
            "confidence_calibration": round(int(long.get("vs_correct", 0) or 0) / vs, 3) if vs else None,
        },
        "strong_topics": strong_topics or [],
        "weak_topics": weak_topics or [],
    }


# ---------------------------------------------------------------------------
# Non-quiz learning events (study time, revisions, reopens, tutor use)
# ---------------------------------------------------------------------------

def observe_learning_event(
    db,
    user_id: int,
    topic_room,
    event_type: str,
    payload: Optional[dict] = None,
) -> None:
    """
    Fold a NON-QUIZ learning interaction into the user's memories.

    Quiz answers go through update_memory(); everything else on the
    learning platform (reading notes, marking revised, study duration,
    reopening content, tutor questions) comes through here so the RL
    agent's state still reflects real engagement.

    Never raises - memory updates must not break the request path.
    """
    try:
        from models.models import UserRLParams
        from sqlalchemy.orm.attributes import flag_modified

        row = db.query(UserRLParams).filter(
            UserRLParams.user_id == user_id
        ).first()
        if not row:
            return

        stats = copy.deepcopy(row.stats or {})
        sess = get_session_memory(stats)
        long = get_longterm_memory(stats)
        payload = payload or {}
        etype = (event_type or "").lower()

        now = datetime.utcnow()
        gap = None
        if sess.get("last_answer_at"):
            try:
                gap = (now - datetime.fromisoformat(sess["last_answer_at"])).total_seconds()
            except (TypeError, ValueError):
                gap = None
        if sess.get("last_answer_at") is None or gap is None or gap > SESSION_GAP_SECONDS:
            sess = default_session_memory()

        # engagement counters live in session memory
        sess["learning_events"] = int(sess.get("learning_events", 0) or 0) + 1
        if etype == "mark_revised":
            sess["revisions"] = int(sess.get("revisions", 0) or 0) + 1
            long["revisions_total"] = int(long.get("revisions_total", 0) or 0) + 1
        elif etype == "content_reopened":
            sess["reopens"] = int(sess.get("reopens", 0) or 0) + 1
            # forgetting pattern: decay frustration slightly upward
            sess["frustration"] = round(
                min(1.0, float(sess.get("frustration", 0.0) or 0.0) + 0.08), 4
            )
        elif etype == "study_session":
            secs = float(payload.get("seconds", 0) or 0)
            sess["study_seconds"] = float(sess.get("study_seconds", 0) or 0) + secs
            long["study_seconds_total"] = float(long.get("study_seconds_total", 0) or 0) + secs
        elif etype == "tutor_question":
            sess["tutor_questions"] = int(sess.get("tutor_questions", 0) or 0) + 1

        # topic familiarity: count distinct topic rooms touched
        topics_touched = set(long.get("topics_touched") or [])
        if topic_room is not None and getattr(topic_room, "name", None):
            topics_touched.add(str(topic_room.name))
            if len(topics_touched) > 50:
                topics_touched = set(list(topics_touched)[-50:])
        long["topics_touched"] = sorted(topics_touched)

        stats["session_memory"] = sess
        stats["longterm_memory"] = long
        row.stats = stats
        flag_modified(row, "stats")
    except Exception:
        # memory is best-effort; never fail the user's request over it
        pass
