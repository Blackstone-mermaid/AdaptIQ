import os


class CrossEncoderReranker:
    def __init__(self):
        self.model_name = os.getenv("RAG_RERANKER_MODEL", "")
        self.model_version = os.getenv("RAG_RERANKER_VERSION", "v1")
        self.enabled = os.getenv("RAG_RERANKER_ENABLED", "false").lower() == "true"

    def rerank(self, query: str, candidates: list[dict]) -> list[dict]:
        if not self.enabled:
            return candidates
        if not self.model_name:
            return candidates
        try:
            from sentence_transformers import CrossEncoder
            reranker = CrossEncoder(self.model_name)
            scores = reranker.predict([[query, item.get("text", "")] for item in candidates])
            ranked = []
            for item, score in zip(candidates, scores):
                copy = dict(item)
                copy["rerank_score"] = float(score)
                ranked.append(copy)
            return sorted(ranked, key=lambda item: (-item["rerank_score"], item["source"], item["text"][:50]))
        except Exception:
            # Reranker failures must not make retrieval unavailable.
            return candidates
