# AdaptIQ

AdaptIQ is an AI-enhanced personalized learning platform built with React/Vite and FastAPI/SQLAlchemy. It combines study rooms and document ingestion, grounded AI tutoring, quiz generation, Bayesian Knowledge Tracing (BKT), explainable recommendations, and skill-level spaced revision.

> Status: active development/staging prototype. Live providers, hosted PostgreSQL/pgvector, benchmark quality, and production security/deployment should be validated before a production claim.

## Product Overview

AdaptIQ provides:

- User authentication, onboarding, profiles, focus subjects, and preferences
- Study rooms and topic rooms
- Document uploads for PDF, DOCX, PPTX, TXT, and Markdown
- Extracted text, chunking, lexical TF-IDF/BM25 retrieval, dense retrieval, hybrid RRF, and optional reranking
- AI tutor grounded in retrieved passages and learner context
- AI quiz generation with Pydantic/semantic validation
- Skill taxonomy, question-to-skill mappings, learner skill mastery, BKT updates, and update history
- Transparent weighted recommendations with prerequisite gating
- Persisted spaced revision schedules and revision completion
- AI request traces and developer-facing evaluation metrics
- Profile, progress, analytics, rooms, tutor, quiz, and revision dashboard experiences

The application is not an RL/Q-learning system. Active policy code and obsolete RL endpoints/components have been removed or archived.

## Current Architecture

```text
React/Vite Frontend
        |
        | Axios /api proxy
        v
FastAPI
  |- Auth/profile/onboarding
  |- Study rooms/topics/resources/notes/assessments
  |- Quiz and attempt history
  |- Tutor context + RAG + common LLM provider
  |- Skill/BKT/recommendation/revision services
  |- Developer evaluation
        |
        v
SQLAlchemy
  |- SQLite for local development
  |- PostgreSQL-capable; pgvector is a deployment step
```

Core backend areas:

- `backend/main.py`: application entry point and router registration
- `backend/api/routes`: FastAPI API routes
- `backend/models/models.py`: SQLAlchemy models
- `backend/schemas/schemas.py`: API/Pydantic contracts
- `backend/ai/llm.py`: centralized Groq/xAI-compatible LLM adapters
- `backend/ai/prompts.py`: centralized/versioned prompts
- `backend/ai/schemas.py`: structured output schemas
- `backend/ai/rag.py`: TF-IDF/BM25/dense/hybrid retrieval
- `backend/learning/bkt.py`: BKT updates
- `backend/learning/recommendations.py`: transparent recommendation ranking
- `backend/learning/spaced_repetition.py`: revision scheduling
- `backend/learning/tutor_context.py`: bounded tutor context assembly
- `backend/api/routes/revisions.py`: revision persistence/actions
- `backend/alembic/`: migration setup and archive/removal revision

Frontend entry points:

- `frontend/src/App.jsx`: routes
- `frontend/src/pages`: application pages
- `frontend/src/components`: shared UI and Markdown/KaTeX rendering
- `frontend/src/services/api.js`: API client
- `frontend/src/context/AuthContext.jsx`: authentication state

## Technology Stack

### Frontend

- React 18
- Vite 8
- React Router
- Axios
- Recharts
- Frakt Motion
- Tailwind/PostCSS
- React Markdown, remark-math, rehype-katex
- Lucide icons

### Backend

- Python/FastAPI
- SQLAlchemy
- Pydantic
- python-jose
- Argon2/bcrypt password utilities
- httpx
- Alembic
- pypdf, python-docx, python-pptx
- Optional SentenceTransformers/CrossEncoder dependencies
- PostgreSQL/psycopg and pgvector support where configured

## New and Improved Features

### Centralized LLM foundation

- Common provider abstraction with generate, structured generation, health, and model-info operations
- Groq and xAI-compatible OpenAI-style adapters
- Environment-configurable provider/model/API credentials/temperature/tokens/timeouts/retries
- Versioned prompt registry
- Pydantic schemas for generated questions, tutor responses, answer evaluation, summaries, and recommendations
- Semantic MCQ validation: non-empty prompt, valid options, designated correct answer, explanation, topic/skill mapping, and difficulty
- Graceful provider/rate-limit/timeout handling
- API keys remain backend/environment-only

### Study notes and AI requests

- Study-note generation can use the topic name even if description and uploaded content are absent
- Topic description is optional
- Legacy notes generation has been routed toward the centralized Groq/xAI-compatible provider path
- JSON extraction accepts fenced and embedded JSON and has structured fallback/error handling
- 429 handling parses retry guidance and applies bounded retry delays
- Groq `gsk_` keys stored in `XAI_API_KEY` are normalized to Groq in existing local configurations

### Markdown and formula rendering

- Quiz questions, options, explanations, tutor text, and notes use `MarkdownMath`
- KaTeX supports inline and display math, markdown tables, code blocks, and common LaTeX delimiters
- Display equations are scrollable on narrow screens
- Markdown and formulas are not rendered as plain text

### Professional typography

