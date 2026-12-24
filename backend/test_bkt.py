import unittest

from learning.bkt import BKTParameters, update_probability


class BKTTests(unittest.TestCase):
    def setUp(self):
        self.params = BKTParameters(p_init=0.2, p_learn=0.1, p_guess=0.2, p_slip=0.1)

    def test_correct_answer_increases_mastery(self):
        posterior = update_probability(0.3, True, self.params)
        self.assertGreater(posterior, 0.3)

    def test_incorrect_answer_decreases_or_does_not_increase(self):
        posterior = update_probability(0.8, False, self.params)
        self.assertLess(posterior, 0.8)

    def test_probability_bounds(self):
        for correct in (True, False):
            for prior in (0.001, 0.999):
                posterior = update_probability(prior, correct, self.params)
                self.assertGreaterEqual(posterior, 0.001)
                self.assertLessEqual(posterior, 0.999)


if __name__ == "__main__":
    unittest.main()
