"""
Q-Learning RL Engine
User-Centric Adaptive Learning System

Strategy:
    • 0–20 answers   → 80% rule-based, 20% RL
    • 21–50 answers  → 50% rule-based, 50% RL
    • 51+ answers    → 20% rule-based, 80% RL

Pure Python stdlib.
Compatible with Python 3.11+
"""

import random
from typing import Dict, List

# =============================================================================
# CONSTANTS
# =============================================================================

DIFFICULTIES: List[str] = [
    "easy",
    "medium",
    "hard",
]

ACTIONS: List[str] = [
    "increase_difficulty",
    "decrease_difficulty",
    "same_difficulty",
    "recommend_revision",
    "give_reinforcement",
]

ACTION_REASONS: Dict[str, str] = {
    "increase_difficulty":
        "Strong performance detected. Increasing challenge level.",

    "decrease_difficulty":
        "Performance difficulties detected. Reducing complexity.",

    "same_difficulty":
        "Current level remains appropriate.",

    "recommend_revision":
        "Knowledge gaps detected. Revision recommended.",

    "give_reinforcement":
        "Additional reinforcement is recommended.",
}

# =============================================================================
# RL HYPERPARAMETERS
# =============================================================================

ALPHA = 0.15
GAMMA = 0.85

EPSILON_START = 0.30
EPSILON_MIN = 0.05
EPSILON_DECAY = 0.995

# =============================================================================
# REDUCED STATE SPACE
# =============================================================================
#
# Previous:
# accuracy(5) × mastery(5) × correct(6) × wrong(6) × difficulty(3)
# ≈ 2700 states
#
# New:
# accuracy(3) × mastery(3) × difficulty(3)
# = 27 states
#
# Better convergence for user-specific RL.
#
# =============================================================================


def _accuracy_bucket(
    accuracy: float,
) -> int:
    """
    Accuracy buckets.

    0.00–0.39 → 0
    0.40–0.69 → 1
    0.70–1.00 → 2
    """

    accuracy = max(
        0.0,
        min(1.0, accuracy),
    )

    if accuracy < 0.40:
        return 0

    if accuracy < 0.70:
        return 1

    return 2


def _mastery_bucket(
    mastery: float,
) -> int:
    """
    Mastery buckets.

    0–39   → 0
    40–69  → 1
    70–100 → 2
    """

    mastery = max(
        0.0,
        min(100.0, mastery),
    )

    if mastery < 40:
        return 0

    if mastery < 70:
        return 1

    return 2


def get_state_key(
    accuracy: float,
    mastery: float,
    consec_correct: int,
    consec_wrong: int,
    difficulty_idx: int,
) -> str:
    """
    Compact state representation.

    Format:

        accuracy_mastery_difficulty

    Example:

        2_1_0

    Meaning:

        high accuracy
        medium mastery
        easy difficulty
    """

    accuracy_bucket = (
        _accuracy_bucket(accuracy)
    )

    mastery_bucket = (
        _mastery_bucket(mastery)
    )

    difficulty_idx = max(
        0,
        min(difficulty_idx, 2),
    )

    return (
        f"{accuracy_bucket}_"
        f"{mastery_bucket}_"
        f"{difficulty_idx}"
    )


def get_next_state_key(
    accuracy: float,
    mastery: float,
    consec_correct: int,
    consec_wrong: int,
    next_difficulty_idx: int,
) -> str:
    """
    State after action execution.

    Maintained for compatibility
    with existing quiz.py.
    """

    return get_state_key(
        accuracy,
        mastery,
        consec_correct,
        consec_wrong,
        next_difficulty_idx,
    )


# =============================================================================
# EPSILON DECAY
# =============================================================================


def get_epsilon(
    total_answers: int,
) -> float:
    """
    Exploration schedule.

    More exploration initially,
    more exploitation later.
    """

    epsilon = (
        EPSILON_START
        * (
            EPSILON_DECAY
            ** total_answers
        )
    )

    return max(
        EPSILON_MIN,
        epsilon,
    )


# =============================================================================
# ACTION SELECTION
# =============================================================================


