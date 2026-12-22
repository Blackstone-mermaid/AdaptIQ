# backend/main.py

# Load environment variables BEFORE any imports that use os.getenv()
from dotenv import load_dotenv
load_dotenv()

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from database.db import create_tables

from api.routes import (
    auth,
    quiz,
    analytics,
    recommendations,
    mastery,
    phi3_quiz,
    rooms,
    tutor,
    rl_evaluation,
)

# Reduce noisy asyncio logs
logging.getLogger("asyncio").setLevel(logging.CRITICAL)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Startup tasks.
    """
    # Tables are created by startup_script.py on Render
    # For local development, tables should be created manually
    print("Adaptive AI Learning Backend Ready")

    yield

    print("Backend shutting down")


app = FastAPI(
    title="Adaptive AI Learning Companion",
    description="AI-powered adaptive quiz platform using RL and Grok (xAI)",
    version="4.0.0",
    lifespan=lifespan,
)

# ─────────────────────────────────────────────────────────────
# CORS
# ─────────────────────────────────────────────────────────────

import os

FRONTEND_ORIGINS = os.getenv("FRONTEND_ORIGINS", "http://localhost:5173,http://localhost:3000")

# Parse comma-separated origins and filter empty strings
origins = [origin.strip() for origin in FRONTEND_ORIGINS.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# ─────────────────────────────────────────────────────────────
# API Routes
# ─────────────────────────────────────────────────────────────

app.include_router(
    auth.router,
    prefix="/api/auth",
    tags=["Authentication"],
)

app.include_router(
    quiz.router,
    prefix="/api/quiz",
    tags=["Quiz"],
)

app.include_router(
    analytics.router,
    prefix="/api/analytics",
    tags=["Analytics"],
)

app.include_router(
    recommendations.router,
    prefix="/api/recommendations",
    tags=["Recommendations"],
)

app.include_router(
    mastery.router,
    prefix="/api/mastery",
    tags=["Mastery"],
)

app.include_router(
    phi3_quiz.router,
    prefix="/api/phi3",
    tags=["AI Quiz Generation"],
)

app.include_router(
    rl_evaluation.router,
    prefix="/api/rl-evaluation",
    tags=["RL Evaluation"],
)

# Learning platform routes carry their own /api prefix
app.include_router(rooms.router)
app.include_router(tutor.router)


# ─────────────────────────────────────────────────────────────
# Health Checks
# ─────────────────────────────────────────────────────────────

@app.get("/")
def root():
    return {
        "message": "Adaptive AI Learning Companion API",
        "version": "4.0.0",
        "status": "running",
    }


@app.get("/api/health")
def health():
    """
    Health check with actual dependency status.
    """
    from database.db import engine, test_connection
    from datetime import datetime
    
    db_status = "unknown"
    db_details = {}
    
    try:
        db_connected = test_connection()
        if db_connected:
            db_status = "healthy"
            from database.db import DATABASE_URL
            db_type = "sqlite" if DATABASE_URL.startswith("sqlite") else "postgresql"
            db_details = {"type": db_type}
        else:
            db_status = "unhealthy"
            db_details = {"error": "Connection failed"}
    except Exception as e:
        db_status = "error"
        db_details = {"error": str(e)}
    
    # Check AI provider
    ai_status = "unknown"
    ai_details = {}
    
    try:
        from ai.grok_engine import get_all_providers
        providers = get_all_providers()
        if providers:
            available = [p for p in providers if p.get("available")]
            if available:
                ai_status = "healthy"
                ai_details = {
                    "providers": [p["provider"] for p in available],
                    "active": available[0]["provider"] if available else None,
                }
            else:
                ai_status = "unavailable"
                ai_details = {"reason": "No API keys configured"}
        else:
            ai_status = "unavailable"
            ai_details = {"reason": "No providers configured"}
    except Exception as e:
        ai_status = "error"
        ai_details = {"error": str(e)}
    
    overall_status = "healthy" if db_status == "healthy" else "degraded"
    if db_status == "error":
        overall_status = "unhealthy"
    
    return {
        "status": overall_status,
        "version": "4.0.0",
        "timestamp": datetime.utcnow().isoformat(),
        "dependencies": {
            "database": {"status": db_status, **db_details},
            "ai_provider": {"status": ai_status, **ai_details},
        },
    }


@app.get("/api/health/live")
def liveness():
    """Quick liveness check without external dependencies."""
    return {"status": "alive"}


@app.get("/api/health/ready")
def readiness():
    """Readiness check - verifies database connectivity."""
    from database.db import test_connection
    
    try:
        if test_connection():
            return {"status": "ready"}
        return {"status": "not_ready", "reason": "database_unavailable"}
    except Exception as e:
        return {"status": "not_ready", "reason": str(e)}