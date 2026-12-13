"""
Persistence layer for per-user RL profiles.

* get_or_create_*   : lazily create rows (also upgrades old users)
* load_rl_profile   : called on LOGIN - loads + validates the user's weights
                      (Q-table) and learned parameters, records the load
* save_params       : persist updated parameters after each answer
* record_experience : append one row to the training dataset
* export_dataset    : rows for CSV / JSON download
"""

from __future__ import annotations

import csv
import io
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from models.models import RLState, UserRLParams, RLExperience, TopicMastery
from rl.q_learning import ACTIONS, EPSILON_START
from rl.memory import memory_summary
from rl.user_params import (
    default_params,
    default_stats,
    normalize_params,
    normalize_stats,
    params_for_display,
)


# ---------------------------------------------------------------------------
# RLState (Q-table / weights)
# ---------------------------------------------------------------------------

def get_or_create_rl_state(db: Session, user_id: int) -> RLState:
    rl = db.query(RLState).filter(RLState.user_id == user_id).first()
    if rl:
        return rl

    rl = RLState(
        user_id=user_id,
        current_difficulty="medium",
        accuracy_window=0.5,
        consecutive_correct=0,
        consecutive_wrong=0,
        q_table={},
        last_reward=0.0,
        total_reward=0.0,
        total_answers=0,
        episodes=0,
        avg_reward=0.0,
        learning_quality=0.0,
        policy_confidence=0.0,
        learning_stage="Bootstrapping",
    )
    db.add(rl)
    db.flush()
    return rl


def _validated_q_table(q_table: Any) -> Dict[str, List[float]]:
    """Drop malformed entries so a bad row can never crash a quiz."""
    clean: Dict[str, List[float]] = {}
    if not isinstance(q_table, dict):
        return clean
    for state, values in q_table.items():
        if (
            isinstance(values, list)
            and len(values) == len(ACTIONS)
            and all(isinstance(v, (int, float)) for v in values)
        ):
            clean[str(state)] = [float(v) for v in values]
    return clean


# ---------------------------------------------------------------------------
# UserRLParams
# ---------------------------------------------------------------------------

def get_or_create_params(
    db: Session,
    user_id: int,
    rl: Optional[RLState] = None,
) -> UserRLParams:
    row = db.query(UserRLParams).filter(UserRLParams.user_id == user_id).first()
    if row:
        return row

    rl = rl or get_or_create_rl_state(db, user_id)

    params = default_params()
    # Existing users who already answered questions must not restart with
    # full exploration: continue the epsilon schedule from where they are.
    answered = rl.total_answers or 0
    params["epsilon"] = round(
        max(
            params["epsilon_min"],
            params["epsilon_start"] * (params["epsilon_decay"] ** answered),
        ),
        5,
    )

    row = UserRLParams(
        user_id=user_id,
        params=params,
        stats=default_stats(rl.accuracy_window if rl.accuracy_window is not None else 0.5),
        version=params["version"],
        updates=0,
        load_count=0,
    )
    db.add(row)
    db.flush()
    return row


def save_params(row: UserRLParams, params: dict, stats: dict) -> None:
    row.params = params
    row.stats = stats
    row.version = params.get("version", 1)
    row.updates = (row.updates or 0) + 1
    flag_modified(row, "params")
    flag_modified(row, "stats")


# ---------------------------------------------------------------------------
# LOGIN: load weights + parameters
# ---------------------------------------------------------------------------