def _argmax(
    values: List[float],
) -> int:
    """
    Random tie-breaking.
    """

    maximum = max(values)

    candidates = [
        idx
        for idx, value
        in enumerate(values)
        if value == maximum
    ]

    return random.choice(
        candidates
    )


def select_action(
    q_table: Dict,
    state_key: str,
    epsilon: float,
) -> int:
    """
    Epsilon-greedy policy.
    """

    if (
        state_key not in q_table
        or random.random() < epsilon
    ):
        return random.randint(
            0,
            len(ACTIONS) - 1,
        )

    return _argmax(
        q_table[state_key]
    )


# =============================================================================
# Q TABLE UPDATE
# =============================================================================


def update_q_table(
    q_table: Dict,
    state_key: str,
    action_idx: int,
    reward: float,
    next_state_key: str,
) -> Dict:
    """
    Bellman Update

    Q(s,a) ← Q(s,a)
             + α[
                 r
                 + γ maxQ(s',a')
                 − Q(s,a)
             ]
    """

    q_table = dict(q_table)

    if state_key not in q_table:
        q_table[state_key] = [
            0.0
        ] * len(ACTIONS)

    else:
        q_table[state_key] = list(
            q_table[state_key]
        )

    if next_state_key not in q_table:
        q_table[next_state_key] = [
            0.0
        ] * len(ACTIONS)

    current_q = (
        q_table[state_key][action_idx]
    )

    max_future_q = max(
        q_table[next_state_key]
    )

    updated_q = (
        current_q
        + ALPHA
        * (
            reward
            + GAMMA * max_future_q
            - current_q
        )
    )

    q_table[state_key][action_idx] = round(
        updated_q,
        4,
    )

    return q_table


# =============================================================================
# REWARD FUNCTION
# =============================================================================


def compute_reward(
    is_correct: bool,
    response_time: float,
    estimated_time: int,
    consec_correct: int,
    consec_wrong: int,
    confidence: str,
    hint_used: bool,
) -> float:
    """
    Reward range:

        Approximately
        -1.15 → +2.00
    """

    reward = 0.0

    if is_correct:

        reward += 1.0

        if (
            estimated_time > 0
            and response_time
            <= estimated_time * 0.70
        ):
            reward += 0.30

        reward += min(
            consec_correct * 0.10,
            0.40,
        )

        if confidence == "very_sure":
            reward += 0.20

        elif confidence == "fairly_sure":
            reward += 0.10

        if hint_used:
            reward -= 0.10

    else:

        reward -= 0.50

        reward -= min(
            consec_wrong * 0.10,
            0.50,
        )

        if hint_used:
            reward -= 0.15

    return round(
        reward,
        3,
    )


# =============================================================================
# DIFFICULTY TRANSITION
# =============================================================================


def determine_next_difficulty(
    action: str,
    current_difficulty: str,
) -> str:

    if current_difficulty not in DIFFICULTIES:
        current_difficulty = "medium"

    idx = DIFFICULTIES.index(
        current_difficulty
    )

    if action == "increase_difficulty":

        idx = min(
            idx + 1,
            len(DIFFICULTIES) - 1,
        )

    elif action == "decrease_difficulty":

        idx = max(
            idx - 1,
            0,
        )

    return DIFFICULTIES[idx]
# =============================================================================
# RL DOMINANCE SCHEDULE
# =============================================================================

def get_rl_influence(
    total_answers: int,
) -> float:
    """
    RL dominance schedule.

    0-20 answers:
        20% RL
        80% Rules

    21-50 answers:
        50% RL
        50% Rules

    51+ answers:
        80% RL
        20% Rules
    """

    if total_answers <= 20:
        return 0.20

    if total_answers <= 50:
        return 0.50

    return 0.80


# =============================================================================
# HYBRID TRUST SYSTEM
# =============================================================================

def _should_use_rules(
    total_answers: int,
) -> bool:
    """
    Determines whether educational
    rule safeguards should be used.
    """

    rl_influence = get_rl_influence(
        total_answers
    )

    rule_influence = (
        1.0 - rl_influence
    )

    return (
        random.random()
        <= rule_influence
    )


