from typing import List, Optional

from pydantic import BaseModel, Field, model_validator


DIFFICULTIES = {"easy", "medium", "hard"}


class GeneratedQuestion(BaseModel):
    question_text: str = Field(min_length=1)
    options: List[str] = Field(min_length=4, max_length=4)
    correct_answer: int
    explanation: str = Field(min_length=1)
    topic: str = Field(min_length=1)
    subtopic: Optional[str] = None
    difficulty: str
    tags: List[str] = Field(default_factory=list)
    estimated_time: int = Field(default=30, ge=1)
    primary_skill: Optional[str] = None
    skill_mapping_status: str = "pending_review"
    mapping_confidence: Optional[float] = Field(default=None, ge=0, le=1)

    @model_validator(mode="before")
    @classmethod
    def normalize_aliases(cls, data):
        if isinstance(data, dict):
            normalized = dict(data)
            if not normalized.get("question_text") and normalized.get("question"):
                normalized["question_text"] = normalized["question"]
            if isinstance(normalized.get("difficulty"), str):
                normalized["difficulty"] = normalized["difficulty"].strip().lower()
            return normalized
        return data

    @model_validator(mode="after")
    def validate_question(self):
        if self.difficulty not in DIFFICULTIES:
            raise ValueError("difficulty must be easy, medium, or hard")
        if not 0 <= self.correct_answer < len(self.options):
            raise ValueError("correct_answer must designate an option")
        cleaned = [option.strip() for option in self.options]
        if any(not option for option in cleaned):
            raise ValueError("options must be non-empty")
        if len({option.lower() for option in cleaned}) != len(cleaned):
            raise ValueError("options must be unique")
        if not self.topic.strip():
            raise ValueError("topic is required")
        if self.skill_mapping_status not in ("validated", "pending_review"):
            raise ValueError("invalid skill mapping status")
        if self.skill_mapping_status == "validated" and not (self.primary_skill or "").strip():
            raise ValueError("validated mappings require a primary skill")
        return self


class GeneratedQuestionSet(BaseModel):
    questions: List[GeneratedQuestion]


class TutorResponse(BaseModel):
    answer: str = Field(min_length=1)
    citations: List[str] = Field(default_factory=list)


class AnswerEvaluation(BaseModel):
    correct: bool
    feedback: str = Field(min_length=1)


class DocumentSummary(BaseModel):
    summary: str = Field(min_length=1)
    key_points: List[str] = Field(default_factory=list)


class LearningRecommendation(BaseModel):
    topic: str = Field(min_length=1)
    reason: str = Field(min_length=1)
    priority: int = Field(ge=1, le=5)
