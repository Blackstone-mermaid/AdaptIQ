import os
import math

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from database.db import get_db
from models.models import AIRequestTrace, AIEvaluationRecord, User
from utils.auth_utils import get_current_user


router = APIRouter(prefix="/api/developer/evaluation", tags=["AI Evaluation"])


def _developer_only(user: User) -> None:
    allowed = {
        item.strip()
        for item in os.getenv("DEVELOPER_USER_IDS", "").split(",")
        if item.strip()
    }
    if str(user.id) not in allowed:
        raise HTTPException(status_code=403, detail="Developer access required")


def _metrics(db: Session) -> dict:
    traces = db.query(AIRequestTrace).all()
    count = len(traces)
    durations = sorted(
        [float(t.total_duration_ms) for t in traces if t.total_duration_ms is not None]
    )
    p95 = durations[math.ceil(len(durations) * 0.95) - 1] if durations else None
    invalid = sum(
        1 for t in traces if t.validation_status not in ("valid", "not_applicable")
    )
    evaluations = db.query(AIEvaluationRecord).all()
    rag = [e.metrics for e in evaluations if e.evaluation_type == "rag"]
    citation = [e.metrics for e in evaluations if e.evaluation_type == "citation"]

    def mean(values):
        values = [float(v) for v in values if v is not None]
        return sum(values) / len(values) if values else None

    return {
        "evaluated_requests": count,
        "invalid_output_rate": invalid / count if count else None,
        "rag_retrieval_metrics": {
            "recall_at_5": mean([m.get("recall_at_5") for m in rag]),
            "precision_at_5": mean([m.get("precision_at_5") for m in rag]),
            "mrr_at_10": mean([m.get("mrr_at_10") for m in rag]),
        },
        "citation_precision": mean([m.get("precision") for m in citation]),
        "average_latency_ms": mean(durations),
        "p95_latency_ms": p95,
        "provider_failures": sum(1 for t in traces if t.error_category),
        "input_tokens": sum(t.input_tokens or 0 for t in traces),
        "output_tokens": sum(t.output_tokens or 0 for t in traces),
    }


@router.get("/summary")
def summary(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _developer_only(user)
    return _metrics(db)


@router.get("/metrics")
def metrics(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _developer_only(user)
    return _metrics(db)
