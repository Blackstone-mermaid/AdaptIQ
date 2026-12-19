# backend/api/routes/auth.py

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from utils.rate_limit import rate_limit

from database.db import get_db
from models.models import User, RLState, TopicMastery
from schemas.schemas import (
    UserCreate,
    UserLogin,
    Token,
    UserOut,
    OnboardingRequest,
    PreferencesRequest,
)
from rl.profile_store import (
    get_or_create_params,
    load_rl_profile,
)
from utils.auth_utils import (
    hash_password,
    verify_password,
    create_access_token,
    get_current_user,
    validate_password_strength,
)
from utils.cache import invalidate_user as cache_invalidate_user

router = APIRouter()


def _normalize_subjects(subjects: list[str]) -> list[str]:
    """
    Clean, deduplicate, and limit focus subjects.
    """
    cleaned = []

    for subject in subjects:
        subject = subject.strip().title()

        if not subject:
            continue

        if subject not in cleaned:
            cleaned.append(subject)

    return cleaned[:8]


def _create_mastery_records(
    user_id: int,
    subjects: list[str],
    db: Session,
) -> None:
    """
    Create TopicMastery records if they do not already exist.
    """
    existing_topics = {
        row.topic
        for row in db.query(TopicMastery).filter(
            TopicMastery.user_id == user_id
        ).all()
    }

    for subject in subjects:
        if subject not in existing_topics:
            db.add(
                TopicMastery(
                    user_id=user_id,
                    topic=subject,
                    mastery_score=0.0,
                    accuracy=0.0,
                    attempts=0,
                    correct=0,
                    retention_score=100.0,
                    streak=0,
                )
            )


@router.post("/register", response_model=Token)
def register(
    user_data: UserCreate,
    _rl=Depends(rate_limit(20, 60, prefix="auth")),
    db: Session = Depends(get_db),
):
    """
    Register a new user and initialize RL state.
    """
    email = user_data.email.strip().lower()
    username = user_data.username.strip()

    existing_email = (
        db.query(User)
        .filter(User.email == email)
        .first()
    )

    if existing_email:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "success": False,
                "error": {
                    "code": "EMAIL_EXISTS",
                    "message": "An account with this email already exists. Please log in instead."
                }
            }
        )

    existing_username = (
        db.query(User)
        .filter(User.username == username)
        .first()
    )

    if existing_username:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "success": False,
                "error": {
                    "code": "USERNAME_EXISTS",
                    "message": "This username is already taken. Please choose another."
                }
            }
        )

    # Additional password validation (also handled by Pydantic)
    is_valid, error_msg = validate_password_strength(user_data.password)
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "success": False,
                "error": {
                    "code": "WEAK_PASSWORD",
                    "message": error_msg
                }
            }
        )

    user = User(
        username=username,
        email=email,
        hashed_password=hash_password(user_data.password),
        xp=0,
        level=1,
        streak=0,
        focus_subjects=[],
        onboarding_done=False,
    )

    db.add(user)
    db.flush()

    rl_state = RLState(
        user_id=user.id,
        current_difficulty="medium",
        current_topic=None,
        accuracy_window=0.5,
        consecutive_correct=0,
        consecutive_wrong=0,
        q_table={},
        last_action=None,
        last_reward=0.0,
        total_reward=0.0,
    )

    db.add(rl_state)
    db.flush()

    # every user gets their OWN learned-parameter row from day one
    get_or_create_params(db, user.id, rl_state)

    db.commit()
    db.refresh(user)

    token = create_access_token(
        {"sub": user.id}
    )

    return Token(
        access_token=token,
        token_type="bearer",
        user=UserOut.model_validate(user),
        rl_profile=load_rl_profile(db, user.id),
    )


@router.post("/login", response_model=Token)
def login(
    credentials: UserLogin,
    _rl=Depends(rate_limit(20, 60, prefix="auth")),
    db: Session = Depends(get_db),
):
    """
    Authenticate user and return JWT token.
    """

    email = credentials.email.strip().lower()

    user = (
        db.query(User)
        .filter(User.email == email)
        .first()
    )

    if (
        not user
        or not verify_password(
            credentials.password,
            user.hashed_password,
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "success": False,
                "error": {
                    "code": "INVALID_CREDENTIALS",
                    "message": "Invalid email or password"
                }
            }
        )

    token = create_access_token(
        {"sub": user.id}
    )

    # Load THIS user's saved RL weights (Q-table) and learned parameters
    # from the database. Old accounts are upgraded automatically.
    rl_profile = load_rl_profile(db, user.id)

    return Token(
        access_token=token,
        token_type="bearer",
        user=UserOut.model_validate(user),
        rl_profile=rl_profile,
    )


@router.get("/me", response_model=UserOut)
def get_me(
    current_user: User = Depends(get_current_user),
):
    """
    Return the currently authenticated user's profile.
    """
    return UserOut.model_validate(current_user)


@router.post("/onboarding", response_model=UserOut)
def complete_onboarding(
    req: OnboardingRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Save the user's chosen focus subjects during onboarding.
    Also creates TopicMastery records for those subjects.
    """

    subjects = _normalize_subjects(req.subjects)

    current_user.focus_subjects = subjects
    current_user.onboarding_done = True

    if req.learning_goal:
        current_user.learning_goal = req.learning_goal
    if req.experience_level:
        current_user.experience_level = req.experience_level
    if req.preferred_style:
        current_user.preferred_style = req.preferred_style
    if req.daily_minutes:
        current_user.daily_minutes = req.daily_minutes

    _create_mastery_records(
        current_user.id,
        subjects,
        db,
    )

    db.commit()
    db.refresh(current_user)
    cache_invalidate_user(current_user.id)

    return UserOut.model_validate(current_user)


@router.put("/subjects", response_model=UserOut)
def update_subjects(
    req: OnboardingRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Update the user's focus subjects from the profile page.
    New subjects automatically get TopicMastery records.
    """

    subjects = _normalize_subjects(req.subjects)

    current_user.focus_subjects = subjects

    _create_mastery_records(
        current_user.id,
        subjects,
        db,
    )

    db.commit()
    db.refresh(current_user)
    cache_invalidate_user(current_user.id)

    return UserOut.model_validate(current_user)


@router.put("/preferences", response_model=UserOut)
def update_preferences(
    req: PreferencesRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Update learning preferences and display settings (font size).
    All fields optional — only provided fields are changed.
    """
    if req.learning_goal is not None:
        current_user.learning_goal = req.learning_goal
    if req.experience_level is not None:
        current_user.experience_level = req.experience_level
    if req.preferred_style is not None:
        current_user.preferred_style = req.preferred_style
    if req.daily_minutes is not None:
        current_user.daily_minutes = req.daily_minutes
    if req.font_size is not None:
        current_user.font_size = req.font_size

    db.commit()
    db.refresh(current_user)
    return UserOut.model_validate(current_user)


@router.get("/subjects")
def get_subjects(
    current_user: User = Depends(get_current_user),
):
    """
    Retrieve the user's current focus subjects.
    """

    return {
        "subjects": current_user.focus_subjects or [],
        "onboarding_done": current_user.onboarding_done,
    }