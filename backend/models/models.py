from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Boolean,
    DateTime,
    Text,
    ForeignKey,
    JSON,
    UniqueConstraint,
    Index,
)

from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from database.db import Base


# =============================================================================
# CANONICAL SUBJECTS AND TOPICS
# =============================================================================

class CanonicalSubject(Base):
    """
    Canonical registry of supported subjects.
    Validates subject names across the application.
    """
    __tablename__ = "canonical_subjects"

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    name = Column(
        String(100),
        unique=True,
        nullable=False,
        index=True,
    )

    slug = Column(
        String(100),
        unique=True,
        nullable=False,
        index=True,
    )

    description = Column(
        Text,
        nullable=True,
    )

    category = Column(
        String(50),
        nullable=True,
    )

    is_active = Column(
        Boolean,
        default=True,
        index=True,
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    # Relationships
    topics = relationship(
        "CanonicalTopic",
        back_populates="subject",
        cascade="all, delete-orphan",
    )


class CanonicalTopic(Base):
    """
    Canonical registry of supported topics within subjects.
    Validates topic names and their subject associations.
    """
    __tablename__ = "canonical_topics"

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    subject_id = Column(
        Integer,
        ForeignKey("canonical_subjects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    name = Column(
        String(100),
        nullable=False,
    )

    slug = Column(
        String(100),
        nullable=False,
    )

    description = Column(
        Text,
        nullable=True,
    )

    difficulty_level = Column(
        String(20),
        nullable=True,
    )

    is_active = Column(
        Boolean,
        default=True,
        index=True,
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    # Relationships
    subject = relationship(
        "CanonicalSubject",
        back_populates="topics",
    )

    # Unique constraint: topic name must be unique within a subject
    __table_args__ = (
        UniqueConstraint("subject_id", "name", name="uq_subject_topic_name"),
        UniqueConstraint("subject_id", "slug", name="uq_subject_topic_slug"),
    )


class Skill(Base):
    __tablename__ = "skills"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)
    subject = Column(String(150), nullable=False, index=True)
    parent_skill_id = Column(Integer, ForeignKey("skills.id", ondelete="SET NULL"), nullable=True, index=True)
    canonical_topic_id = Column(Integer, ForeignKey("canonical_topics.id", ondelete="SET NULL"), nullable=True, index=True)
    difficulty_level = Column(String(20), nullable=True)
    level_metadata = Column(JSON, default=dict)
    is_active = Column(Boolean, default=True, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("subject", "name", name="uq_skill_subject_name"),
    )


class SkillPrerequisite(Base):
    __tablename__ = "skill_prerequisites"

    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="CASCADE"), primary_key=True)
    prerequisite_skill_id = Column(Integer, ForeignKey("skills.id", ondelete="CASCADE"), primary_key=True)


class QuestionSkillMapping(Base):
    __tablename__ = "question_skill_mappings"

    id = Column(Integer, primary_key=True, index=True)
    question_id = Column(Integer, ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(20), nullable=False, default="primary")
    mapping_status = Column(String(20), nullable=False, default="validated")
    confidence = Column(Float, nullable=True)
    cognitive_level = Column(String(30), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("question_id", "skill_id", name="uq_question_skill"),
    )


# =============================================================================
# USER
# =============================================================================

class User(Base):
    __tablename__ = "users"

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    username = Column(
        String(50),
        unique=True,
        nullable=False,
        index=True,
    )

    email = Column(
        String(100),
        unique=True,
        nullable=False,
        index=True,
    )

    hashed_password = Column(
        String(255),
        nullable=False,
    )

    xp = Column(
        Integer,
        default=0,
    )

    level = Column(
        Integer,
        default=1,
    )

    streak = Column(
        Integer,
        default=0,
    )

    focus_subjects = Column(
        JSON,
        default=list,
    )

    learning_goal = Column(
        String(100),
        nullable=True,
    )

    experience_level = Column(
        String(50),
        nullable=True,
    )

    preferred_style = Column(
        String(50),
        nullable=True,
    )

    daily_minutes = Column(
        Integer,
        nullable=True,
    )

    font_size = Column(
        String(10),
        nullable=True,
    )

    onboarding_done = Column(
        Boolean,
        default=False,
    )

    last_active = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    # ---------------------------------------------------------
    # Relationships
    # ---------------------------------------------------------

    quiz_attempts = relationship(
        "QuizAttempt",
        back_populates="user",
        cascade="all, delete-orphan",
    )

    mastery_records = relationship(
        "TopicMastery",
        back_populates="user",
        cascade="all, delete-orphan",
    )

    learner_memory = relationship(
        "LearnerMemory",
        back_populates="user",
        uselist=False,
        cascade="all, delete-orphan",
    )


