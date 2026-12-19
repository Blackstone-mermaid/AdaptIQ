"""
Explainability Layer

Generates simple, data-supported explanations for learning decisions.
Based on actual recorded decision information.
"""

from typing import Dict, Any, Optional, List
from datetime import datetime


class ExplainabilityService:
    """
    Service for generating explanations for learning decisions.
    
    Rules:
    - Every explanation must be based on actual recorded decision information
    - Do not allow LLM to invent explanations
    - Keep internal technical explanations separate from learner-facing explanations
    """
    
    def __init__(self):
        self._explanation_templates = {
            "difficulty_increase": [
                "Your recent performance has improved, so a more challenging question is recommended.",
                "You've been doing well - time to level up with a harder question.",
                "Consistent correct answers suggest you're ready for increased difficulty.",
            ],
            "difficulty_decrease": [
                "Recent struggles suggest a step back might help reinforce fundamentals.",
                "Your accuracy has dropped - let's consolidate with an easier question.",
                "Taking a moment with simpler questions can help rebuild confidence.",
            ],
            "revision_needed": [
                "You have repeatedly struggled with this concept. Revising it may help.",
                "This concept has been challenging in recent sessions - a quick review is recommended.",
                "Spaced repetition on this topic could strengthen your understanding.",
            ],
            "good_progress": [
                "Your mastery in this topic has improved across recent sessions.",
                "You're making solid progress - keep up the great work!",
                "Consistent practice is showing results in your learning metrics.",
            ],
            "new_topic": [
                "You've built a strong foundation - exploring a new topic could expand your knowledge.",
                "Ready for something new? This topic aligns with your learning goals.",
            ],
        }
    
    def generate_explanation(
        self,
        decision_type: str,
        data: Dict[str, Any],
        for_learner: bool = True,
    ) -> str:
        """
        Generate an explanation for a learning decision.
        
        Args:
            decision_type: Type of decision (difficulty_increase, revision_needed, etc.)
            data: Actual decision data (accuracy, mastery, etc.)
            for_learner: If True, generate learner-friendly explanation
        
        Returns:
            Explanation string
        """
        # Select template based on decision type
        templates = self._explanation_templates.get(decision_type, [])
        if not templates:
            return self._fallback_explanation(decision_type, data, for_learner)
        
        # Select template based on data
        template = self._select_template(templates, data)
        
        # Fill in template with actual data
        explanation = self._fill_template(template, data)
        
        return explanation
    
    def _select_template(self, templates: List[str], data: Dict[str, Any]) -> str:
        """Select the most appropriate template based on data."""
        # Simple selection - could be more sophisticated
        if len(templates) == 1:
            return templates[0]
        
        # Use data to select (e.g., based on streak, accuracy threshold)
        accuracy = data.get("accuracy", 0.5)
        if accuracy > 0.8:
            return templates[0]  # More positive
        elif accuracy < 0.5:
            return templates[-1]  # More cautious
        else:
            return templates[len(templates) // 2]
    
    def _fill_template(self, template: str, data: Dict[str, Any]) -> str:
        """Fill template with actual data values."""
        # Add specific data points where appropriate
        accuracy = data.get("accuracy", 0)
        mastery = data.get("mastery", 0)
        streak = data.get("streak", 0)
        
        # For now, return template as-is
        # Could be enhanced to insert specific values
        return template
    
    def _fallback_explanation(self, decision_type: str, data: Dict[str, Any], for_learner: bool) -> str:
        """Fallback explanation when no template exists."""
        if for_learner:
            return f"The system has adjusted your learning path based on your recent performance."
        else:
            return f"Decision type: {decision_type}, data: {data}"


# Singleton service
_explainability_service = ExplainabilityService()


def get_explainability_service() -> ExplainabilityService:
    """Get the singleton explainability service instance."""
    return _explainability_service
