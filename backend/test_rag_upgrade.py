import unittest

from ai.dense_retrieval import EmbeddingProvider, cosine_similarity
from ai.rag import _reciprocal_rank_fusion


class RAGUpgradeTests(unittest.TestCase):
    def test_dense_embeddings_are_deterministic(self):
        provider = EmbeddingProvider("test")
        first = provider.embed(["arrays and trees"])
        second = provider.embed(["arrays and trees"])
        self.assertEqual(first, second)

    def test_cosine_similarity(self):
        self.assertAlmostEqual(cosine_similarity([1.0, 0.0], [1.0, 0.0]), 1.0)

    def test_rrf_deduplicates(self):
        a = [{"source": "doc", "text": "same", "score": 1.0}]
        b = [{"source": "doc", "text": "same", "score": 0.5}, {"source": "doc", "text": "other", "score": 0.4}]
        result = _reciprocal_rank_fusion(a, b, 5)
        keys = [(row["source"], row["text"]) for row in result]
        self.assertEqual(len(keys), len(set(keys)))


if __name__ == "__main__":
    unittest.main()