class LearnerMemory(Base):
    __tablename__ = "learner_memory"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    stats = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    user = relationship("User", back_populates="learner_memory")


# =============================================================================
# QUESTION BANK
# =============================================================================

class Question(Base):
    __tablename__ = "questions"

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    topic = Column(
        String(100),
        nullable=False,
        index=True,
    )

    subtopic = Column(
        String(200),
        nullable=True,
        index=True,
    )

    difficulty = Column(
        String(20),
        nullable=False,
        index=True,
    )

    difficulty_score = Column(
        Float,
        default=0.5,
    )

    question_text = Column(
        Text,
        nullable=False,
    )

    options = Column(
        JSON,
        nullable=False,
    )

    correct_answer = Column(
        Integer,
        nullable=False,
    )

    explanation = Column(
        Text,
        nullable=True,
    )

    tags = Column(
        JSON,
        default=list,
    )

    estimated_time = Column(
        Integer,
        default=30,
    )

    attempts = Column(
        Integer,
        default=0,
    )

    correct_count = Column(
        Integer,
        default=0,
    )

    ai_generated = Column(
        Boolean,
        default=True,
    )

    model_used = Column(
        String(100),
        nullable=True,
    )

    primary_skill_id = Column(Integer, ForeignKey("skills.id", ondelete="SET NULL"), nullable=True, index=True)
    secondary_skill_ids = Column(JSON, default=list)
    cognitive_level = Column(String(30), nullable=True)
    skill_mapping_status = Column(String(20), nullable=False, default="pending_review")

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    __table_args__ = (
        Index("ix_questions_topic_diff", "topic", "difficulty"),
    )


# =============================================================================
# QUIZ ATTEMPTS
# =============================================================================

class QuizAttempt(Base):
    __tablename__ = "quiz_attempts"

    __table_args__ = (
        # accuracy-window + per-user analytics queries
        Index("ix_quizatt_user_created", "user_id", "created_at"),
        Index("ix_quizatt_user_correct", "user_id", "is_correct"),
    )

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    user_id = Column(
        Integer,
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    question_id = Column(
        Integer,
        ForeignKey(
            "questions.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    selected_answer = Column(
        Integer,
        nullable=True,
    )

    is_correct = Column(
        Boolean,
        nullable=True,
    )

    response_time = Column(
        Float,
        nullable=True,
    )

    confidence = Column(
        String(20),
        default="fairly_sure",
    )

    hint_used = Column(
        Boolean,
        default=False,
    )

    difficulty_at_attempt = Column(
        String(20),
        nullable=True,
    )

    topic = Column(
        String(100),
        nullable=True,
        index=True,
    )

    xp_earned = Column(
        Integer,
        default=0,
    )

    # Manual vs automatic mode tracking
    difficulty_mode = Column(
        String(20),
        default="manual",
    )

    # Idempotency token for duplicate submission prevention
    client_token = Column(
        String(100),
        nullable=True,
        index=True,
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        index=True,
    )

    # ---------------------------------------------------------
    # Relationships
    # ---------------------------------------------------------

    user = relationship(
        "User",
        back_populates="quiz_attempts",
    )

    question = relationship(
        "Question",
    )


class LearnerSkillMastery(Base):
    __tablename__ = "learner_skill_mastery"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="CASCADE"), nullable=False, index=True)
    mastery_probability = Column(Float, nullable=False)
    p_init = Column(Float, nullable=False)
    p_learn = Column(Float, nullable=False)
    p_guess = Column(Float, nullable=False)
    p_slip = Column(Float, nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    model_version = Column(String(30), nullable=False, default="bkt-v1")
    last_update = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("user_id", "skill_id", name="uq_learner_skill"),
    )


class MasteryUpdate(Base):
    __tablename__ = "mastery_updates"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="CASCADE"), nullable=False, index=True)
    attempt_id = Column(Integer, ForeignKey("quiz_attempts.id", ondelete="CASCADE"), nullable=False, index=True)
    observed_correct = Column(Boolean, nullable=False)
    prior_probability = Column(Float, nullable=False)
    posterior_probability = Column(Float, nullable=False)
    model_version = Column(String(30), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("attempt_id", "skill_id", name="uq_attempt_skill_update"),
    )


