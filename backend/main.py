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

origins = [
    "http://localhost:5173",   # Vite
    "http://localhost:3000",   # React
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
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
    Backend health check.
    """
    return {
        "status": "healthy",
        "version": "4.0.0",
        "database": "connected",
        "ai_provider": "Grok (xAI)",
        "rl_engine": "Q-Learning Enabled",
    }