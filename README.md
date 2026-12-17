# 🧠 AdaptIQ — AI-Powered Adaptive Learning Platform

> Python 3.11/3.12/3.13 · Windows 32-bit + 64-bit · No numpy · No passlib · No Ollama

---

## 🚀 Setup & Run

### Step 1 — Backend

```bash
cd adaptive-learning/backend

python -m venv venv
venv\Scripts\activate          # Windows
# source venv/bin/activate     # Mac/Linux

pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

You should see:
```
✅ Database tables ready
INFO: Application startup complete.
```

> **Note on Windows shutdown:** When you press Ctrl+C you may see a `CancelledError` — this is **normal** Windows asyncio shutdown behavior, not a real error. Use `python run.py` instead of uvicorn directly to suppress it.

### Step 2 — Frontend

```bash
cd adaptive-learning/frontend
npm install
npm run dev
```

Open **http://localhost:5173** — register an account and start learning.

---

## 🤖 Enable AI Quiz Generation (Groq / xAI)

The engine supports **both** providers (OpenAI-compatible APIs, `httpx` only):

| Key prefix | Provider | Get a key |
|---|---|---|
| `gsk-...` | **Groq** | https://console.groq.com |
| `xai-...` | **xAI Grok** | https://console.x.ai |

Put the key in `backend/.env` as `XAI_API_KEY` (auto-detected by prefix) or
set `GROQ_API_KEY` explicitly. Optional: `GROQ_MODEL` (default
`openai/gpt-oss-120b`), `XAI_MODEL`.

1. Run `python test_grok.py` inside `backend/` — it prints the real error if anything is wrong
2. Restart the backend
3. `GET /api/phi3/status` shows the active provider, model and last error

Without a key (or if the provider is unreachable) the app falls back to
template questions; the API response then contains `ai_source` and
`ai_error` telling you exactly why.

---

## 🧠 Learner Memory (short-term + long-term)

The agent no longer treats every question as independent — it maintains **two
memories per user** (stored inside `user_rl_params.stats`, no schema change):

**Short-term memory (session)** — resets after 45 min idle:
rolling session accuracy, hint count, and a *frustration* level (EMA of
wrong answers, hint use and rapid guessing).

**Long-term memory (profile)** — persists across days:
learning rate (mastery growth per answer), hint tendency, spaced-repetition
recall rate, confidence calibration, session count, plus strong/weak topics
from the mastery table (knowledge tracing).

### State (v2)

```
state = accuracy(3) × mastery(3) × difficulty(3)
        × momentum(3) × frustration(2) × familiarity(2)
      = 324 states   (was 27)
```

Key format `a_m_d_mo_fr_fa` (e.g. `2_2_2_2_0_1`) — see `backend/rl/memory.py`.

### Reward

```
reward ≈ correctness + speed + streak + confidence   (engagement ~20%)
       + w_learning_gain × mastery_delta              (learning gain ~40%)
       + w_retention on due reviews                   (retention ~30%)
       − w_frustration penalties / hint penalties     (efficiency ~10%)
```

Weights live in each user's own params (`w_learning_gain`, `w_retention`,
`w_frustration`), so the reward shape is per-user too.

### Auto difficulty

Quiz generation accepts `difficulty: "auto"` — the backend resolves it from
the user's RL state (current difficulty ± one step based on rolling accuracy).
The Quiz setup screen defaults to **Auto**.

Memory is visible via `GET /api/quiz/rl-state` (`memory`, `state_features`)
and inside `rl_profile.memory` on login/register.

---

## 🧠 Per-user RL (every user learns separately)

Each user owns their own:

| What | Stored in | Learned how |
|---|---|---|
| Q-table (the "weights") | `rl_states.q_table` | Bellman update after every answer |
| alpha (learning rate) | `user_rl_params.params` | shrinks per (state, action) visit; raised/lowered from the user's own TD-error level |
| gamma (look-ahead) | `user_rl_params.params` | higher for predictable users, lower for erratic ones |
| epsilon (exploration) | `user_rl_params.params` | decays per user; bumps back up if the user's accuracy suddenly drops |
| reward weights | `user_rl_params.params` | speed threshold = faster than *your own* pace; confidence bonus / over-confidence penalty = from your own calibration |
| RL-vs-rules trust | `user_rl_params.params.rl_trust_offset` | compares reward after RL-chosen vs rule-overridden decisions |

**Dataset:** every answered question appends one row to `rl_experience_log`
(state, action, action source, reward, next state, TD error, alpha/gamma/epsilon used,
and the full parameter set after the step).
Download it: `GET /api/quiz/rl-dataset?format=csv` (or `json`).

**Login:** `POST /api/auth/login` loads and validates the user's Q-table and parameters
and returns a summary in `rl_profile`. `GET /api/quiz/rl-profile[?include_q_table=true]`
reloads it any time. Existing accounts are upgraded automatically.

New tables are created on startup (`startup_script.py` now creates any missing table).
Verify with `python test_rl_personalization.py`.

---

## 📋 Requirements

| Tool    | Minimum |
|---------|---------|
| Python  | 3.11, 3.12, or 3.13 |
| Node.js | 18+     |
| npm     | 8+      |

---

## 📁 Project Structure

```
adaptive-learning/
├── backend/
│   ├── main.py                    # FastAPI entry point
│   ├── run.py                     # Windows-friendly launcher (suppresses Ctrl+C noise)
│   ├── requirements.txt           # 9 packages, all pure-wheel
│   ├── .env                       # HF_API_TOKEN, SECRET_KEY, AI_MODE
│   ├── download_model.py          # One-time local model downloader
│   ├── ai/
│   │   ├── grok_engine.py         # Groq/xAI: quiz gen + study notes + assessments + tutor chat
│   │   └── rag.py                 # Pure-Python TF-IDF retrieval over room corpus
│   ├── api/routes/
│   │   ├── auth.py                # Register, login, onboarding, subjects
│   │   ├── quiz.py                # Answer submit + full RL pipeline
│   │   ├── phi3_quiz.py           # Quiz session generation (Grok)
│   │   ├── analytics.py           # Summary, heatmap, response times
│   │   ├── recommendations.py
│   │   └── mastery.py
│   ├── rl/
│   │   └── q_learning.py          # Pure-Python Q-Learning (no numpy)
│   ├── models/models.py           # ORM tables (users, quiz, RL + rooms/topics/content/tutor/events)
│   ├── utils/
│   │   ├── rate_limit.py          # Sliding-window rate limiter (no deps)
│   │   └── cache.py               # TTL cache, per-user invalidation
│   ├── schemas/schemas.py         # Pydantic v2
│   └── database/db.py             # Engine + Base + create_tables()
│
└── frontend/
    └── src/pages/
        ├── OnboardingPage.jsx     # Pick focus subjects on first login
        ├── DashboardPage.jsx      # KPIs + RL panel + dynamic charts
        ├── QuizPage.jsx           # Setup → Generate → Quiz → Results
        ├── AnalyticsPage.jsx      # 6 charts: radar, heatmap, bar, line
        ├── ProgressPage.jsx       # XP, badges, subject mastery
        └── ProfilePage.jsx        # Manage subjects (AI validated)
