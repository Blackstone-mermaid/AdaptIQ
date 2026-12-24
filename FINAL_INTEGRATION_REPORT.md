# Final Integration and Portfolio Report

## Architecture

FastAPI/SQLAlchemy and React/Vite. Core components: authentication/user ownership, rooms/uploads/RAG, common LLM provider, Pydantic structured outputs, traces/evaluation, skill taxonomy/BKT, transparent recommendations, bounded tutor context/tools, dense/hybrid/rerank RAG, and skill revisions.

## Removed RL components

Active RL route/modules/models/scripts have been removed or archived by the removal migration: Q-learning, Q-tables, epsilon/explore policy code, TD-error/reward/experience execution, RL routes, and frontend RL references. Historical audit text was removed from the repository root; migration archive names remain necessary for reversible historical archival.

## Measured validation

- Backend unittest discovery: 27 tests passed.
- Frontend production build: passed with existing Vite/esbuild and bundle-size warnings.
- Backend application import: passed.
- SQLite Alembic upgrade/downgrade stages: passed in stage fixtures.
- Live providers: not tested.
- Live PostgreSQL/pgvector: not tested.
- Live multi-user document isolation: not fully integration-tested.
- Reviewed benchmark: not supplied; no retrieval-quality improvement is claimed.

## Known limitations

- Dense development fallback is deterministic/hash-based unless a real embedding model is configured.
- Reranker and SentenceTransformer live integration require model/dependency/hosted validation.
- pgvector is a PostgreSQL deployment step, not verified hosted.
- Developer role authorization is allowlist-based until a role system exists.
- Full browser/Playwright and live end-to-end workflow coverage remains incomplete.
- No 100-example reviewed benchmark or measured improvement result is claimed.
- This repository is deployable as a staging candidate, not established production-ready.

## Migration and deployment

Back up, rehearse PostgreSQL Alembic upgrade/downgrade, configure secrets/provider settings, build frontend, run migrations, and verify health/auth/uploads/tutor/quiz/revisions. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Portfolio demo

1. Register/login.
2. Create/upload document to topic room.
3. Ask a document question.
4. Inspect grounded citations/evidence.
5. Generate validated quiz.
6. Map/validate skills.
7. Attempt quiz and inspect BKT ProfilePage.
8. Review recommendations and revisions.
9. Open developer evaluation page and report only observed measurements.
