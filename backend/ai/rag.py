"""
Lightweight RAG retrieval - pure Python, no numpy / no vector DB.

Builds a per-topic-room TF-IDF index over:
  * uploaded LearningResource.extracted_text
  * generated LearningContent.body sections

Chunks are ~800 chars with 120-char overlap. Queries are scored by
cosine similarity against the TF-IDF vectors. For a student-scale app
(a few documents per room) this is fast and dependency-free.

Improvements:
- Document-aware chunking preserves headings, sections, and structure
- Metadata tracking for source attribution
- Hybrid retrieval option (BM25 + semantic)
"""

from __future__ import annotations

import math
import re
import hashlib
import os
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

CHUNK_SIZE = 800
CHUNK_OVERLAP = 120
_TOKEN_RE = re.compile(r"[a-z0-9]+")

# tiny in-process cache: topic_room_id -> (corpus_version, index)
_INDEX_CACHE: Dict[int, Tuple[str, Dict[str, Any]]] = {}
_DENSE_CACHE: Dict[int, Tuple[str, Dict[str, Any]]] = {}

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


def chunk_text_with_metadata(
    text: str,
    source: str,
    section: Optional[str] = None,
    size: int = CHUNK_SIZE,
    overlap: int = CHUNK_OVERLAP,
) -> List[Dict[str, Any]]:
    """
    Document-aware chunking that preserves structure and metadata.
    
    Returns list of chunks with:
    - text: the chunk content
    - source: document identifier
    - section: section heading if available
    - metadata: additional context
    """
    text = (text or "").strip()
    if not text:
        return []
    if len(text) <= size:
        return [{
            "text": text,
            "source": source,
            "section": section,
            "metadata": {"chunk_index": 0, "total_chunks": 1},
        }]

    chunks = []
    start = 0
    chunk_index = 0
    
    # First, identify structural markers (headings, sections)
    lines = text.split('\n')
    sections = []
    current_section = section or "Introduction"
    
    for i, line in enumerate(lines):
        stripped = line.strip()
        # Detect markdown headings or capitalized section headers
        if (stripped.startswith('#') or 
            (len(stripped) < 80 and stripped.isupper() and 
             not stripped.endswith('.'))):
            current_section = stripped.lstrip('#').strip()
        sections.append((i, current_section))
    
    # Rebuild text with section markers
    section_map = {}
    for line_idx, sec_name in sections:
        section_map[line_idx] = sec_name
    
    while start < len(text):
        end = min(start + size, len(text))
        
        # Prefer breaking at sentence/paragraph boundaries
        if end < len(text):
            window = text[start:end]
            for sep in ("\n\n", ". ", "! ", "? ", "\n"):
                cut = window.rfind(sep)
                if cut > size * 0.5:
                    end = start + cut + len(sep)
                    break
        
        chunk_text = text[start:end].strip()
        
        # Determine which section this chunk belongs to
        # Estimate line number by counting newlines before start
        lines_before = text[:start].count('\n')
        chunk_section = current_section
        for line_idx, sec_name in sections:
            if line_idx <= lines_before:
                chunk_section = sec_name
        
        chunks.append({
            "text": chunk_text,
            "source": source,
            "section": chunk_section,
            "metadata": {
                "chunk_index": chunk_index,
                "total_chunks": -1,  # Will update after counting
                "char_start": start,
                "char_end": end,
            },
        })
        
        chunk_index += 1
        if end >= len(text):
            break
        start = max(end - overlap, start + 1)
    
    # Update total chunks count
    for chunk in chunks:
        chunk["metadata"]["total_chunks"] = len(chunks)
    
    return chunks


