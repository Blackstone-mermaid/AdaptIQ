from __future__ import annotations

import math
import os
import hashlib
from typing import Iterable


def cosine_similarity(left: list[float], right: list[float]) -> float:
    if not left or len(left) != len(right):
        return 0.0
    dot = sum(a * b for a, b in zip(left, right))
    norm_left = math.sqrt(sum(a * a for a in left))
    norm_right = math.sqrt(sum(b * b for b in right))
    if norm_left == 0 or norm_right == 0:
        return 0.0
    return dot / (norm_left * norm_right)


class EmbeddingProvider:
    def __init__(self, model_name: str | None = None):
        self.model_name = model_name or os.getenv("RAG_EMBEDDING_MODEL", "hash-development")
        self.model_version = os.getenv("RAG_EMBEDDING_VERSION", "v1")

    def embed(self, texts: Iterable[str]) -> list[list[float]]:
        texts = list(texts)
        if self.model_name != "hash-development":
            try:
                from sentence_transformers import SentenceTransformer
                model = SentenceTransformer(self.model_name)
                vectors = model.encode(texts, normalize_embeddings=True).tolist()
                if vectors:
                    return vectors
            except Exception:
                pass
        # Development-compatible deterministic fallback. Production deployments
        # should configure sentence-transformers or an embedding provider adapter.
        dimension = int(os.getenv("RAG_EMBEDDING_DIMENSION", "64"))
        vectors = []
        for text in texts:
            vector = [0.0] * dimension
            for token in str(text).lower().split():
                bucket = int(hashlib.sha256(token.encode("utf-8")).hexdigest(), 16) % dimension
                vector[bucket] += 1.0
            norm = math.sqrt(sum(value * value for value in vector)) or 1.0
            vectors.append([value / norm for value in vector])
        return vectors

    def model_info(self) -> dict:
        dimension = int(os.getenv("RAG_EMBEDDING_DIMENSION", "64"))
        if self.model_name != "hash-development":
            try:
                from sentence_transformers import SentenceTransformer
                dimension = SentenceTransformer(self.model_name).get_sentence_embedding_dimension()
            except Exception:
                pass
        return {
            "model_name": self.model_name,
            "model_version": self.model_version,
            "dimension": dimension,
        }
