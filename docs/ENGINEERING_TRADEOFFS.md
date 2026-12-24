# Engineering Tradeoffs

- SQLAlchemy JSON vector storage is development-compatible; pgvector remains a PostgreSQL deployment step.
- Dense embedding defaults include a deterministic hash development implementation, not a semantic model claim.
- Reranking is optional and should be enabled only after model/deployment validation.
- The RAG lexical implementation remains available and avoids a forced vector dependency.
- BKT uses documented starting parameters rather than pretending small-sample values are calibrated.
- Historical/archival policy tables are migration concerns, not active execution paths.
- The repository is a cohesive engineering prototype/staging candidate, not proven production-ready.
