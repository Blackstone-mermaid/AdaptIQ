from enum import Enum
from typing import Any

from sqlalchemy.orm import Session

from models.models import TopicRoom, SkillPrerequisite, LearnerSkillMastery


class TutorTool(str, Enum):
    SEARCH_DOCUMENTS = "search_documents"
    GET_MASTERY = "get_learner_mastery"
    GET_PREREQUISITES = "get_topic_prerequisites"
    GET_REVISION = "get_revision_schedule"


ALLOWED_TOOLS = {tool.value for tool in TutorTool}


def execute_tutor_tool(
    db: Session,
    user_id: int,
    topic_id: int,
    tool: str,
) -> dict[str, Any]:
    if tool not in ALLOWED_TOOLS:
        raise PermissionError("Tool not allowed")
    topic = (
        db.query(TopicRoom)
        .filter(TopicRoom.id == topic_id, TopicRoom.user_id == user_id)
        .first()
    )
    if not topic:
        raise PermissionError("Topic is not owned by user")
    if tool == TutorTool.SEARCH_DOCUMENTS:
        from ai.rag import retrieve
        return {"passages": retrieve(db, topic_id, topic.name, k=4, method="hybrid", user_id=user_id)}
    if tool == TutorTool.GET_MASTERY:
        rows = (
            db.query(LearnerSkillMastery)
            .filter(LearnerSkillMastery.user_id == user_id)
            .all()
        )
        return {"mastery": {str(row.skill_id): row.mastery_probability for row in rows}}
    if tool == TutorTool.GET_PREREQUISITES:
        rows = db.query(SkillPrerequisite).all()
        return {"prerequisites": [[row.skill_id, row.prerequisite_skill_id] for row in rows]}
    if tool == TutorTool.GET_REVISION:
        return {"revision_schedule": []}
    return {}
