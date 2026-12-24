# Architecture

AdaptIQ uses React/Vite in the frontend and FastAPI/SQLAlchemy in the backend.

```text
React/Vite
  -> FastAPI routes
     -> Auth/user ownership
     -> Quiz/session/mastery services
     -> BKT + skill/recommendation/revision services
     -> Tutor context -> RAG -> LLM provider
     -> SQLAlchemy/SQLite or PostgreSQL
```

Important boundaries:

- Tutor and quiz generation use the common LLM provider interface.
- RAG uses lexical BM25 and dense/hybrid retrieval; reranking is optional.
- BKT is additive to quiz history and separate from topic mastery.
- Recommendations consume real learner/mastery/prerequisite data.
- Revision schedules are persisted and linked to skills.
- Developer evaluation routes are separate from ProfilePage.

The repository contains migration/configuration boundaries but not a verified hosted PostgreSQL/pgvector deployment.
