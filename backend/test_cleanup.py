import unittest

import main


class RemovalCleanupTests(unittest.TestCase):
    def test_no_obsolete_routes_are_exposed(self):
        paths = {route.path.lower() for route in main.app.routes}
        self.assertFalse(any("/rl" in path or "/q-learning" in path for path in paths))

    def test_spaced_repetition_is_neutral_service(self):
        from learning.spaced_repetition import calculate_spaced_repetition_days

        self.assertEqual(calculate_spaced_repetition_days(20, 100), 2)
        self.assertEqual(calculate_spaced_repetition_days(100, 100), 21)


if __name__ == "__main__":
    unittest.main()
