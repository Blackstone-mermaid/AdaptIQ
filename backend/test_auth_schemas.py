import unittest

from schemas.schemas import UserCreate


class AuthSchemaTests(unittest.TestCase):
    def test_matching_passwords_validate(self):
        user = UserCreate(
            username="debuguser",
            email="debug@example.com",
            password="Debug123!",
            confirm_password="Debug123!",
        )
        self.assertEqual(user.password, user.confirm_password)

    def test_mismatched_passwords_fail(self):
        with self.assertRaises(ValueError):
            UserCreate(
                username="debuguser",
                email="debug@example.com",
                password="Debug123!",
                confirm_password="Other123!",
            )


if __name__ == "__main__":
    unittest.main()