# =============================================================================
# EDUCATIONAL SAFEGUARDS
# =============================================================================

def _apply_rule_safeguards(
    action_idx: int,
    accuracy: float,
    topic_mastery: float,
    consec_correct: int,
    consec_wrong: int,
    current_difficulty: str,
) -> int:
    """
    Prevents educationally poor decisions.
    """

    diff_idx = DIFFICULTIES.index(
        current_difficulty
    )

    # --------------------------------------------------
    # Promote if user consistently succeeds
    # --------------------------------------------------

    if (
        consec_correct >= 5
        and diff_idx < 2
    ):
        return ACTIONS.index(
            "increase_difficulty"
        )

    # --------------------------------------------------
    # Repeated failure
    # --------------------------------------------------

    if consec_wrong >= 3:

        if topic_mastery < 35:
            return ACTIONS.index(
                "recommend_revision"
            )

        return ACTIONS.index(
            "decrease_difficulty"
        )

    # --------------------------------------------------
    # High performance
    # --------------------------------------------------

    if (
        accuracy >= 0.85
        and topic_mastery >= 75
        and diff_idx < 2
    ):
        return ACTIONS.index(
            "increase_difficulty"
        )

    # --------------------------------------------------
    # Low performance
    # --------------------------------------------------

    if (
        accuracy <= 0.40
        and diff_idx > 0
    ):
        return ACTIONS.index(
            "decrease_difficulty"
        )

    # --------------------------------------------------
    # Hard difficulty struggling
    # --------------------------------------------------

    if (
        current_difficulty == "hard"
        and topic_mastery < 50
        and accuracy < 0.65
    ):
        return ACTIONS.index(
            "give_reinforcement"
        )

    return action_idx


# =============================================================================
# ADAPTIVE ACTION ENGINE
# =============================================================================

def get_adaptive_action(
    rl_state_data: dict,
    topic_mastery: float,
    consec_correct: int,
    consec_wrong: int,
    total_answers: int = 0,
):
    """
    Main adaptive decision engine.

    Returns:

    (
        action_name,
        explanation,
        action_idx
    )
    """

    current_difficulty = rl_state_data.get(
        "current_difficulty",
        "medium",
    )

    if (
        current_difficulty
        not in DIFFICULTIES
    ):
        current_difficulty = "medium"

    accuracy = rl_state_data.get(
        "accuracy_window",
        0.50,
    )

    accuracy = max(
        0.0,
        min(1.0, accuracy),
    )

    q_table = rl_state_data.get(
        "q_table",
        {},
    )

    diff_idx = DIFFICULTIES.index(
        current_difficulty
    )

    state_key = get_state_key(
        accuracy,
        topic_mastery,
        consec_correct,
        consec_wrong,
        diff_idx,
    )

    epsilon = get_epsilon(
        total_answers
    )

    # --------------------------------------------------
    # RL Action Selection
    # --------------------------------------------------

    action_idx = select_action(
        q_table,
        state_key,
        epsilon,
    )

    # --------------------------------------------------
    # Educational Override Layer
    # --------------------------------------------------

    if _should_use_rules(
        total_answers
    ):
        action_idx = (
            _apply_rule_safeguards(
                action_idx,
                accuracy,
                topic_mastery,
                consec_correct,
                consec_wrong,
                current_difficulty,
            )
        )

    action = ACTIONS[action_idx]

    return (
        action,
        ACTION_REASONS[action],
        action_idx,
    )


# =============================================================================
# SPACED REPETITION
# =============================================================================

def calculate_spaced_repetition_days(
    mastery_score: float,
    retention_score: float,
) -> int:
    """
    Dynamic spaced repetition schedule.

    Uses both mastery and retention.

    Higher scores produce
    longer review intervals.
    """

    combined_score = (
        mastery_score * 0.70
        + retention_score * 0.30
    )

    if combined_score < 30:
        return 1

    if combined_score < 45:
        return 2

    if combined_score < 60:
        return 4

    if combined_score < 75:
        return 7

    if combined_score < 85:
        return 10

    if combined_score < 95:
        return 14

    return 21


# =============================================================================
# RL ANALYTICS HELPERS
# =============================================================================