def load_rl_profile(
    db: Session,
    user_id: int,
    include_q_table: bool = False,
    mark_loaded: bool = True,
) -> Dict[str, Any]:
    """
    Loads this user's complete RL profile from the database:
      - Q-table (weights) from RLState, validated
      - learned parameters + statistics from UserRLParams, normalised

    Called when the user logs in (and by GET /api/quiz/rl-profile).
    Missing rows are created, so old accounts are upgraded automatically.
    """

    rl = get_or_create_rl_state(db, user_id)
    row = get_or_create_params(db, user_id, rl)

    # validate / repair what we just read
    clean_q = _validated_q_table(rl.q_table)
    if clean_q != (rl.q_table or {}):
        rl.q_table = clean_q
        flag_modified(rl, "q_table")

    params = normalize_params(row.params)
    stats = normalize_stats(
        row.stats,
        rl.accuracy_window if rl.accuracy_window is not None else 0.5,
    )
    if params != row.params:
        row.params = params
        flag_modified(row, "params")
    if stats != row.stats:
        row.stats = stats
        flag_modified(row, "stats")

    if mark_loaded:
        row.load_count = (row.load_count or 0) + 1
        row.last_loaded_at = datetime.now(timezone.utc)

    db.commit()

    experience_rows = (
        db.query(RLExperience).filter(RLExperience.user_id == user_id).count()
    )

    # Long-term memory: strong / weak topics from the mastery table
    mastery_rows = (
        db.query(TopicMastery).filter(TopicMastery.user_id == user_id).all()
    )
    strong_topics = [m.topic for m in mastery_rows if (m.mastery_score or 0) >= 75][:5]
    weak_topics = [
        m.topic
        for m in sorted(
            [m for m in mastery_rows if 0 < (m.mastery_score or 0) < 50],
            key=lambda x: x.mastery_score,
        )
    ][:5]

    summary: Dict[str, Any] = {
        "loaded": True,
        "user_id": user_id,
        "total_answers": rl.total_answers or 0,
        "learning_stage": rl.learning_stage,
        "current_difficulty": rl.current_difficulty,
        "q_states": len(clean_q),
        "params": params_for_display(params, stats),
        "memory": memory_summary(stats, strong_topics, weak_topics),
        "load_count": row.load_count,
        "experience_records": experience_rows,
    }

    if include_q_table:
        summary["q_table"] = clean_q
        summary["all_params"] = params

    return summary


# ---------------------------------------------------------------------------
# Dataset
# ---------------------------------------------------------------------------

def record_experience(db: Session, **fields) -> RLExperience:
    exp = RLExperience(**fields)
    db.add(exp)
    return exp


DATASET_COLUMNS = [
    "id", "user_id", "step", "created_at", "question_id", "topic",
    "state_key", "action", "action_idx", "action_source", "reward",
    "next_state_key", "is_correct", "response_time", "confidence",
    "hint_used", "difficulty_before", "difficulty_after",
    "accuracy_window", "mastery_score", "q_old", "q_new", "td_error",
    "alpha_used", "gamma", "epsilon",
]


def _row_to_dict(r: RLExperience) -> Dict[str, Any]:
    d = {c: getattr(r, c) for c in DATASET_COLUMNS}
    d["created_at"] = r.created_at.isoformat() if r.created_at else None
    d["params_snapshot"] = r.params_snapshot or {}
    return d


def export_dataset(
    db: Session,
    user_id: int,
    limit: int = 10000,
    cursor: int = 0,
) -> List[Dict[str, Any]]:
    """
    Keyset (cursor) pagination: returns rows with id > cursor,
    ordered by id. Pass the last row's id back as `cursor` for
    the next page. id order matches step order (both increment
    once per answered question).
    """
    rows = (
        db.query(RLExperience)
        .filter(
            RLExperience.user_id == user_id,
            RLExperience.id > cursor,
        )
        .order_by(RLExperience.id.asc())
        .limit(limit)
        .all()
    )
    return [_row_to_dict(r) for r in rows]


def dataset_to_csv(rows: List[Dict[str, Any]]) -> str:
    import json

    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=DATASET_COLUMNS + ["params_snapshot"])
    writer.writeheader()
    for r in rows:
        r = dict(r)
        r["params_snapshot"] = json.dumps(r.get("params_snapshot", {}))
        writer.writerow(r)
    return buf.getvalue()
