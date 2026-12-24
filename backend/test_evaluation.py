import unittest

from ai.evaluation import (
    recall_at_k,
    precision_at_k,
    mrr_at_k,
    citation_precision,
)


class EvaluationMetricsTests(unittest.TestCase):
    def test_recall_precision_at_5(self):
        relevant = {"d1", "d2"}
        retrieved = ["d0", "d1", "d3", "d2", "d4"]
        self.assertEqual(recall_at_k(relevant, retrieved, 5), 1.0)
        self.assertEqual(precision_at_k(relevant, retrieved, 5), 0.4)

    def test_mrr_at_10(self):
        groups = [
            ({"d2"}, ["d1", "d2"]),
            ({"d3"}, ["d3"]),
            ({"missing"}, ["d1"]),
        ]
        self.assertAlmostEqual(mrr_at_k(groups, 10), (0.5 + 1.0 + 0.0) / 3)

    def test_citation_precision(self):
        self.assertEqual(citation_precision(["c1", "x", "c2"], ["c1", "c2"]), 2 / 3)


if __name__ == "__main__":
    unittest.main()