def calculate_learning_quality(
    total_reward: float,
    total_answers: int,
) -> float:
    """
    Average reward per interaction.

    Used for analytics dashboard.
    """

    if total_answers <= 0:
        return 0.0

    return round(
        total_reward / total_answers,
        3,
    )


def get_learning_stage(
    total_answers: int,
) -> str:
    """
    Human-readable RL maturity level.
    """

    if total_answers <= 20:
        return "Bootstrapping"

    if total_answers <= 50:
        return "Learning"

    return "Personalized"


def get_policy_confidence(
    epsilon: float,
) -> float:
    """
    RL confidence score.

    Higher confidence as
    epsilon decreases.
    """

    confidence = (
        1.0 - epsilon
    ) * 100

    return round(
        confidence,
        1,
    )

# =============================================================================
# PER-USER (PERSONALIZED) VARIANTS
# =============================================================================
#
# The functions above use module-level constants and are kept for backward
# compatibility (simulate_rl.py etc.).  The functions below take the user's
# OWN parameters (see rl/user_params.py) so that every user learns separately.
#

def update_q_table_personalized(
    q_table: Dict,
    state_key: str,
    action_idx: int,
    reward: float,
    next_state_key: str,
    alpha: float,
    gamma: float,
):
    """
    Bellman update with the user's own alpha / gamma.

    Returns (new_q_table, q_old, q_new, td_error)
    """

    q_table = dict(q_table)

    q_table[state_key] = (
        list(q_table[state_key])
        if state_key in q_table
        else [0.0] * len(ACTIONS)
    )

    if next_state_key not in q_table:
        q_table[next_state_key] = [0.0] * len(ACTIONS)

    q_old = q_table[state_key][action_idx]
    max_future = max(q_table[next_state_key])

    td_error = reward + gamma * max_future - q_old
    q_new = round(q_old + alpha * td_error, 4)

    q_table[state_key][action_idx] = q_new

    return q_table, q_old, q_new, round(td_error, 4)


def get_adaptive_action_personalized(
    rl_state_data: dict,
    topic_mastery: float,
    consec_correct: int,
    consec_wrong: int,
    total_answers: int,
    params: dict,
    state_key_override: str = None,
):
    """
    Same pipeline as get_adaptive_action, but:
      * epsilon comes from the user's own (adaptive) value
      * the RL-vs-rules blend includes the user's learned trust offset
      * the decision source is reported so it can be learned from

    Returns (action, reason, action_idx, source, state_key)
      source: "rl_greedy" | "rl_explore" | "rules"
    """

    current_difficulty = rl_state_data.get("current_difficulty", "medium")
    if current_difficulty not in DIFFICULTIES:
        current_difficulty = "medium"

    accuracy = max(0.0, min(1.0, rl_state_data.get("accuracy_window", 0.5)))
    q_table = rl_state_data.get("q_table", {}) or {}

    diff_idx = DIFFICULTIES.index(current_difficulty)

    # Memory-aware callers (rl/memory.py) pass a richer v2 state key;
    # legacy callers fall back to the compact 3-factor key.
    state_key = state_key_override or get_state_key(
        accuracy, topic_mastery, consec_correct, consec_wrong, diff_idx
    )

    epsilon = params.get("epsilon", EPSILON_START)

    explored = (
        state_key not in q_table
        or random.random() < epsilon
    )

    if explored:
        action_idx = random.randint(0, len(ACTIONS) - 1)
    else:
        action_idx = _argmax(q_table[state_key])

    rl_choice = action_idx

    influence = get_rl_influence(total_answers) + params.get("rl_trust_offset", 0.0)
    influence = max(0.10, min(0.90, influence))

    if random.random() <= (1.0 - influence):
        action_idx = _apply_rule_safeguards(
            action_idx,
            accuracy,
            topic_mastery,
            consec_correct,
            consec_wrong,
            current_difficulty,
        )

    if action_idx != rl_choice:
        source = "rules"
    elif explored:
        source = "rl_explore"
    else:
        source = "rl_greedy"

    action = ACTIONS[action_idx]

    return action, ACTION_REASONS[action], action_idx, source, state_key
