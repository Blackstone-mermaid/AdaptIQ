"""
Lightweight RAG retrieval - pure Python, no numpy / no vector DB.

Builds a per-topic-room TF-IDF index over:
  * uploaded LearningResource.extracted_text
  * generated LearningContent.body sections

Chunks are ~800 chars with 120-char overlap. Queries are scored by
cosine similarity against the TF-IDF vectors. For a student-scale app
(a few documents per room) this is fast and dependency-free.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

CHUNK_SIZE = 800
CHUNK_OVERLAP = 120
_TOKEN_RE = re.compile(r"[a-z0-9]+")

# tiny in-process cache: topic_room_id -> (corpus_version, index)
_INDEX_CACHE: Dict[int, Tuple[int, Dict[str, Any]]] = {}

STOPWORDS = {
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for",
    "of", "with", "by", "is", "are", "was", "were", "be", "been", "it",
    "its", "this", "that", "these", "those", "as", "from", "not", "no",
    "do", "does", "did", "have", "has", "had", "you", "your", "we", "our",
    "they", "their", "what", "which", "who", "how", "why", "when", "where",
    "if", "then", "than", "so", "such", "can", "could", "will", "would",
    "should", "about", "into", "over", "after", "before", "between",
}


def _tokens(text: str) -> List[str]:
    return [
        t for t in _TOKEN_RE.findall((text or "").lower())
        if t not in STOPWORDS and len(t) > 1
    ]


def chunk_text(text: str, size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> List[str]:
    """Split text into overlapping chunks on paragraph/sentence-ish boundaries."""
    text = (text or "").strip()
    if not text:
        return []
    if len(text) <= size:
        return [text]

    chunks = []
    start = 0
    while start < len(text):
        end = min(start + size, len(text))
        # prefer breaking at a sentence/paragraph boundary near `end`
        if end < len(text):
            window = text[start:end]
            for sep in ("\n\n", ". ", "! ", "? ", "\n"):
                cut = window.rfind(sep)
                if cut > size * 0.5:
                    end = start + cut + len(sep)
                    break
        chunks.append(text[start:end].strip())
        if end >= len(text):
            break
        start = max(end - overlap, start + 1)
    return [c for c in chunks if c]


def _tfidf(chunks: List[str]) -> Tuple[List[Dict[str, float]], Dict[str, float]]:
    """Return (list of {term: weight} vectors, document-frequency dict)."""
    tokenized = [_tokens(c) for c in chunks]
    df: Dict[str, int] = Counter()
    for toks in tokenized:
        for term in set(toks):
            df[term] += 1

    n = max(len(chunks), 1)
    idf = {t: math.log((1 + n) / (1 + f)) + 1.0 for t, f in df.items()}

    vectors = []
    for toks in tokenized:
        tf = Counter(toks)
        vec = {t: (1.0 + math.log(c)) * idf[t] for t, c in tf.items()}
        norm = math.sqrt(sum(v * v for v in vec.values())) or 1.0
        vectors.append({t: v / norm for t, v in vec.items()})

    return vectors, idf


def _query_vector(query: str, idf: Dict[str, float]) -> Dict[str, float]:
    tf = Counter(_tokens(query))
    vec = {t: (1.0 + math.log(c)) * idf.get(t, math.log(1.0) + 1.0) for t, c in tf.items()}
    norm = math.sqrt(sum(v * v for v in vec.values())) or 1.0
    return {t: v / norm for t, v in vec.items()}


def _cosine(a: Dict[str, float], b: Dict[str, float]) -> float:
    if len(a) > len(b):
        a, b = b, a
    return sum(w * b.get(t, 0.0) for t, w in a.items())


def build_index(db, topic_room_id: int) -> Dict[str, Any]:
    """(Re)build the TF-IDF index for one topic room from DB rows."""
    from models.models import LearningResource, LearningContent

    docs: List[Dict[str, str]] = []

    for r in db.query(LearningResource).filter(
        LearningResource.topic_room_id == topic_room_id
    ).all():
        if r.extracted_text:
            docs.append({"source": f"resource:{r.filename}", "text": r.extracted_text})

    for c in db.query(LearningContent).filter(
        LearningContent.topic_room_id == topic_room_id
    ).all():
        docs.append({"source": f"note:{c.section}", "text": f"{c.title or ''}\n{c.body}"})

    chunks: List[Dict[str, str]] = []
    for d in docs:
        for ch in chunk_text(d["text"]):
            chunks.append({"source": d["source"], "text": ch})

    vectors, idf = _tfidf([c["text"] for c in chunks]) if chunks else ([], {})

    version = sum(len(d["text"]) for d in docs)
    return {"chunks": chunks, "vectors": vectors, "idf": idf, "version": version}


def get_index(db, topic_room_id: int) -> Dict[str, Any]:
    cached = _INDEX_CACHE.get(topic_room_id)
    if cached:
        idx = build_index(db, topic_room_id)
        if idx["version"] == cached[1]["version"] and len(idx["chunks"]) == len(cached[1]["chunks"]):
            return cached[1]
    idx = build_index(db, topic_room_id)
    _INDEX_CACHE[topic_room_id] = (topic_room_id, idx)
    return idx


def invalidate_index(topic_room_id: int) -> None:
    _INDEX_CACHE.pop(topic_room_id, None)


def retrieve(db, topic_room_id: int, query: str, k: int = 4) -> List[Dict[str, Any]]:
    """Return the top-k most relevant chunks for a query."""
    idx = get_index(db, topic_room_id)
    chunks = idx["chunks"]
    if not chunks:
        return []

    qv = _query_vector(query, idx["idf"])
    if not qv:
        return []

    scored = [
        (_cosine(qv, v), i)
        for i, v in enumerate(idx["vectors"])
    ]
    scored.sort(reverse=True)

    out = []
    for score, i in scored[:k]:
        if score <= 0:
            break
        out.append({
            "score": round(score, 4),
            "source": chunks[i]["source"],
            "text": chunks[i]["text"],
        })
    return out


def corpus_text(db, topic_room_id: int, max_chars: int = 12000) -> str:
    """All resource + content text, truncated - used as LLM grounding."""
    parts = []
    total = 0
    for chunk in retrieve(db, topic_room_id, "overview summary key concepts", k=50):
        parts.append(chunk["text"])
        total += len(chunk["text"])
        if total >= max_chars:
            break
    return "\n\n".join(parts)[:max_chars]
