import unittest
from datetime import datetime

from learning.spaced_repetition import schedule_revision_days, next_review_date


class SpacedRepetitionTests(unittest.TestCase):
    def test_low_mastery_schedules_earlier(self):
        low = schedule_revision_days(0.2, 5, 0, True)
        high = schedule_revision_days(0.9, 5, 0, True)
        self.assertLess(low, high)

    def test_incorrect_result_shortens_interval(self):
        correct = schedule_revision_days(0.5, 5, 0, True)
        incorrect = schedule_revision_days(0.5, 5, 0, False)
        self.assertLess(incorrect, correct)

    def test_initial_attempts_schedule_one_day_by_default(self):
        self.assertEqual(schedule_revision_days(0.2, 0, 0, None), 1)

    def test_overdue_practice_returns_immediate_review(self):
        now = datetime(2026, 1, 1)
        due = next_review_date(now, 0.2, 5, 30, None)
        self.assertEqual(due, now + __import__("datetime").timedelta(days=1))


if __name__ == "__main__":
    unittest.main()
