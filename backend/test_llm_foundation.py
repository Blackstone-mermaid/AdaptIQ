import os
import unittest

from ai.llm import LLMConfig, GroqAdapter, XAIAdapter, get_provider, load_config
from ai.prompts import get_prompt, render_prompt
from ai.schemas import GeneratedQuestionSet, TutorResponse
from pydantic import ValidationError


class LLMFoundationTests(unittest.TestCase):
    def test_provider_factory_selects_configured_adapter(self):
        groq = LLMConfig("groq", "model", "key", "https://groq.example", 0.4, 100, 10, 2)
        xai = LLMConfig("xai", "model", "key", "https://xai.example", 0.4, 100, 10, 2)
        self.assertIsInstance(get_provider(groq), GroqAdapter)
        self.assertIsInstance(get_provider(xai), XAIAdapter)

    def test_config_uses_environment(self):
        os.environ["LLM_PROVIDER"] = "groq"
        os.environ["GROQ_API_KEY"] = "test-key"
        os.environ["LLM_MODEL"] = "test-model"
        config = load_config()
        self.assertEqual(config.provider, "groq")
        self.assertEqual(config.model, "test-model")

    def test_generated_question_semantics_are_validated(self):
        with self.assertRaises(ValidationError):
            GeneratedQuestionSet.model_validate({
                "questions": [{
                    "question_text": "Which option?",
                    "options": ["A", "B", "C", "C"],
                    "correct_answer": 0,
                    "explanation": "C is duplicated.",
                    "topic": "Test",
                    "difficulty": "easy",
                }]
            })

    def test_tutor_output_requires_answer(self):
        with self.assertRaises(ValidationError):
            TutorResponse.model_validate({"answer": "", "citations": []})

    def test_prompt_registry_and_version(self):
        prompt = get_prompt("quiz_generation")
        _, rendered = render_prompt(
            "quiz_generation",
            count=1,
            topic="Python",
            subtopic="",
            difficulty="easy",
            existing_questions="None",
        )
        self.assertTrue(prompt.version)
        self.assertIn("exactly 1", rendered)


if __name__ == "__main__":
    unittest.main()
