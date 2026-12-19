"""
RL Evaluation endpoints for comparing manual vs automatic difficulty modes,
rule-based vs Q-learning decisions, and policy effectiveness.

These endpoints provide the data needed to evaluate whether RL-based
adaptive difficulty is actually improving learning outcomes.
"""

from datetime import datetime, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, and_, or_
from sqlalchemy.orm import Session

from database.db import get_db
from models.models import (
    User,
    QuizAttempt,
    LearningSession,
    RLExperience,
    TopicMastery,
)
from utils.auth_utils import get_current_user
from utils.cache import cache_get, cache_set

router = APIRouter()


@router.get("/comparison/manual-vs-auto")
def compare_manual_vs_auto(
    user_id: Optional[int] = Query(None, description="User ID to analyze (admin only, or omit for current user)"),
    days: int = Query(30, ge=1, le=365, description="Analysis window in days"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Compare learning outcomes between manual and automatic difficulty modes.
    
    Returns metrics for:
    - Accuracy comparison
    - Mastery gain comparison
    - Hint usage comparison
    - Average response time comparison
    - Sample sizes
    
    Filters to the same user where possible to control for individual differences.
    """
    target_user_id = user_id if user_id else current_user.id
    
    # For non-admin users, only allow their own data
    if user_id and user_id != current_user.id:
        # In production, add admin check here
        pass
    
    cache_key = f"rl_eval:manual_auto:{target_user_id}:{days}"
    cached = cache_get(cache_key, ttl=300)
    if cached is not None:
        return cached
    
    cutoff = datetime.utcnow() - timedelta(days=days)
    
    # Get attempts grouped by difficulty mode
    attempts = (
        db.query(
            QuizAttempt.difficulty_mode,
            QuizAttempt.is_correct,
            QuizAttempt.hint_used,
            QuizAttempt.response_time,
            QuizAttempt.topic,
            QuizAttempt.created_at,
        )
        .filter(
            QuizAttempt.user_id == target_user_id,
            QuizAttempt.created_at >= cutoff,
        )
        .all()
    )
    
    manual_attempts = [a for a in attempts if a.difficulty_mode == "manual"]
    auto_attempts = [a for a in attempts if a.difficulty_mode == "automatic"]
    
    # Calculate metrics for manual mode
    manual_correct = sum(1 for a in manual_attempts if a.is_correct)
    manual_total = len(manual_attempts)
    manual_accuracy = round(manual_correct / manual_total, 3) if manual_total > 0 else None
    manual_hints = sum(1 for a in manual_attempts if a.hint_used)
    manual_avg_time = round(
        sum(a.response_time or 0 for a in manual_attempts) / manual_total, 2
    ) if manual_total > 0 else None
    
    # Calculate metrics for automatic mode
    auto_correct = sum(1 for a in auto_attempts if a.is_correct)
    auto_total = len(auto_attempts)
    auto_accuracy = round(auto_correct / auto_total, 3) if auto_total > 0 else None
    auto_hints = sum(1 for a in auto_attempts if a.hint_used)
    auto_avg_time = round(
        sum(a.response_time or 0 for a in auto_attempts) / auto_total, 2
    ) if auto_total > 0 else None
    
    # Get mastery gain for each mode (from sessions)
    sessions = (
        db.query(LearningSession)
        .filter(
            LearningSession.user_id == target_user_id,
            LearningSession.started_at >= cutoff,
            LearningSession.ended_at.isnot(None),
        )
        .all()
    )
    
    manual_sessions = [s for s in sessions if s.difficulty_mode == "manual"]
    auto_sessions = [s for s in sessions if s.difficulty_mode == "automatic"]
    
    manual_mastery_gain = round(
        sum(
            (s.mastery_after or 0) - (s.mastery_before or 0)
            for s in manual_sessions
        ) / len(manual_sessions),
        2
    ) if manual_sessions else None
    
    auto_mastery_gain = round(
        sum(
            (s.mastery_after or 0) - (s.mastery_before or 0)
            for s in auto_sessions
        ) / len(auto_sessions),
        2
    ) if auto_sessions else None
    
    result = {
        "user_id": target_user_id,
        "analysis_window_days": days,
        "manual_mode": {
            "attempts": manual_total,
            "accuracy": manual_accuracy,
            "hint_rate": round(manual_hints / manual_total, 3) if manual_total > 0 else None,
            "avg_response_time": manual_avg_time,
            "sessions": len(manual_sessions),
            "avg_mastery_gain": manual_mastery_gain,
        },
        "automatic_mode": {
            "attempts": auto_total,
            "accuracy": auto_accuracy,
            "hint_rate": round(auto_hints / auto_total, 3) if auto_total > 0 else None,
            "avg_response_time": auto_avg_time,
            "sessions": len(auto_sessions),
            "avg_mastery_gain": auto_mastery_gain,
        },
        "insights": _generate_mode_comparison_insights(
            manual_accuracy, auto_accuracy,
            manual_mastery_gain, auto_mastery_gain,
            manual_total, auto_total,
        ),
    }
    
    cache_set(cache_key, result, ttl=300)
    return result


@router.get("/comparison/rules-vs-rl")
def compare_rules_vs_rl(
    user_id: Optional[int] = Query(None),
    days: int = Query(30, ge=1, le=365),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Compare outcomes between rule-based overrides and pure RL decisions.
    
    This helps determine whether the educational safeguards (rules) are
    producing better outcomes than the learned Q-policy.
    """
    target_user_id = user_id if user_id else current_user.id
    
    cache_key = f"rl_eval:rules_rl:{target_user_id}:{days}"
    cached = cache_get(cache_key, ttl=300)
    if cached is not None:
        return cached
    
    cutoff = datetime.utcnow() - timedelta(days=days)
    
    # Get RL experience records grouped by action source
    experiences = (
        db.query(
            RLExperience.action_source,
            RLExperience.is_correct,
            RLExperience.reward,
            RLExperience.td_error,
            RLExperience.mastery_score,
        )
        .filter(
            RLExperience.user_id == target_user_id,
            RLExperience.created_at >= cutoff,
        )
        .all()
    )
    
    rules_experiences = [e for e in experiences if e.action_source == "rules"]
    rl_greedy_experiences = [e for e in experiences if e.action_source == "rl_greedy"]
    rl_explore_experiences = [e for e in experiences if e.action_source == "rl_explore"]
    
    # Calculate metrics for rule-based decisions
    rules_correct = sum(1 for e in rules_experiences if e.is_correct)
    rules_total = len(rules_experiences)
    rules_accuracy = round(rules_correct / rules_total, 3) if rules_total > 0 else None
    rules_avg_reward = round(
        sum(e.reward or 0 for e in rules_experiences) / rules_total, 3
    ) if rules_total > 0 else None
    rules_avg_td = round(
        sum(abs(e.td_error or 0) for e in rules_experiences) / rules_total, 3
    ) if rules_total > 0 else None
    
    # Calculate metrics for RL greedy decisions
    rl_greedy_correct = sum(1 for e in rl_greedy_experiences if e.is_correct)
    rl_greedy_total = len(rl_greedy_experiences)
    rl_greedy_accuracy = round(rl_greedy_correct / rl_greedy_total, 3) if rl_greedy_total > 0 else None
    rl_greedy_avg_reward = round(
        sum(e.reward or 0 for e in rl_greedy_experiences) / rl_greedy_total, 3
    ) if rl_greedy_total > 0 else None
    rl_greedy_avg_td = round(
        sum(abs(e.td_error or 0) for e in rl_greedy_experiences) / rl_greedy_total, 3
    ) if rl_greedy_total > 0 else None
    
    # Calculate metrics for RL explore decisions
    rl_explore_correct = sum(1 for e in rl_explore_experiences if e.is_correct)
    rl_explore_total = len(rl_explore_experiences)
    rl_explore_accuracy = round(rl_explore_correct / rl_explore_total, 3) if rl_explore_total > 0 else None
    rl_explore_avg_reward = round(
        sum(e.reward or 0 for e in rl_explore_experiences) / rl_explore_total, 3
    ) if rl_explore_total > 0 else None
    
    result = {
        "user_id": target_user_id,
        "analysis_window_days": days,
        "rule_based": {
            "decisions": rules_total,
            "accuracy": rules_accuracy,
            "avg_reward": rules_avg_reward,
            "avg_td_error": rules_avg_td,
        },
        "rl_greedy": {
            "decisions": rl_greedy_total,
            "accuracy": rl_greedy_accuracy,
            "avg_reward": rl_greedy_avg_reward,
            "avg_td_error": rl_greedy_avg_td,
        },
        "rl_explore": {
            "decisions": rl_explore_total,
            "accuracy": rl_explore_accuracy,
            "avg_reward": rl_explore_avg_reward,
        },
        "insights": _generate_rules_vs_rl_insights(
            rules_accuracy, rl_greedy_accuracy,
            rules_avg_reward, rl_greedy_avg_reward,
            rules_total, rl_greedy_total,
        ),
    }
    
    cache_set(cache_key, result, ttl=300)
    return result


@router.get("/sessions")
def list_learning_sessions(
    user_id: Optional[int] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    List learning sessions for RL evaluation analysis.
    
    Returns session-level metrics that can be used to compare
    manual vs automatic modes over time.
    """
    target_user_id = user_id if user_id else current_user.id
    
    sessions = (
        db.query(LearningSession)
        .filter(LearningSession.user_id == target_user_id)
        .order_by(LearningSession.started_at.desc())
        .limit(limit)
        .offset(offset)
        .all()
    )
    
    result = {
        "user_id": target_user_id,
        "sessions": [
            {
                "id": s.id,
                "topic": s.topic,
                "difficulty_mode": s.difficulty_mode,
                "questions_attempted": s.questions_attempted,
                "correct": s.correct,
                "accuracy": s.accuracy,
                "total_time": round(s.total_time, 2),
                "mastery_before": s.mastery_before,
                "mastery_after": s.mastery_after,
                "mastery_gain": round(
                    (s.mastery_after or 0) - (s.mastery_before or 0), 2
                ) if s.mastery_after and s.mastery_before else None,
                "started_at": s.started_at.isoformat() if s.started_at else None,
                "ended_at": s.ended_at.isoformat() if s.ended_at else None,
            }
            for s in sessions
        ],
        "total_count": (
            db.query(LearningSession)
            .filter(LearningSession.user_id == target_user_id)
            .count()
        ),
    }
    
    return result


def _generate_mode_comparison_insights(
    manual_acc, auto_acc,
    manual_gain, auto_gain,
    manual_n, auto_n,
):
    """Generate human-readable insights from mode comparison."""
    insights = []
    
    if manual_acc is not None and auto_acc is not None:
        diff = round((auto_acc - manual_acc) * 100, 1)
        if diff > 5:
            insights.append(f"Automatic mode accuracy is {diff}% higher than manual.")
        elif diff < -5:
            insights.append(f"Manual mode accuracy is {abs(diff)}% higher than automatic.")
        else:
            insights.append("Accuracy is similar between manual and automatic modes.")
    
    if manual_gain is not None and auto_gain is not None:
        diff = round(auto_gain - manual_gain, 2)
        if diff > 2:
            insights.append(f"Automatic mode shows {diff} points more mastery gain per session.")
        elif diff < -2:
            insights.append(f"Manual mode shows {abs(diff)} points more mastery gain per session.")
    
    if manual_n < 10 or auto_n < 10:
        insights.append("Insufficient data for reliable comparison - continue practising.")
    
    if not insights:
        insights.append("Not enough data to draw conclusions yet.")
    
    return insights


def _generate_rules_vs_rl_insights(
    rules_acc, rl_acc,
    rules_reward, rl_reward,
    rules_n, rl_n,
):
    """Generate insights from rules vs RL comparison."""
    insights = []
    
    if rules_acc is not None and rl_acc is not None:
        diff = round((rl_acc - rules_acc) * 100, 1)
        if diff > 5:
            insights.append(f"RL greedy decisions are {diff}% more accurate than rule overrides.")
        elif diff < -5:
            insights.append(f"Rule overrides are {abs(diff)}% more accurate than RL greedy.")
        else:
            insights.append("RL and rule-based decisions have similar accuracy.")
    
    if rules_reward is not None and rl_reward is not None:
        diff = round(rl_reward - rules_reward, 3)
        if diff > 0.2:
            insights.append(f"RL decisions earn {diff} more reward on average.")
        elif diff < -0.2:
            insights.append(f"Rule-based decisions earn {abs(diff)} more reward on average.")
    
    if rules_n < 20 or rl_n < 20:
        insights.append("Limited decision history - results may not be representative.")
    
    if not insights:
        insights.append("Insufficient data for rules vs RL comparison.")
    
    return insights
