from dataclasses import dataclass


@dataclass(frozen=True)
class PromptTemplate:
    name: str
    version: str
    system: str
    template: str


PROMPTS = {
    "quiz_generation": PromptTemplate(
        "quiz_generation",
        "v2",
        "You are an expert quiz author. Return only one valid JSON object matching the exact schema requested.",
        """Generate exactly {count} multiple-choice questions for topic "{topic}"{subtopic}.
Difficulty: {difficulty}.
Do not repeat these questions: {existing_questions}

Return ONLY a JSON object with this exact shape:
{{
  "questions": [
    {{
      "question_text": "Clear question text",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correct_answer": 0,
      "explanation": "Why the correct answer is right",
      "topic": "{topic}",
      "subtopic": "Specific subtopic or null",
      "difficulty": "{difficulty}",
      "tags": ["tag1", "tag2"],
      "estimated_time": 30,
      "skill_mapping_status": "pending_review"
    }}
  ]
}}

Rules:
- Use the exact key name "question_text" (not "question").
- "options" must have exactly 4 unique, non-empty strings.
- "correct_answer" must be an integer 0, 1, 2, or 3.
- "difficulty" must be one of "easy", "medium", or "hard".
- "explanation" must be non-empty.
- Include "primary_skill" only when certain and set "skill_mapping_status" to "validated"; otherwise set "pending_review" and omit "primary_skill". Do not invent mappings.""",
    ),
    "tutor": PromptTemplate(
        "tutor",
        "v1",
        "You are an expert AI tutor. Return only one valid JSON object.",
        """Topic: {topic}
Mode: {mode}
Student context: {context}
Reference material: {reference_material}
Conversation: {history}
Answer the student's latest message: {message}
Ground the answer in references where possible. Return a JSON object with answer and citations fields. """,
    ),
    "answer_evaluation": PromptTemplate(
        "answer_evaluation",
        "v1",
        "You evaluate learner answers. Return only one valid JSON object.",
        """Question: {question}
Learner answer: {answer}
Return a JSON object with correct boolean and feedback fields. """,
    ),
    "document_qa": PromptTemplate(
        "document_qa",
        "v1",
        "Answer document questions from supplied context. Return only a JSON object.",
        """Context: {context}
Question: {question}
Return a JSON object with answer and citations fields. """,
    ),
    "study_summary": PromptTemplate(
        "study_summary",
        "v1",
        "Create accurate study summaries. Return only a JSON object.",
        """Document or notes: {content}
Return a JSON object with summary and key_points fields. """,
    ),
    "recommendations": PromptTemplate(
        "recommendations",
        "v1",
        "Create learner recommendations. Return only a JSON object.",
        """Learner context: {context}
Candidates: {candidates}
Return a JSON object with a recommendations array.""",
    ),
}


def get_prompt(name: str) -> PromptTemplate:
    try:
        return PROMPTS[name]
    except KeyError as exc:
        raise KeyError(f"Unknown prompt {name}") from exc


def render_prompt(name: str, **values: object) -> tuple[PromptTemplate, str]:
    prompt = get_prompt(name)
    try:
        rendered = prompt.template.format(**values)
    except KeyError as exc:
        raise ValueError(f"Missing prompt value: {exc.args[0]}") from exc
    return prompt, rendered
