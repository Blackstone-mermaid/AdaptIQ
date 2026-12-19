"""
Learning Orchestration Engine

Coordinates decisions from different learning components (RL, mastery, recommendations, revision)
to determine the most appropriate next learning activity.

Responsibilities:
- Combine information from learning components
- Determine appropriate next learning activity
- Consider prerequisites, mastery, RL recommendations, revision requirements
- Resolve conflicts between component recommendations
"""

from typing import Dict, Any, Optional, List
from dataclasses import dataclass
from enum import Enum


class LearningActivityType(Enum):
    """Types of learning activities the orchestrator can recommend."""
    QUIZ = "quiz"
    REVISION = "revision"
    STUDY = "study"
    TUTOR = "tutor"
    ASSESSMENT = "assessment"
    BREAK = "break"


@dataclass
class LearningDecision:
    """A decision about what the learner should do next."""
    activity_type: LearningActivityType
    topic: Optional[str]
    difficulty: Optional[str]
    reason: str
    confidence: float  # 0-1
    sources: List[str]  # Which components contributed to this decision
    conflicting_recommendations: Optional[List[Dict[str, Any]]] = None


@dataclass
class ComponentRecommendation:
    """Input from a learning component."""
    component: str  # "rl", "mastery", "recommendation", "revision"
    activity: Optional[str]
    topic: Optional[str]
    difficulty: Optional[str]
    priority: float  # 0-1
    reason: str
    data: Dict[str, Any]


class LearningOrchestrator:
    """
    Central coordinator for learning decisions.
    
    Combines recommendations from:
    - RL engine (difficulty, action)
    - Knowledge model (mastery, prerequisites)
    - Recommendation engine (topics, revision)
    - Revision system (spaced repetition)
    """
    
    def __init__(self):
        self.component_weights = {
            "rl": 0.3,
            "mastery": 0.25,
            "recommendation": 0.25,
            "revision": 0.2,
        }
    
    def orchestrate(
        self,
        user_id: int,
        current_topic: Optional[str],
        rl_recommendation: Optional[ComponentRecommendation],
        mastery_recommendation: Optional[ComponentRecommendation],
        recommendation: Optional[ComponentRecommendation],
        revision_recommendation: Optional[ComponentRecommendation],
        user_goals: Optional[Dict[str, Any]] = None,
    ) -> LearningDecision:
        """
        Determine the most appropriate next learning activity.
        
        Args:
            user_id: User identifier
            current_topic: Current topic being studied
            rl_recommendation: RL engine's recommendation
            mastery_recommendation: Knowledge model's recommendation
            recommendation: Recommendation engine's suggestion
            revision_recommendation: Revision system's suggestion
            user_goals: User-defined learning goals
        
        Returns:
            LearningDecision with recommended activity
        """
        recommendations = [
            rl_recommendation,
            mastery_recommendation,
            recommendation,
            revision_recommendation,
        ]
        
        # Filter out None recommendations
        recommendations = [r for r in recommendations if r is not None]
        
        if not recommendations:
            return self._default_decision(user_goals)
        
        # Check for prerequisite gaps
        prereq_gap = self._check_prerequisite_gaps(
            mastery_recommendation,
            current_topic
        )
        
        if prereq_gap:
            # Prioritize prerequisite revision
            return LearningDecision(
                activity_type=LearningActivityType.REVISION,
                topic=prereq_gap["topic"],
                difficulty="easy",
                reason=f"Prerequisite gap detected: {prereq_gap['reason']}",
                confidence=0.9,
                sources=["mastery"],
            )
        
        # Check for urgent revision due
        if revision_recommendation and revision_recommendation.priority > 0.8:
            return self._convert_to_decision(revision_recommendation)
        
        # Weight and score recommendations
        scored = self._score_recommendations(recommendations)
        
        # Select highest-scored recommendation
        best = max(scored, key=lambda x: x["score"])
        
        # Check for conflicts and handle them
        conflicts = self._detect_conflicts(scored, best)
        
        return LearningDecision(
            activity_type=self._map_activity_type(best["rec"].activity),
            topic=best["rec"].topic,
            difficulty=best["rec"].difficulty,
            reason=best["rec"].reason,
            confidence=best["score"],
            sources=[best["rec"].component],
            conflicting_recommendations=conflicts if conflicts else None,
        )
    
    def _check_prerequisite_gaps(
        self,
        mastery_rec: Optional[ComponentRecommendation],
        current_topic: Optional[str]
    ) -> Optional[Dict[str, Any]]:
        """Check if there's a major prerequisite gap that should be addressed first."""
        if not mastery_rec or not mastery_rec.data:
            return None
        
        # Check for weak prerequisites in mastery data
        weak_prereqs = mastery_rec.data.get("weak_prerequisites", [])
        
        if weak_prereqs:
            return {
                "topic": weak_prereqs[0],  # Address the weakest prerequisite
                "reason": f"Prerequisite '{weak_prereqs[0]}' needs attention before continuing"
            }
        
        return None
    
    def _score_recommendations(
        self,
        recommendations: List[ComponentRecommendation]
    ) -> List[Dict[str, Any]]:
        """Score each recommendation based on component weight and priority."""
        scored = []
        
        for rec in recommendations:
            weight = self.component_weights.get(rec.component, 0.25)
            score = weight * rec.priority
            scored.append({"rec": rec, "score": score})
        
        return scored
    
    def _detect_conflicts(
        self,
        scored: List[Dict[str, Any]],
        best: Dict[str, Any]
    ) -> Optional[List[Dict[str, Any]]]:
        """Detect if there are significant conflicts with the best recommendation."""
        conflicts = []
        
        for item in scored:
            if item["rec"] == best["rec"]:
                continue
            
            # Check for topic conflict (different topics with similar priority)
            if (item["rec"].topic != best["rec"].topic and
                abs(item["score"] - best["score"]) < 0.1):
                conflicts.append({
                    "component": item["rec"].component,
                    "activity": item["rec"].activity,
                    "topic": item["rec"].topic,
                    "score": item["score"],
                })
        
        return conflicts if conflicts else None
    
    def _convert_to_decision(self, rec: ComponentRecommendation) -> LearningDecision:
        """Convert a ComponentRecommendation to a LearningDecision."""
        return LearningDecision(
            activity_type=self._map_activity_type(rec.activity),
            topic=rec.topic,
            difficulty=rec.difficulty,
            reason=rec.reason,
            confidence=rec.priority,
            sources=[rec.component],
        )
    
    def _map_activity_type(self, activity: Optional[str]) -> LearningActivityType:
        """Map string activity to enum."""
        if not activity:
            return LearningActivityType.QUIZ
        
        mapping = {
            "quiz": LearningActivityType.QUIZ,
            "revision": LearningActivityType.REVISION,
            "study": LearningActivityType.STUDY,
            "tutor": LearningActivityType.TUTOR,
            "assessment": LearningActivityType.ASSESSMENT,
            "break": LearningActivityType.BREAK,
        }
        
        return mapping.get(activity.lower(), LearningActivityType.QUIZ)
    
    def _default_decision(self, user_goals: Optional[Dict[str, Any]]) -> LearningDecision:
        """Return a default decision when no recommendations are available."""
        return LearningDecision(
            activity_type=LearningActivityType.QUIZ,
            topic=None,
            difficulty="medium",
            reason="Continue with a balanced quiz session",
            confidence=0.5,
            sources=["default"],
        )


# Singleton instance
_orchestrator = LearningOrchestrator()


def get_orchestrator() -> LearningOrchestrator:
    """Get the singleton orchestrator instance."""
    return _orchestrator
