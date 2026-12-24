from __future__ import annotations

import time
import uuid
from contextlib import contextmanager
from typing import Iterator, Optional

from sqlalchemy.orm import Session

from models.models import AIRequestTrace


class RequestTracker:
    def __init__(
        self,
        db: Session,
        *,
        user_id: Optional[int],
        feature: str,
        provider: Optional[str] = None,
        model: Optional[str] = None,
        prompt_version: Optional[str] = None,
    ):
        self.db = db
        self.request_id = str(uuid.uuid4())
        self.started = time.perf_counter()
        self.retrieval_ms: Optional[float] = None
        self.generation_ms: Optional[float] = None
        self.trace = AIRequestTrace(
            request_id=self.request_id,
            user_id=user_id,
            feature=feature,
            provider=provider,
            model=model,
            prompt_version=prompt_version,
            validation_status="pending",
        )
        db.add(self.trace)

    @contextmanager
    def phase(self, name: str) -> Iterator[None]:
        started = time.perf_counter()
        try:
            yield
        finally:
            duration = (time.perf_counter() - started) * 1000
            if name == "retrieval":
                self.retrieval_ms = duration
            elif name == "generation":
                self.generation_ms = duration

    def finish(
        self,
        *,
        validation_status: str,
        input_tokens: Optional[int] = None,
        output_tokens: Optional[int] = None,
        error_category: Optional[str] = None,
    ) -> str:
        self.trace.retrieval_duration_ms = self.retrieval_ms
        self.trace.generation_duration_ms = self.generation_ms
        self.trace.total_duration_ms = (time.perf_counter() - self.started) * 1000
        self.trace.input_tokens = input_tokens
        self.trace.output_tokens = output_tokens
        self.trace.validation_status = validation_status
        self.trace.error_category = error_category
        self.db.commit()
        return self.request_id