class SkillRevision(Base):
    __tablename__ = "skill_revisions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="CASCADE"), nullable=False, index=True)
    event_key = Column(String(100), nullable=False, index=True)
    last_reviewed = Column(DateTime(timezone=True), nullable=True)
    next_review = Column(DateTime(timezone=True), nullable=False, index=True)
    status = Column(String(20), nullable=False, default="scheduled")
    revision_attempts = Column(Integer, nullable=False, default=0)
    previous_outcome = Column(String(20), nullable=True)
    algorithm_version = Column(String(30), nullable=False, default="spaced-v1")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("user_id", "skill_id", "event_key", name="uq_revision_event"),
    )


class RecommendationHistory(Base):
    __tablename__ = "recommendation_history"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    skill_id = Column(Integer, ForeignKey("skills.id", ondelete="SET NULL"), nullable=True, index=True)
    recommendation_type = Column(String(30), nullable=False)
    topic = Column(String(150), nullable=False)
    reason = Column(Text, nullable=False)
    score = Column(Float, nullable=False)
    action_url = Column(String(300), nullable=True)
    status = Column(String(20), nullable=False, default="pending")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    acted_at = Column(DateTime(timezone=True), nullable=True)
    subsequent_activity = Column(JSON, default=dict)

    __table_args__ = (
        Index("ix_recommendation_user_created", "user_id", "created_at"),
    )


# =============================================================================
# LEARNING SESSIONS
# =============================================================================

class LearningSession(Base):
    """
    Tracks a contiguous learning session.
    A session groups related quiz attempts for comparing manual vs automatic modes.
    """

    __tablename__ = "learning_sessions"

    __table_args__ = (
        Index("ix_lssession_user_created", "user_id", "created_at"),
        Index("ix_lssession_user_mode", "user_id", "difficulty_mode"),
    )

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    user_id = Column(
        Integer,
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    topic = Column(
        String(100),
        nullable=True,
        index=True,
    )

    difficulty_mode = Column(
        String(20),
        default="manual",
    )

    # Session metrics
    questions_attempted = Column(
        Integer,
        default=0,
    )

    correct = Column(
        Integer,
        default=0,
    )

    accuracy = Column(
        Float,
        default=0.0,
    )

    total_time = Column(
        Float,
        default=0.0,
    )

    mastery_before = Column(
        Float,
        nullable=True,
    )

    mastery_after = Column(
        Float,
        nullable=True,
    )

    started_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    ended_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )


# =============================================================================
# TOPIC MASTERY TRACKING
# =============================================================================

