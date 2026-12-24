import unittest
from unittest.mock import Mock

from learning.tutor_context import (
    ConversationContext,
    LearnerContext,
    DocumentContext,
    assemble_tutor_context,
    bounded_conversation,
)
from learning.tutor_tools import execute_tutor_tool


class TutorContextTests(unittest.TestCase):
    def test_context_is_bounded_and_separated(self):
        messages = [{"role": "user", "content": str(i)} for i in range(20)]
        conversation = bounded_conversation(messages, limit=5)
        prompt = assemble_tutor_context(
            conversation,
            LearnerContext([], ["Recursion"], {}, ["Arrays"], ["exam_prep"], []),
            DocumentContext([{"source": "resource:test.pdf", "text": "Evidence"}]),
            "teacher",
        )
        self.assertLessEqual(len(conversation.recent_messages), 3)
        self.assertIn("Learner context:", prompt)
        self.assertIn("Retrieved document evidence:", prompt)

    def test_low_mastery_personalization_is_fundamental(self):
        prompt = assemble_tutor_context(
            ConversationContext([], "learn recursion"),
            LearnerContext([], ["Recursion"], {"Recursion": 0.2}, [], [], []),
            DocumentContext([]),
            "teacher",
        )
        self.assertIn("low: begin with fundamentals", prompt)

    def test_tools_reject_unknown_operation_and_unowned_topic(self):
        db = Mock()
        query = Mock()
        query.filter.return_value.first.return_value = None
        db.query.return_value = query
        with self.assertRaises(PermissionError):
            execute_tutor_tool(db, user_id=1, topic_id=99, tool="unrestricted_database")
        with self.assertRaises(PermissionError):
            execute_tutor_tool(db, user_id=1, topic_id=99, tool="get_learner_mastery")


if __name__ == "__main__":
    unittest.main()
