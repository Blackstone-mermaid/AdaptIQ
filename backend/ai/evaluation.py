from __future__ import annotations

from typing import Iterable, Sequence


def recall_at_k(relevant: set[str], retrieved: Sequence[str], k: int) -> float:
    if not relevant:
        return 0.0
    return len(relevant.intersection(retrieved[:k])) / len(relevant)


def precision_at_k(relevant: set[str], retrieved: Sequence[str], k: int) -> float:
    top_k = retrieved[:k]
    if not top_k:
        return 0.0
    return len(relevant.intersection(top_k)) / len(top_k)


def reciprocal_rank(relevant: set[str], retrieved: Sequence[str]) -> float:
    for index, item in enumerate(retrieved, start=1):
        if item in relevant:
            return 1.0 / index
    return 0.0


def mrr_at_k(relevant_groups: Iterable[tuple[set[str], Sequence[str]]], k: int) -> float:
    groups = list(relevant_groups)
    if not groups:
        return 0.0
    return sum(reciprocal_rank(relevant, retrieved[:k]) for relevant, retrieved in groups) / len(groups)


def citation_precision(predicted: Sequence[str], expected: Sequence[str]) -> float:
    if not predicted:
        return 0.0
    expected_set = set(expected)
    return sum(1 for citation in predicted if citation in expected_set) / len(predicted)


def answer_groundedness(answer: str, passages: Sequence[str]) -> float:
    if not answer or not passages:
        return 0.0
    normalized_answer = answer.lower()
    sentences = [sentence.strip() for sentence in answer.replace("?", ".").replace("!", ".").split(".") if sentence.strip()]
    if not sentences:
        return 0.0
    corpus = " ".join(passages).lower()
    supported = sum(1 for sentence in sentences if any(token in corpus for token in sentence.lower().split() if len(token) >= 5))
    return supported / len(sentences)
