from pydantic import (
    BaseModel,
    EmailStr,
    Field,
)

from typing import (
    Optional,
    List,
    Dict,
    Any,
)

from datetime import datetime


# =============================================================================
# AUTH
# =============================================================================

class UserCreate(BaseModel):
    username: str = Field(
        min_length=3,
        max_length=50,
    )

    email: EmailStr

    password: str = Field(
        min_length=6,
        max_length=100,
    )


class UserLogin(BaseModel):
    email: EmailStr

    password: str


class Token(BaseModel):
    access_token: str

    token_type: str

    user: Optional["UserOut"] = None

    # This user's RL weights + learned parameters, loaded from the DB at login
    rl_profile: Optional[dict] = None


# =============================================================================
# USER
# =============================================================================

class UserResponse(BaseModel):
    id: int

    username: str

    email: str

    xp: int

    level: int

    streak: int

    onboarding_done: bool

    focus_subjects: List[str] = []

    learning_goal: Optional[str] = None

    experience_level: Optional[str] = None

    preferred_style: Optional[str] = None

    daily_minutes: Optional[int] = None

    font_size: Optional[str] = None

    class Config:
        from_attributes = True


UserOut = UserResponse


class OnboardingRequest(BaseModel):
    subjects: List[str] = Field(min_length=1, max_length=8)

    learning_goal: Optional[str] = None

    experience_level: Optional[str] = None

    preferred_style: Optional[str] = None

    daily_minutes: Optional[int] = Field(default=None, ge=5, le=600)


class PreferencesRequest(BaseModel):
    learning_goal: Optional[str] = None

    experience_level: Optional[str] = None

    preferred_style: Optional[str] = None

    daily_minutes: Optional[int] = Field(default=None, ge=5, le=600)

    font_size: Optional[str] = None


# =============================================================================
# QUIZ GENERATION
# =============================================================================

class QuizGenerateRequest(BaseModel):
    topic: str

    difficulty: Optional[str] = "medium"

    num_questions: Optional[int] = 10

    subtopic: Optional[str] = None


class QuestionResponse(BaseModel):
    id: int

    topic: str

    subtopic: Optional[str] = None

    difficulty: str

    question_text: str

    options: List[str]

    class Config:
        from_attributes = True


class QuizSessionResponse(BaseModel):
    session_id: int

    topic: str

    difficulty: str

    total_questions: int

    current_index: int


# =============================================================================
# ANSWER SUBMISSION
# =============================================================================

class AnswerSubmit(BaseModel):
    question_id: int

    selected_answer: int

    response_time: float

    confidence: str = "fairly_sure"

    hint_used: bool = False


class AnswerResult(BaseModel):
    correct: bool

    correct_answer: int

    explanation: Optional[str] = None

    xp_earned: int

    next_difficulty: str

    rl_action: str

    rl_reason: str

    mastery_score: float

    learning_stage: str

    policy_confidence: float

    avg_reward: float
    user: Optional[UserOut] = None
# =============================================================================
# TOPIC MASTERY
# =============================================================================

class TopicMasteryResponse(BaseModel):
    topic: str

    mastery_score: float

    accuracy: float

    attempts: int

    correct: int

    retention_score: float

    streak: int

    next_review: Optional[datetime]

    class Config:
        from_attributes = True


TopicMasteryOut = TopicMasteryResponse


# =============================================================================
# RL STATE
# =============================================================================

class RLStateResponse(BaseModel):
    current_difficulty: str

    current_topic: Optional[str] = None

    accuracy_window: float

    consecutive_correct: int

    consecutive_wrong: int

    last_action: Optional[str] = None

    last_reward: float

    total_reward: float

    total_answers: int

    episodes: int

    avg_reward: float

    learning_quality: float

    policy_confidence: float

    learning_stage: str

    epsilon: float

    alpha: float

    gamma: float


# =============================================================================
# DAILY ANALYTICS
# =============================================================================

class DailyStatsOut(BaseModel):
    date: str

    questions_attempted: int

    correct: int

    accuracy: float

    time_spent: float

    xp_earned: int

    topics_studied: List[str]


# =============================================================================
# TOP SUBJECT ANALYTICS
# =============================================================================

class SubjectAnalytics(BaseModel):
    topic: str

    attempts: int

    accuracy: float

    mastery: float

    retention: float


# =============================================================================
# ANALYTICS SUMMARY
# =============================================================================

class AnalyticsSummary(BaseModel):

    # ---------------------------------------------------------
    # Overall Performance
    # ---------------------------------------------------------

    overall_accuracy: float

    total_questions: int

    total_correct: int

    current_streak: int

    level: int

    xp: int

    avg_response_time: float

    # ---------------------------------------------------------
    # Learning Metrics
    # ---------------------------------------------------------

    retention_score: float

    topics_mastered: int

    weak_topics: List[str]

    strong_topics: List[str]

    # ---------------------------------------------------------
    # RL Metrics
    # ---------------------------------------------------------

    rl_learning_stage: str

    rl_policy_confidence: float

    rl_learning_quality: float

    rl_avg_reward: float

    # ---------------------------------------------------------
    # Charts
    # ---------------------------------------------------------

    daily_stats: List[DailyStatsOut]

    top_subjects: List[Dict[str, Any]]


# =============================================================================
# RESPONSE TIME ANALYTICS
# =============================================================================

class ResponseTimeAnalytics(BaseModel):
    topic: str

    avg_time: float

    count: int


# =============================================================================
# HEATMAP
# =============================================================================

class HeatmapResponse(BaseModel):
    data: Dict[str, int]


# =============================================================================
# RECOMMENDATIONS
# =============================================================================

class RecommendationResponse(BaseModel):
    recommended_topics: List[str]

    weak_topics: List[str]

    next_review_topics: List[str]


class RecommendationOut(BaseModel):
    type: str

    topic: str

    message: str

    reason: str

    priority: int


# =============================================================================
# MASTERY DASHBOARD
# =============================================================================

class MasteryDashboardResponse(BaseModel):
    average_mastery: float

    mastered_topics: List[Dict[str, Any]]

    weak_topics: List[Dict[str, Any]]

    total_topics: int


# =============================================================================
# RL DASHBOARD
# =============================================================================

class RLAnalyticsResponse(BaseModel):
    difficulty: str

    learning_stage: str

    total_answers: int

    episodes: int

    avg_reward: float

    learning_quality: float

    policy_confidence: float

    accuracy_window: float


Token.model_rebuild()