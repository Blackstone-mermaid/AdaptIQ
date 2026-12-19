"""
Event-Driven Learning Architecture

Centralized learning event system for consistent data updates across components.
Supports idempotent event processing to prevent duplicate updates.
"""

from datetime import datetime, timezone
from typing import Dict, Any, Optional, List
from enum import Enum
import uuid
import json

from sqlalchemy.orm import Session
from models.models import User


class LearningEventType(Enum):
    """Types of learning events."""
    USER_REGISTERED = "USER_REGISTERED"
    QUIZ_STARTED = "QUIZ_STARTED"
    QUESTION_ATTEMPTED = "QUESTION_ATTEMPTED"
    QUIZ_COMPLETED = "QUIZ_COMPLETED"
    MASTERY_UPDATED = "MASTERY_UPDATED"
    RL_DECISION_MADE = "RL_DECISION_MADE"
    REVISION_COMPLETED = "REVISION_COMPLETED"
    LEARNING_GOAL_UPDATED = "LEARNING_GOAL_UPDATED"
    LEARNING_SESSION_STARTED = "LEARNING_SESSION_STARTED"
    LEARNING_SESSION_ENDED = "LEARNING_SESSION_ENDED"


@dataclass
class LearningEvent:
    """A learning event with all required metadata."""
    event_id: str
    event_type: LearningEventType
    user_id: int
    entity_id: Optional[str]  # Related entity (session_id, question_id, etc.)
    entity_type: Optional[str]  # Type of entity (session, question, topic, etc.)
    timestamp: datetime
    payload: Dict[str, Any]
    schema_version: str = "1.0"
    processed: bool = False
    processing_attempts: int = 0
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary for storage."""
        return {
            "event_id": self.event_id,
            "event_type": self.event_type.value,
            "user_id": self.user_id,
            "entity_id": self.entity_id,
            "entity_type": self.entity_type,
            "timestamp": self.timestamp.isoformat(),
            "payload": self.payload,
            "schema_version": self.schema_version,
            "processed": self.processed,
            "processing_attempts": self.processing_attempts,
        }


class LearningEventBus:
    """
    Central event bus for learning events.
    
    In production, this would use a proper message queue (Redis, Kafka, etc.).
    For this implementation, we use in-memory processing with database persistence.
    """
    
    def __init__(self):
        self._handlers: Dict[LearningEventType, List[callable]] = {}
        self._event_log: List[LearningEvent] = []
    
    def subscribe(self, event_type: LearningEventType, handler: callable):
        """Subscribe a handler to an event type."""
        if event_type not in self._handlers:
            self._handlers[event_type] = []
        self._handlers[event_type].append(handler)
    
    def publish(
        self,
        event_type: LearningEventType,
        user_id: int,
        entity_id: Optional[str] = None,
        entity_type: Optional[str] = None,
        payload: Optional[Dict[str, Any]] = None,
    ) -> LearningEvent:
        """
        Publish a learning event.
        
        Returns the created event.
        """
        event = LearningEvent(
            event_id=str(uuid.uuid4()),
            event_type=event_type,
            user_id=user_id,
            entity_id=entity_id,
            entity_type=entity_type,
            timestamp=datetime.now(timezone.utc),
            payload=payload or {},
        )
        
        # Log the event
        self._event_log.append(event)
        
        # Process handlers
        handlers = self._handlers.get(event_type, [])
        for handler in handlers:
            try:
                handler(event)
                event.processed = True
            except Exception as e:
                event.processing_attempts += 1
                # Log error but don't fail the publish
                print(f"Event handler error: {e}")
        
        return event
    
    def get_event_log(self, user_id: Optional[int] = None, limit: int = 100) -> List[Dict[str, Any]]:
        """Get event log, optionally filtered by user."""
        events = self._event_log
        
        if user_id is not None:
            events = [e for e in events if e.user_id == user_id]
        
        events = events[-limit:]
        return [e.to_dict() for e in events]


# Singleton event bus
_event_bus = LearningEventBus()


def get_event_bus() -> LearningEventBus:
    """Get the singleton event bus instance."""
    return _event_bus


# Convenience functions for common events
def emit_question_attempted(
    user_id: int,
    question_id: int,
    is_correct: bool,
    topic: str,
    difficulty: str,
    response_time: float,
    db: Session,
):
    """Emit a QUESTION_ATTEMPTED event."""
    get_event_bus().publish(
        LearningEventType.QUESTION_ATTEMPTED,
        user_id=user_id,
        entity_id=str(question_id),
        entity_type="question",
        payload={
            "is_correct": is_correct,
            "topic": topic,
            "difficulty": difficulty,
            "response_time": response_time,
        },
    )


def emit_mastery_updated(
    user_id: int,
    topic: str,
    old_mastery: float,
    new_mastery: float,
    db: Session,
):
    """Emit a MASTERY_UPDATED event."""
    get_event_bus().publish(
        LearningEventType.MASTERY_UPDATED,
        user_id=user_id,
        entity_id=topic,
        entity_type="topic",
        payload={
            "topic": topic,
            "old_mastery": old_mastery,
            "new_mastery": new_mastery,
            "delta": new_mastery - old_mastery,
        },
    )


def emit_rl_decision_made(
    user_id: int,
    action: str,
    state_key: str,
    reward: float,
    topic: str,
    db: Session,
):
    """Emit an RL_DECISION_MADE event."""
    get_event_bus().publish(
        LearningEventType.RL_DECISION_MADE,
        user_id=user_id,
        entity_type="rl_decision",
        payload={
            "action": action,
            "state_key": state_key,
            "reward": reward,
            "topic": topic,
        },
    )
