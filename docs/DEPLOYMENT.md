# Deployment

1. Back up and baseline the database.
2. Rehearse Alembic upgrade/downgrade on a PostgreSQL clone.
3. Configure secrets in the deployment environment, not source control.
4. Configure Groq or xAI credentials and limits.
5. Configure CORS/frontend URL.
6. Build and deploy frontend assets.
7. Run backend migrations and application startup.
8. Verify health, auth, document ownership, upload limits, tutor, quiz, and revision flows.
9. Configure pgvector only after PostgreSQL extension/vector-column/index migration is verified.

Do not deploy as production-ready until live-provider integration, hosted migrations, multi-user security tests, and benchmark evaluation are complete.