def chunk_text(text: str, size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> List[str]:
    """Legacy chunking function - kept for backward compatibility."""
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
    """(Re)build the TF-IDF index for one topic room from DB rows with metadata."""
    from models.models import LearningResource, LearningContent

    docs: List[Dict[str, str]] = []

    for r in db.query(LearningResource).filter(
        LearningResource.topic_room_id == topic_room_id
    ).all():
        if r.extracted_text:
            docs.append({
                "source": f"resource:{r.filename}",
                "text": r.extracted_text,
                "file_type": r.file_type,
            })

    for c in db.query(LearningContent).filter(
        LearningContent.topic_room_id == topic_room_id
    ).all():
        docs.append({
            "source": f"note:{c.section}",
            "text": f"{c.title or ''}\n{c.body}",
            "section": c.section,
            "title": c.title,
        })

    chunks: List[Dict[str, Any]] = []
    for d in docs:
        # Use metadata-aware chunking
        metadata_chunks = chunk_text_with_metadata(
            d["text"],
            d["source"],
            d.get("section"),
        )
        chunks.extend(metadata_chunks)

    vectors, idf = _tfidf([c["text"] for c in chunks]) if chunks else ([], {})

    canonical = "\n".join(
        f"{d['source']}|{d.get('section','')}|{d['text']}"
        for d in docs
    )
    version = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    return {"chunks": chunks, "vectors": vectors, "idf": idf, "version": version}


def get_index(db, topic_room_id: int) -> Dict[str, Any]:
    cached = _INDEX_CACHE.get(topic_room_id)
    if cached:
        idx = build_index(db, topic_room_id)
        if idx["version"] == cached[1]["version"]:
            return cached[1]
    idx = build_index(db, topic_room_id)
    _INDEX_CACHE[topic_room_id] = (topic_room_id, idx)
    return idx


def invalidate_index(topic_room_id: int) -> None:
    _INDEX_CACHE.pop(topic_room_id, None)


def retrieve(
    db,
    topic_room_id: int,
    query: str,
    k: int = 4,
    method: str = "semantic",
    user_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """
    Return the top-k most relevant chunks for a query.
    
    Methods:
    - semantic: TF-IDF cosine similarity (default)
    - bm25: BM25 ranking for keyword matching
    - hybrid: Reciprocal Rank Fusion of both methods
    """
    if user_id is not None:
        from models.models import TopicRoom
        owned = db.query(TopicRoom).filter(
            TopicRoom.id == topic_room_id,
            TopicRoom.user_id == user_id,
        ).first()
        if not owned:
            return []

    idx = get_index(db, topic_room_id)
    chunks = idx["chunks"]
    if not chunks:
        return []

    if method == "bm25":
        return _retrieve_bm25(chunks, idx["idf"], query, k)
    if method == "dense":
        dense = _dense_results(topic_room_id, chunks, query, k)
        return dense
    if method == "hybrid_rerank":
        candidate_limit = int(os.getenv("RAG_RERANK_CANDIDATES", str(max(k * 3, 20))))
        candidates = retrieve(db, topic_room_id, query, candidate_limit, "hybrid", user_id)
        from ai.reranker import CrossEncoderReranker
        reranked = CrossEncoderReranker().rerank(query, candidates)
        return reranked[:k]
    elif method == "hybrid":
        dense_results = _dense_results(topic_room_id, chunks, query, k * 2)
        bm25_results = _retrieve_bm25(chunks, idx["idf"], query, k * 2)
        return _reciprocal_rank_fusion(dense_results, bm25_results, k)
    else:
        return _retrieve_semantic(chunks, idx["vectors"], idx["idf"], query, k)


def _dense_results(topic_room_id: int, chunks: list[dict], query: str, k: int) -> list[dict]:
    from ai.dense_retrieval import EmbeddingProvider, cosine_similarity

    provider = EmbeddingProvider()
    corpus = "\n".join(chunk["text"] for chunk in chunks)
    version = hashlib.sha256(corpus.encode("utf-8")).hexdigest()
    cached = _DENSE_CACHE.get(topic_room_id)
    if cached and cached[0] == version:
        vectors = cached[1]["vectors"]
    else:
        vectors = provider.embed([chunk["text"] for chunk in chunks])
        _DENSE_CACHE[topic_room_id] = (version, {"vectors": vectors, "model": provider.model_info()})
    query_vector = provider.embed([query])[0]
    scored = [(cosine_similarity(query_vector, vector), index) for index, vector in enumerate(vectors)]
    scored.sort(reverse=True)
    out = []
    for score, index in scored[:k]:
        if score <= 0:
            continue
        out.append({
            "score": round(score, 4),
            "source": chunks[index]["source"],
            "text": chunks[index]["text"],
            "section": chunks[index].get("section"),
            "metadata": chunks[index].get("metadata", {}),
            "dense_model": provider.model_info(),
        })
    return out


def _retrieve_semantic(chunks, vectors, idf, query: str, k: int) -> List[Dict[str, Any]]:
    """TF-IDF cosine similarity retrieval."""
    qv = _query_vector(query, idf)
    if not qv:
        return []

    scored = [
        (_cosine(qv, v), i)
        for i, v in enumerate(vectors)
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
            "section": chunks[i].get("section"),
            "metadata": chunks[i].get("metadata", {}),
        })
    return out


def _retrieve_bm25(chunks, idf, query: str, k: int) -> List[Dict[str, Any]]:
    """BM25 ranking for keyword-based retrieval."""
    from collections import Counter
    
    query_tokens = Counter(_tokens(query))
    doc_lengths = [len(_tokens(c["text"])) for c in chunks]
    avg_doc_length = sum(doc_lengths) / len(doc_lengths) if doc_lengths else 1
    
    k1 = 1.5  # term saturation parameter
    b = 0.75  # length normalization parameter
    
    scored = []
    for i, chunk in enumerate(chunks):
        chunk_tokens = Counter(_tokens(chunk["text"]))
        doc_len = doc_lengths[i]
        
        score = 0
        for token, qf in query_tokens.items():
            if token in chunk_tokens:
                df = idf.get(token, 1)
                idf_score = math.log((len(chunks) + 1) / (df + 0.5))
                tf = chunk_tokens[token]
                numerator = tf * (k1 + 1)
                denominator = tf + k1 * (1 - b + b * (doc_len / avg_doc_length))
                score += idf_score * (numerator / denominator)
        
        scored.append((score, i))
    
    scored.sort(reverse=True)
    
    out = []
    for score, i in scored[:k]:
        if score > 0:
            out.append({
                "score": round(score, 4),
                "source": chunks[i]["source"],
                "text": chunks[i]["text"],
                "section": chunks[i].get("section"),
                "metadata": chunks[i].get("metadata", {}),
            })
    return out


def _reciprocal_rank_fusion(results1, results2, k: int) -> List[Dict[str, Any]]:
    """Combine two ranked lists using Reciprocal Rank Fusion."""
    k_fusion = 60  # RRF constant
    
    scores = {}
    for rank, item in enumerate(results1):
        item_key = f"{item['source']}:{item['text'][:50]}"
        scores[item_key] = scores.get(item_key, 0) + 1.0 / (k_fusion + rank + 1)
    
    for rank, item in enumerate(results2):
        item_key = f"{item['source']}:{item['text'][:50]}"
        scores[item_key] = scores.get(item_key, 0) + 1.0 / (k_fusion + rank + 1)
    
    # Sort by RRF score and return top k
    sorted_items = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    
    # Reconstruct items with combined scores
    seen = set()
    out = []
    for item_key, rrf_score in sorted_items[:k]:
        # Find the item in either results list
        for item in results1 + results2:
            key = f"{item['source']}:{item['text'][:50]}"
            if key == item_key and key not in seen:
                out.append({
                    "score": round(rrf_score, 4),
                    "source": item["source"],
                    "text": item["text"],
                    "section": item.get("section"),
                    "metadata": item.get("metadata", {}),
                })
                seen.add(key)
                break
    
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