- **Outfit**: logo/wordmark and geometric brand emphasis
- **Sora**: headings and interface emphasis
- **Source Sans 3**: body/UI text
- **JetBrains Mono**: code
- Google Fonts are loaded through `frontend/index.html`

### Skill taxonomy and Bayesian Knowledge Tracing

- Hierarchical skill records with subject, parent, prerequisites, difficulty metadata, and active status
- Canonical subject/topic reuse
- Question mappings with primary/secondary role, status/confidence, and cognitive level
- Uncertain mappings remain pending review rather than being arbitrarily assigned
- Learner skill mastery and immutable attempt/skill mastery-update history
- Standard BKT evidence update plus learning transition
- Configurable P(init), P(learn), P(guess), P(slip)
- Small-sample/uncertainty indicators
- Calibration endpoint: log loss, Brier score, calibration error, and constant baseline

### Recommendation engine

- Dedicated deterministic weighted ranking service
- Mastery gap, prerequisite readiness, difficulty suitability, revision urgency, goal relevance, and repetition features
- Normalized/configurable weights
- Prerequisite gate prevents advanced recommendation when readiness is insufficient
- Evidence-based reason and activity/action URL
- Recommendation history and accept/dismiss actions
- Scoring boundary can eventually be replaced by a learned ranking model

### Personalized tutor

- Existing tutor remains in place
- Separate bounded conversation, learner, and document contexts
- Teacher, revision, practice, and Socratic modes
- Mastery informs fundamentals/guided/deeper teaching style
- Room/document retrieval is ownership-filtered
- Retrieved source/title/location metadata is retained
- Prompt instructions distinguish evidence from general knowledge
- Allowlisted bounded tools for document search, mastery, prerequisites, and revision schedule

### RAG

- Existing TF-IDF/BM25 lexical retrieval remains available
- Document-aware chunks and metadata
- Corpus cache versioning uses content hash rather than total text length
- Dense embedding adapter with deterministic development fallback and optional SentenceTransformer configuration
- BM25/dense Reciprocal Rank Fusion
- Optional bounded CrossEncoder reranking
- Rag chunk embedding metadata model
- JSON-vector development storage and pgvector/PostgreSQL migration support boundary
- Retrieval configuration supports BM25, dense, hybrid, and hybrid rerank comparisons
- No retrieval improvement is claimed without a measured benchmark

### Spaced revision

- Explainable configurable scheduling formula using mastery, attempts, elapsed time, recent correctness, and importance
- Persisted per-user/per-skill schedules
- Unique scheduled-event keys prevent duplicate schedules
- Completion records outcomes and recalculates next review
- Valid skill-labelled revision attempts can update BKT
- Dashboard sections show due/upcoming/overdue/completed activity
- BKT is not represented as a complete forgetting curve

### Evaluation and observability

- Request traces for important AI operations
- Request ID, user/feature/provider/model/prompt, durations, tokens, validation status, error category, and timestamp
- Private prompts/document contents/API keys/passwords are not stored in traces
- RAG dataset format and retrieval metric helpers
- Recall@5, Precision@5, MRR@10, citation precision, and passage-groundedness helper
- Developer dashboard/metrics API is separate from ProfilePage
- Dashboard reports actual observations or no-observation states

## Local Setup

### Prerequisites

- Python 3.11+ recommended
- Node.js 18+ recommended
- A virtual environment
- Optional Groq or xAI API credentials

### 1. Backend

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

python -m pip install -r requirements.txt
copy .env.example .env  # Windows
# cp .env.example .env # macOS/Linux
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

For local SQLite, set in `backend/.env`:

```env
DATABASE_URL=sqlite:///./adaptive_learning.db
```

Do not use the example PostgreSQL URL unless it is intentionally configured.

Create/upgrade local tables:

```bash
cd backend
python create_tables.py
# or, for Alembic-managed deployments:
alembic upgrade head
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend: `http://localhost:5173`
Backend: `http://localhost:8000`
API docs: `http://localhost:8000/docs`

The Vite development server proxies `/api` to `http://localhost:8000`.

## Environment Variables

Never commit real secrets.

### Database/security

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | SQLAlchemy database URL |
| `SECRET_KEY` | Application JWT/signing secret |
| `ALGORITHM` | JWT algorithm |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token lifetime |
| `DB_ECHO` | SQL echo |
| `ENVIRONMENT` | Runtime environment |
| `LOG_LEVEL` | Logging level |

### LLM

| Variable | Purpose |
|---|---|
| `LLM_PROVIDER` | `groq` or `xai` |
| `GROQ_API_KEY` | Groq credential |
| `GROQ_MODEL` | Groq model |
| `XAI_API_KEY` | xAI credential |
| `XAI_MODEL` | xAI model |
| `LLM_MODEL` | Optional central model override |
| `LLM_TEMPERATURE` | Generation temperature |
| `LLM_MAX_TOKENS` | Maximum output tokens |
| `LLM_REQUEST_TIMEOUT` | Request timeout |
| `LLM_MAX_RETRIES` | Bounded retries |

A `gsk_` credential is a Groq key. Existing configurations that place it under `XAI_API_KEY` are normalized by the provider foundation.

### RAG

