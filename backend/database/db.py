from sqlalchemy import create_engine, text
from sqlalchemy.orm import (
    DeclarativeBase,
    sessionmaker,
)
from dotenv import load_dotenv

import os

# ============================================================
# Load Environment Variables
# ============================================================

load_dotenv()

# ============================================================
# Database URL
# ============================================================

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "sqlite:///./adaptive_learning.db"
)

# Railway / Render / Heroku PostgreSQL fix
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgres://",
        "postgresql+psycopg://",
        1,
    )
elif "postgresql://" in DATABASE_URL and "+psycopg" not in DATABASE_URL:
    DATABASE_URL = DATABASE_URL.replace(
        "postgresql://",
        "postgresql+psycopg://",
        1,
    )

is_sqlite = DATABASE_URL.startswith("sqlite")

# Ensure SSL mode is required for hosted Postgres services like Neon when
# not explicitly provided in the URL. Neon requires TLS; appending
# `?sslmode=require` makes the connection secure. If the URL already
# contains sslmode or is sqlite, leave it unchanged.
if not is_sqlite and "sslmode" not in DATABASE_URL:
    if "?" in DATABASE_URL:
        DATABASE_URL = DATABASE_URL + "&sslmode=require"
    else:
        DATABASE_URL = DATABASE_URL + "?sslmode=require"

# ============================================================
# SQLAlchemy Engine
# ============================================================

engine = create_engine(
    DATABASE_URL,

    connect_args={
        "check_same_thread": False
    }
    if is_sqlite
    else {},

    pool_pre_ping=True,

    # Postgres: reuse connections instead of reconnecting per request
    **(
        {}
        if is_sqlite
        else {
            "pool_size": 5,
            "max_overflow": 10,
            "pool_recycle": 1800,
        }
    ),

    echo=os.getenv(
        "DB_ECHO",
        "false"
    ).lower() == "true",

    future=True,
)

# ============================================================
# Session Factory
# ============================================================

SessionLocal = sessionmaker(
    bind=engine,

    autocommit=False,

    autoflush=False,

    expire_on_commit=False,
)

# ============================================================
# Base ORM Class
# ============================================================

class Base(DeclarativeBase):
    pass

# ============================================================
# FastAPI Dependency
# ============================================================

def get_db():

    db = SessionLocal()

    try:
        yield db

    finally:
        db.close()

# ============================================================
# Create Tables
# ============================================================

def create_tables():
    """
    Development-only helper.

    Imports all ORM models and creates
    missing tables automatically.

    For production:
    Use Alembic migrations instead.
    """

    import models.models  # noqa: F401

    Base.metadata.create_all(
        bind=engine
    )

    ensure_indexes()


# ============================================================
# Indexes (safe on existing tables: IF NOT EXISTS)
# ============================================================

INDEX_STATEMENTS = [
    # quiz_attempts - rolling accuracy window + analytics counts
    "CREATE INDEX IF NOT EXISTS ix_quizatt_user_created ON quiz_attempts (user_id, created_at)",
    "CREATE INDEX IF NOT EXISTS ix_quizatt_user_correct ON quiz_attempts (user_id, is_correct)",
    # daily_stats - per-day lookups
    "CREATE INDEX IF NOT EXISTS ix_dailystats_user_date ON daily_stats (user_id, date)",
    # questions - quiz generation filters
    "CREATE INDEX IF NOT EXISTS ix_questions_topic_diff ON questions (topic, difficulty)",
    # rl_experience_log - dataset export / time queries
    "CREATE INDEX IF NOT EXISTS ix_rl_exp_user_created ON rl_experience_log (user_id, created_at)",
]


def ensure_indexes():
    """
    Create performance indexes idempotently.
    create_all() only affects NEW tables, so existing databases
    need this to pick up indexes added later.
    Works on SQLite and Postgres.
    """
    try:
        with engine.begin() as conn:
            for stmt in INDEX_STATEMENTS:
                conn.execute(text(stmt))
    except Exception as e:
        # Index creation must never block startup
        print(f"ensure_indexes skipped: {e}")

# ============================================================
# Health Check
# ============================================================

def test_connection():

    try:

        with engine.connect() as conn:
            conn.execute("SELECT 1")

        return True

    except Exception as e:

        print(
            f"Database connection failed: {e}"
        )

        return False