```

---

## 🔧 backend/.env

```env
# Database (SQLite default, change to PostgreSQL for deployment)
DATABASE_URL=sqlite:///./adaptive_learning.db

# Security — change this in production!
SECRET_KEY=change-this-to-a-long-random-string

# Grok (xAI) — key from https://console.x.ai
XAI_API_KEY=
XAI_MODEL=grok-4.3
AI_TIMEOUT=90
AI_MAX_RETRIES=3
```

---

## ⚡ Q-Learning RL (what was fixed)

The RL engine correctly implements:
- **Bellman equation**: `Q(s,a) += α[r + γ·maxQ(s',a') - Q(s,a)]` with distinct next-state
- **Epsilon decay**: 0.30 → 0.05 over ~350 answers
- **Pre-increment rewards**: streaks captured before updating counters
- **SQLAlchemy safety**: Q-table returned as new dict + `flag_modified()`
- **Rule overrides**: 5-streak→increase, 3-wrong→revision, low-acc→decrease

---


## 🏛️ Learning Platform (Study Rooms → AI Tutor)

```
Study Room (subject) → Topic Room → upload PDF/DOCX/PPTX/TXT
        → RAG + LLM generates 11 study sections (concept → summary)
        → Learn → "Test Yourself" (MCQ/TF/fill-up/subjective/case/coding/interview)
        → RL events feed memory → adaptive revision plan → AI Tutor chat
```

- **RAG:** `ai/rag.py` — chunking + TF-IDF cosine retrieval, zero extra deps.
- **Notes:** `POST /api/topics/{id}/generate-notes` → `learning_content` rows.
- **Assessments:** `POST /api/topics/{id}/assessments` + `/submit` — auto-grades
  MCQ/True-False, self-review for the rest; updates `topic_mastery` + RL memory.
- **RL events:** `POST /api/topics/{id}/events` — read_notes, mark_revised,
  study_session(seconds), content_reopened, tutor_question, etc.
- **Revision engine:** `GET /api/topics/{id}/revision-plan` — what/when/how
  much/how hard from mastery + spaced repetition + forgetting signals.
- **AI Tutor:** `POST /api/topics/{id}/tutor/chat` — modes: doubt, explain,
  hint, examples, oral revision, mock interview, next steps.
- **Analytics:** `GET /api/analytics/learning` — subject/topic rollup + study time.

## ⚡ Performance & Protection

| Feature | Where | Details |
|---|---|---|
| Rate limiting | `utils/rate_limit.py` | Sliding-window per IP: auth 10/min, quiz submit 300/min, AI generate 10/min → `429` + `Retry-After` |
| TTL cache | `utils/cache.py` | In-memory cache on analytics/summary, heatmap, mastery, recommendations, rl-state; auto-invalidated per user on every answer |
| DB indexes | `models.py` + `db.py::ensure_indexes` | Composite indexes on `quiz_attempts(user_id,created_at)`, `(user_id,is_correct)`, `daily_stats(user_id,date)`, `questions(topic,difficulty)`, `rl_experience_log(user_id,created_at)` — created idempotently at startup |
| Cursor pagination | `/api/quiz/rl-dataset`, `/api/mastery/` | Keyset pagination via `?cursor=<last_id>&limit=N`, returns `next_cursor` |
| N+1 fixes | `analytics.py` | Summary: 14 daily queries → 1; heatmap: 84 queries → 1 `GROUP BY` |
| Connection pool | `db.py` | `pool_size=5, max_overflow=10, pool_recycle=1800` for Postgres |

> Cache & rate limiter are in-process (single worker). For multi-worker
> production, back them with Redis.

---

## 🌐 Deploy Free

| Service | What |
|---------|------|
| [Vercel](https://vercel.com) | Frontend |
| [Render](https://render.com) | Backend |
| [Neon](https://neon.tech) | PostgreSQL database |
