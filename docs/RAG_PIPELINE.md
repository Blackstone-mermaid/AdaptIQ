# RAG Pipeline

Uploads are parsed to extracted text, chunked, indexed, and cached. Lexical TF-IDF/BM25 remains available. Dense retrieval supports a deterministic development embedding and optional SentenceTransformer implementation. BM25/dense can fuse with RRF; reranking is optional and bounded.

Retrieval should be ownership-filtered. Tutor citations retain source/section metadata and should only cite retrieved passages.

Corpus cache identity uses a content hash. Live embedding/reranker downloads and PostgreSQL pgvector deployment are not verified from this environment.