| Variable | Purpose |
|---|---|
| `RAG_EMBEDDING_MODEL` | Embedding model/provider name |
| `RAG_EMBEDDING_VERSION` | Embedding model version |
| `RAG_EMBEDDING_DIMENSION` | Development/vector dimension |
| `RAG_RERANKER_ENABLED` | Enable CrossEncoder reranking |
| `RAG_RERANKER_MODEL` | CrossEncoder model |
| `RAG_RERANK_CANDIDATES` | Candidate limit |

### BKT/recommendations/revisions

- `BKT_P_INIT`
- `BKT_P_LEARN`
- `BKT_P_GUESS`
- `BKT_P_SLIP`
- `REC_WEIGHT_MASTERY_GAP`
- `REC_WEIGHT_PREREQUISITE`
- `REC_WEIGHT_DIFFICULTY`
- `REC_WEIGHT_REVISION`
- `REC_WEIGHT_GOAL`
- `REC_WEIGHT_REPETITION`
- `SR_INITIAL_DAYS`
- `SR_BASE_DAYS`

## API Surface

Selected route groups:

- `/api/auth/*`: register, login, profile/preferences
- `/api/quiz/*`: submit, learning progress, mastery and analytics
- `/api/analytics/*`: progress/analytics
- `/api/mastery/*`: topic/skill mastery and taxonomy
- `/api/recommendations/*`: ranked activities and accept/dismiss
- `/api/revisions/*`: revision schedules/completion
- `/api/phi3/*`: quiz generation/status
- `/api/rooms/*` and `/api/topics/*`: rooms, uploads, notes, tutor and resources
- `/api/developer/evaluation/*`: developer metrics

Obsolete RL route names and active RL execution paths are not expected.

## Database Overview

Major persisted concepts:

- Users and profiles
- Questions and quiz attempts
- Learning sessions
- Topic mastery and daily analytics
- Canonical subjects/topics
- Skills/prerequisites/question skill mappings
- Learner skill mastery and mastery update history
- Revision schedules
- Recommendation history
- Study rooms/topic rooms/resources/content
- Tutor messages and learning events
- AI request traces/evaluation records
- RAG chunk embedding metadata

The current repository includes ad-hoc startup/schema helpers plus Alembic. Treat [backend/alembic/](backend/alembic/) and a backup/restored baseline as the migration path for production; do not assume `create_all()` or startup SQL is sufficient for hosted schema evolution.

## Tests

Backend:

```bash
cd backend
python -m unittest discover -p "test_*.py"
```

Current test areas include:

- LLM/provider foundation
- Pydantic/structured output
- BKT
- BKT calibration helpers
- Recommendations
- Tutor context/tool authorization
- RAG/dense/RRF
- Spaced repetition
- Evaluation metrics
- Cleanup/RL removal
- Authentication schemas

Frontend:

```bash
cd frontend
npm run build
```

Automated browser/Playwright coverage and live-provider/multi-user hosted integration suites are incomplete.

## Known limitations

- The deterministic hash embedding is a development fallback, not a claim of semantic embedding quality.
- Live SentenceTransformer/CrossEncoder model downloads and reranker quality require validation.
- PostgreSQL pgvector deployment and vector search indexes are not hosted-verified.
- A reviewed retrieval benchmark is not supplied; no measured pipeline improvement is claimed.
- BKT starting parameters are configurable defaults, not calibrated production parameters.
- Developer authorization uses configured user IDs unless replaced by a formal role system.
- Full live end-to-end and browser automation are incomplete.
- Live provider credentials and hosted database deployments must be rehearsed.

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Before deployment:

1. Back up the database.
2. Baseline/rehearse Alembic upgrade/downgrade on PostgreSQL.
3. Configure secrets in the deployment environment.
4. Configure Groq or xAI provider variables.
5. Configure CORS/frontend URLs.
6. Build the frontend.
7. Run migrations.
8. Verify auth, ownership, uploads, tutor, quiz, revisions, and health.
9. Rehearse pgvector before enabling PostgreSQL vector search.

Do not describe the application as production-ready until live-provider integration, hosted migrations, ownership/security tests, and benchmarks are complete.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [LLM Engineering](docs/LLM_ENGINEERING.md)
- [RAG Pipeline](docs/RAG_PIPELINE.md)
- [Knowledge Tracing](docs/KNOWLEDGE_TRACING.md)
- [Recommendation Engine](docs/RECOMMENDATION_ENGINE.md)
- [AI Evaluation](docs/AI_EVALUATION.md)
- [Spaced Repetition](docs/SPACED_REPETITION.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Engineering Tradeoffs](docs/ENGINEERING_TRADEOFFS.md)

## Portfolio Demo Flow

1. Register/login.
2. Create a study room/topic.
3. Upload or add learning material.
4. Generate study notes.
5. Ask the AI tutor a document-related question.
6. Inspect citations and grounded evidence.
7. Generate and complete a quiz.
8. Inspect skill mastery, evidence, and uncertainty.
9. Review recommendations and revisions.
10. Open the developer evaluation dashboard and report only recorded observations.
