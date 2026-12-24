from dataclasses import dataclass
from typing import Iterable, Optional


@dataclass(frozen=True)
class ConversationContext:
    recent_messages: list[dict]
    objective: str
    summary: str = ""


@dataclass(frozen=True)
class LearnerContext:
    strong_skills: list[str]
    weak_skills: list[str]
    mastery: dict[str, float]
    recent_mistakes: list[str]
    goals: list[str]
    revision_history: list[str]


@dataclass(frozen=True)
class DocumentContext:
    passages: list[dict]


TEACHING_MODES = {
    "teacher": "Explain concepts clearly, connect ideas, and provide examples.",
    "revision": "Summarize known material and reinforce it with concise checks.",
    "practice": "Guide the learner through questions without immediately giving the answer.",
    "socratic": "Ask focused questions that encourage the learner to reason independently.",
}


def bounded_conversation(messages: Iterable[dict], limit: int = 10, objective: str = "") -> ConversationContext:
    recent = list(messages)[-limit:]
    summarized = " | ".join(
        f"{m.get('role','')}: {str(m.get('content',''))[:160]}"
        for m in recent[:-3]
    )
    return ConversationContext(recent_messages=recent[-3:], objective=objective[:300], summary=summarized[:1200])


def personalization_level(mastery: Optional[float]) -> str:
    if mastery is None:
        return "insufficient evidence: use fundamentals and avoid certainty"
    if mastery < 0.50:
        return "low: begin with fundamentals and misconceptions"
    if mastery < 0.75:
        return "medium: explain misconceptions and provide guided examples"
    return "high: offer deeper applications and challenging questions"


def assemble_tutor_context(
    conversation: ConversationContext,
    learner: LearnerContext,
    documents: DocumentContext,
    teaching_mode: str,
) -> str:
    mode_instruction = TEACHING_MODES.get(teaching_mode, TEACHING_MODES["teacher"])
    conversation_lines = [
        f"{m.get('role', 'user')}: {str(m.get('content', ''))[:500]}"
        for m in conversation.recent_messages
    ]
    document_lines = []
    for passage in documents.passages[:4]:
        source = passage.get("source", "unknown")
        title = passage.get("title", "")
        location = passage.get("location", "")
        document_lines.append(f"[source={source} title={title} location={location}] {str(passage.get('text',''))[:800]}")

    mastery_values = list(learner.mastery.values())
    overall = sum(mastery_values) / len(mastery_values) if mastery_values else None
    learner_block = (
        f"Mastery estimates: {learner.mastery}\n"
        f"Strong concepts: {learner.strong_skills}\n"
        f"Weak concepts: {learner.weak_skills}\n"
        f"Recent mistakes: {learner.recent_mistakes[:5]}\n"
        f"Goals: {learner.goals}\n"
        f"Revision history: {learner.revision_history[:5]}"
    )
    evidence_block = "\n".join(document_lines) if document_lines else "No retrieved document evidence."
    return (
        f"Teaching mode: {teaching_mode}. {mode_instruction}\n"
        f"Personalization: {personalization_level(overall)}\n"
        f"Conversation objective: {conversation.objective}\n"
        f"Relevant summarized history: {conversation.summary}\n"
        f"Recent conversation:\n" + "\n".join(conversation_lines) + "\n"
        f"Learner context:\n{learner_block}\n"
        f"Retrieved document evidence:\n{evidence_block}\n"
        "Separate retrieved evidence from general explanations. Cite document sources for document-specific claims. "
        "If evidence is insufficient, say so. Do not invent citations or claim mastery with certainty."
    )
