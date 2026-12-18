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

    ensure_schema_migrations()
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

# ============================================================
# Column migrations for existing databases (SQLite + Postgres)
# create_all() never ALTERs existing tables, so columns added to
# models after first deploy are applied here, idempotently.
# ============================================================

COLUMN_MIGRATIONS = [
    # (table, column, "TYPE")
    ("study_rooms", "subject", "VARCHAR(150)"),
    ("topic_rooms", "notes_saved", "BOOLEAN DEFAULT 0"),
    ("topic_rooms", "notes_saved_at", "DATETIME"),
    ("topic_rooms", "draft_modified", "BOOLEAN DEFAULT 0"),
    ("topic_rooms", "notes_version", "INTEGER DEFAULT 0"),
    ("users", "learning_goal", "VARCHAR(100)"),
    ("users", "experience_level", "VARCHAR(50)"),
    ("users", "preferred_style", "VARCHAR(50)"),
    ("users", "daily_minutes", "INTEGER"),
    ("users", "font_size", "VARCHAR(10)"),
]


def _existing_columns(conn, table: str) -> set:
    try:
        if engine.dialect.name == "sqlite":
            rows = conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
            return {r[1] for r in rows}
        rows = conn.execute(text(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name = :t"
        ), {"t": table}).fetchall()
        return {r[0] for r in rows}
    except Exception:
        return set()


def ensure_schema_migrations():
    """Add missing columns to existing tables. Never drops data."""
    try:
        with engine.begin() as conn:
            for table, column, coltype in COLUMN_MIGRATIONS:
                if column in _existing_columns(conn, table):
                    continue
                conn.execute(text(
                    f"ALTER TABLE {table} ADD COLUMN {column} {coltype}"
                ))
                print(f"migrated: {table}.{column}")
    except Exception as e:
        print(f"ensure_schema_migrations skipped: {e}")