class TopicMastery(Base):
    __tablename__ = "topic_mastery"

    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "topic",
            name="uq_user_topic",
        ),
    )

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    user_id = Column(
        Integer,
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    topic = Column(
        String(100),
        nullable=False,
        index=True,
    )

    mastery_score = Column(
        Float,
        default=0.0,
    )

    accuracy = Column(
        Float,
        default=0.0,
    )

    attempts = Column(
        Integer,
        default=0,
    )

    correct = Column(
        Integer,
        default=0,
    )

    last_practiced = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    next_review = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    retention_score = Column(
        Float,
        default=100.0,
    )

    streak = Column(
        Integer,
        default=0,
    )

    user = relationship(
        "User",
        back_populates="mastery_records",
    )


# =============================================================================
# DAILY ANALYTICS
# =============================================================================

class DailyStats(Base):
    __tablename__ = "daily_stats"

    __table_args__ = (
        Index("ix_dailystats_user_date", "user_id", "date"),
    )

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    user_id = Column(
        Integer,
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    date = Column(
        String(10),
        nullable=False,
        index=True,
    )

    questions_attempted = Column(
        Integer,
        default=0,
    )

    correct = Column(
        Integer,
        default=0,
    )

    accuracy = Column(
        Float,
        default=0.0,
    )

    time_spent = Column(
        Float,
        default=0.0,
    )

    xp_earned = Column(
        Integer,
        default=0,
    )

    topics_studied = Column(
        JSON,
        default=list,
    )


# =============================================================================
# GENERATED QUIZ SESSION
# =============================================================================

class GeneratedQuizSession(Base):
    """
    Stores generated quiz sessions so users can:
    - Resume unfinished quizzes
    - Prevent duplicate generation
    - Track quiz progress
    """

    __tablename__ = "quiz_sessions"

    id = Column(
        Integer,
        primary_key=True,
        index=True,
    )

    user_id = Column(
        Integer,
        ForeignKey(
            "users.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    topic = Column(
        String(100),
        nullable=False,
        index=True,
    )

    subtopic = Column(
        String(200),
        nullable=True,
    )

    difficulty = Column(
        String(20),
        nullable=False,
    )

    question_ids = Column(
        JSON,
        default=list,
    )

    completed = Column(
        Boolean,
        default=False,
    )

    current_index = Column(
        Integer,
        default=0,
    )

    score = Column(
        Integer,
        default=0,
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        index=True,
    )

# =============================================================================
# LEARNING PLATFORM  (Study Rooms -> Topic Rooms -> Content -> Tutor)
# =============================================================================

class StudyRoom(Base):
    """Level 1: a whole subject (e.g. "Data Structures & Algorithms")."""

    __tablename__ = "study_rooms"

    __table_args__ = (
        Index("ix_studyrooms_user", "user_id", "id"),
    )

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    name = Column(String(150), nullable=False)
    subject = Column(String(150), nullable=True, index=True)  # user's focus subject
    description = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    topics = relationship(
        "TopicRoom",
        back_populates="study_room",
        cascade="all, delete-orphan",
    )


class TopicRoom(Base):
    """Level 2: an intelligent learning space for one topic inside a room."""

    __tablename__ = "topic_rooms"

    __table_args__ = (
        Index("ix_topicrooms_room", "study_room_id", "id"),
        Index("ix_topicrooms_user", "user_id", "id"),
    )

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    study_room_id = Column(
        Integer,
        ForeignKey("study_rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    name = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    learning_goal = Column(String(300), nullable=True)  # e.g. "interview prep"

    status = Column(String(20), default="created")  # created|processing|ready

    # Saved-notes workflow: LearningContent rows are the working DRAFT.
    # "Save Notes" snapshots them into note_versions and sets these flags.
    notes_saved = Column(Boolean, default=False)
    notes_saved_at = Column(DateTime(timezone=True), nullable=True)
    draft_modified = Column(Boolean, default=False)   # draft differs from last save
    notes_version = Column(Integer, default=0)        # increments per save

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    study_room = relationship("StudyRoom", back_populates="topics")
    resources = relationship(
        "LearningResource",
        back_populates="topic_room",
        cascade="all, delete-orphan",
    )
    content_sections = relationship(
        "LearningContent",
        back_populates="topic_room",
        cascade="all, delete-orphan",
    )


class LearningResource(Base):
    """An uploaded file (PDF/DOCX/TXT/MD) whose text feeds RAG."""

    __tablename__ = "learning_resources"

    __table_args__ = (
        Index("ix_resources_room", "topic_room_id", "id"),
    )

    id = Column(Integer, primary_key=True, index=True)

    topic_room_id = Column(
        Integer,
        ForeignKey("topic_rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    filename = Column(String(300), nullable=False)
    file_type = Column(String(20), nullable=True)
    extracted_text = Column(Text, nullable=True)   # RAG corpus
    char_count = Column(Integer, default=0)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    topic_room = relationship("TopicRoom", back_populates="resources")


class LearningContent(Base):
    """One generated section of a topic room's study guide."""

    __tablename__ = "learning_content"

    __table_args__ = (
        Index("ix_content_room_section", "topic_room_id", "section"),
    )

    id = Column(Integer, primary_key=True, index=True)

    topic_room_id = Column(
        Integer,
        ForeignKey("topic_rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    section = Column(String(40), nullable=False)   # see SECTIONS in content.py
    title = Column(String(300), nullable=True)
    body = Column(Text, nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now())

    topic_room = relationship("TopicRoom", back_populates="content_sections")


class RagChunkEmbedding(Base):
    __tablename__ = "rag_chunk_embeddings"

    id = Column(Integer, primary_key=True, index=True)
    chunk_id = Column(String(100), nullable=False, unique=True, index=True)
    document_id = Column(String(100), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    topic_room_id = Column(Integer, ForeignKey("topic_rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    text_hash = Column(String(64), nullable=False)
    corpus_version = Column(String(64), nullable=False)
    model_name = Column(String(150), nullable=False)
    model_version = Column(String(50), nullable=False)
    vector_dimension = Column(Integer, nullable=False)
    vector = Column(JSON, nullable=False)
    source = Column(String(300), nullable=False)
    section = Column(String(100), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class TutorMessage(Base):
    """AI Tutor chat history per topic room."""

    __tablename__ = "tutor_messages"

    __table_args__ = (
        Index("ix_tutor_room", "topic_room_id", "id"),
    )

    id = Column(Integer, primary_key=True, index=True)

    topic_room_id = Column(
        Integer,
        ForeignKey("topic_rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    role = Column(String(10), nullable=False)      # "user" | "assistant"
    content = Column(Text, nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now())


class LearningEvent(Base):
    """
    Every learning interaction that feeds learner memory:
    read_notes, mark_revised, study_session, content_reopened,
    assessment_attempt, tutor_question, hint_requested, ...
    """

    __tablename__ = "learning_events"

    __table_args__ = (
        Index("ix_learningevents_user_created", "user_id", "created_at"),
        Index("ix_learningevents_room", "topic_room_id", "event_type"),
    )

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    topic_room_id = Column(Integer, nullable=True, index=True)
    topic = Column(String(200), nullable=True, index=True)

    event_type = Column(String(40), nullable=False)
    payload = Column(JSON, default=dict)
    reward_hint = Column(Float, default=0.0)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class AIRequestTrace(Base):
    __tablename__ = "ai_request_traces"

    id = Column(Integer, primary_key=True, index=True)
    request_id = Column(String(64), nullable=False, unique=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    feature = Column(String(50), nullable=False, index=True)
    provider = Column(String(30), nullable=True)
    model = Column(String(100), nullable=True)
    prompt_version = Column(String(30), nullable=True)
    retrieval_duration_ms = Column(Float, nullable=True)
    generation_duration_ms = Column(Float, nullable=True)
    total_duration_ms = Column(Float, nullable=True)
    input_tokens = Column(Integer, nullable=True)
    output_tokens = Column(Integer, nullable=True)
    validation_status = Column(String(20), nullable=False, default="pending")
    error_category = Column(String(50), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class AIEvaluationRecord(Base):
    __tablename__ = "ai_evaluation_records"

    id = Column(Integer, primary_key=True, index=True)
    trace_id = Column(String(64), ForeignKey("ai_request_traces.request_id", ondelete="CASCADE"), nullable=True, index=True)
    feature = Column(String(50), nullable=False, index=True)
    evaluation_type = Column(String(30), nullable=False, index=True)
    metrics = Column(JSON, default=dict)
    prompt_version = Column(String(30), nullable=True)
    benchmark = Column(String(100), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class NoteVersion(Base):
    """Immutable snapshot of a topic's study notes each time the user saves."""

    __tablename__ = "note_versions"

    __table_args__ = (
        Index("ix_noteversions_room", "topic_room_id", "version"),
    )

    id = Column(Integer, primary_key=True, index=True)

    topic_room_id = Column(
        Integer,
        ForeignKey("topic_rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    version = Column(Integer, nullable=False)
    sections = Column(JSON, nullable=False)   # [{section,title,body}, ...]
    instruction = Column(Text, nullable=True) # last modify instruction (if any)

    created_at = Column(DateTime(timezone=True), server_default=func.now())


class AssessmentAttempt(Base):
    """
    One "Test Yourself" attempt: generated questions, raw answers,
    graded results and score. Stored so results persist across sessions
    and feed learning progress exactly once per attempt.
    """

    __tablename__ = "assessment_attempts"

    __table_args__ = (
        Index("ix_assessatt_room_created", "topic_room_id", "created_at"),
        Index("ix_assessatt_user_created", "user_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    topic_room_id = Column(
        Integer,
        ForeignKey("topic_rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    client_token = Column(String(64), nullable=True, index=True)  # idempotency
    questions = Column(JSON, nullable=False)
    answers = Column(JSON, nullable=False)
    results = Column(JSON, nullable=False)

    gradable = Column(Integer, default=0)
    correct = Column(Integer, default=0)
    accuracy = Column(Float, nullable=True)
    ai_score = Column(Float, nullable=True)      # 0-100 blended incl. subjective
    total_time = Column(Float, default=0.0)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)
