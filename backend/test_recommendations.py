import unittest

from learning.recommendations import RankCandidate, rank_candidates


class RecommendationTests(unittest.TestCase):
    def test_weak_candidate_is_practice_and_explained(self):
        rows = rank_candidates([RankCandidate(1, "Recursion", 0.3, 6, 1.0, 0.5, 0.0, 0.25, 0.6)])
        self.assertEqual(rows[0]["type"], "practice")
        self.assertIn("needs more practice", rows[0]["reason"])

    def test_strong_candidate_is_challenge(self):
        rows = rank_candidates([RankCandidate(1, "Arrays", 0.85, 8, 1.0, 0.5, 0.0, 0.25, 0.8)])
        self.assertEqual(rows[0]["type"], "challenge")

    def test_insufficient_data_case(self):
        rows = rank_candidates([RankCandidate(1, "Graphs", None, 1, 1.0, 0.5, 0.0, 0.25, 0.1)])
        self.assertEqual(rows[0]["type"], "practice")
        self.assertIn("Insufficient data", rows[0]["reason"])

    def test_prerequisite_gate(self):
        rows = rank_candidates([RankCandidate(1, "Advanced", 0.9, 10, 0.49, 1.0, 0.0, 1.0, 1.0)])
        self.assertEqual(rows, [])


if __name__ == "__main__":
    unittest.main()
