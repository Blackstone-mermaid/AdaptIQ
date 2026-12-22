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

    rl_states = relationship(
        "RLState",
        back_populates="user",
        cascade="all, delete-orphan",
    )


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

    rl_recommended_difficulty = Column(
        String(20),
        nullable=True,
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


# =============================================================================
# LEARNING SESSIONS (for proper RL evaluation)
# =============================================================================

class LearningSession(Base):
    """
    Tracks a contiguous learning session for RL evaluation.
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
# REINFORCEMENT LEARNING STATE
# =============================================================================

class RLState(Base):
    __tablename__ = "rl_states"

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
        unique=True,
        index=True,
    )

    # ---------------------------------------------------------
    # Current Learning State
    # ---------------------------------------------------------

    current_difficulty = Column(
        String(20),
        default="medium",
    )

    current_topic = Column(
        String(100),
        nullable=True,
    )

    accuracy_window = Column(
        Float,
        default=0.5,
    )

    consecutive_correct = Column(
        Integer,
        default=0,
    )

    consecutive_wrong = Column(
        Integer,
        default=0,
    )

    # ---------------------------------------------------------
    # Q-Learning Data
    # ---------------------------------------------------------

    q_table = Column(
        JSON,
        default=dict,
    )

    last_action = Column(
        String(50),
        nullable=True,
    )

    last_reward = Column(
        Float,
        default=0.0,
    )

    total_reward = Column(
        Float,
        default=0.0,
    )

    # ---------------------------------------------------------
    # RL Analytics
    # ---------------------------------------------------------

    total_answers = Column(
        Integer,
        default=0,
    )

    episodes = Column(
        Integer,
        default=0,
    )

    avg_reward = Column(
        Float,
        default=0.0,
    )

    learning_quality = Column(
        Float,
        default=0.0,
    )

    policy_confidence = Column(
        Float,
        default=0.0,
    )

    learning_stage = Column(
        String(50),
        default="Bootstrapping",
    )

    # ---------------------------------------------------------
    # Policy Versioning (for safe migration of state representation)
    # ---------------------------------------------------------

    state_encoder_version = Column(
        String(20),
        default="v2",
    )

    reward_function_version = Column(
        String(20),
        default="v1",
    )

    policy_version = Column(
        String(20),
        default="v1",
    )

    # ---------------------------------------------------------
    # Metadata
    # ---------------------------------------------------------

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    user = relationship(
        "User",
        back_populates="rl_states",
    )


# =============================================================================
# PER-USER RL PARAMETERS  (learned separately for every user)
# =============================================================================

class UserRLParams(Base):
    """
    One row per user holding that user's OWN learned RL parameters
    (alpha, gamma, epsilon, reward weights, trust offset, ...) plus the
    running statistics used to tune them.

    The Q-table ("weights") lives in RLState.q_table; both are loaded
    together when the user logs in.
    """

    __tablename__ = "user_rl_params"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )

    params = Column(JSON, default=dict)
    stats = Column(JSON, default=dict)

    version = Column(Integer, default=1)
    updates = Column(Integer, default=0)

    load_count = Column(Integer, default=0)
    last_loaded_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )


# =============================================================================
# RL EXPERIENCE LOG  (the training dataset - one row per answered question)
# =============================================================================

class RLExperience(Base):
    __tablename__ = "rl_experience_log"

    __table_args__ = (
        Index("ix_rl_exp_user_step", "user_id", "step"),
        Index("ix_rl_exp_user_created", "user_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    step = Column(Integer, default=0)

    question_id = Column(Integer, nullable=True)
    topic = Column(String(100), nullable=True, index=True)

    # (s, a, r, s')
    state_key = Column(String(20))
    action = Column(String(50))
    action_idx = Column(Integer)
    action_source = Column(String(20))
    reward = Column(Float)
    next_state_key = Column(String(20))

    # observation
    is_correct = Column(Boolean)
    response_time = Column(Float)
    confidence = Column(String(20))
    hint_used = Column(Boolean, default=False)
    difficulty_before = Column(String(20))
    difficulty_after = Column(String(20))
    accuracy_window = Column(Float)
    mastery_score = Column(Float)

    # learning signal
    q_old = Column(Float)
    q_new = Column(Float)
    td_error = Column(Float)
    alpha_used = Column(Float)
    gamma = Column(Float)
    epsilon = Column(Float)

    # full parameter set the user had AFTER this step
    params_snapshot = Column(JSON, default=dict)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        index=True,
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


class RLEvent(Base):
    """
    Every learning interaction that feeds the RL/memory layer:
    read_notes, mark_revised, study_session, content_reopened,
    assessment_attempt, tutor_question, hint_requested, ...
    """

    __tablename__ = "rl_events"

    __table_args__ = (
        Index("ix_rlevents_user_created", "user_id", "created_at"),
        Index("ix_rlevents_room", "topic_room_id", "event_type"),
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
    reward_hint = Column(Float, default=0.0)   # small shaping signal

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
    and feed learning progress / RL events exactly once per attempt.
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
