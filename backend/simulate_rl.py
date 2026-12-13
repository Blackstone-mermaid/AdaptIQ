"""
Standalone RL simulation — no DB, no FastAPI.
Mirrors quiz.py submit pipeline for correctness testing.
"""
import random
random.seed(42)

from rl.q_learning import (
    DIFFICULTIES,
    compute_reward,
    determine_next_difficulty,
    update_q_table,
    get_state_key,
    get_next_state_key,
    get_adaptive_action,
    get_epsilon,
)

# ── Simulated user state (mirrors RLState + TopicMastery) ──
rl = {
    "current_difficulty": "medium",
    "accuracy_window": 0.5,
    "consecutive_correct": 0,
    "consecutive_wrong": 0,
    "q_table": {},
    "total_answers": 0,
}
mastery_score = 0.0

def simulate_answer(is_correct, response_time=15, estimated_time=30,
                    confidence="fairly_sure", hint_used=False):
    global mastery_score

    reward = compute_reward(
        is_correct=is_correct,
        response_time=response_time,
        estimated_time=estimated_time,
        consec_correct=rl["consecutive_correct"],
        consec_wrong=rl["consecutive_wrong"],
        confidence=confidence,
        hint_used=hint_used,
    )

    current_state = get_state_key(
        accuracy=rl["accuracy_window"],
        mastery=mastery_score,
        consec_correct=rl["consecutive_correct"],
        consec_wrong=rl["consecutive_wrong"],
        difficulty_idx=DIFFICULTIES.index(rl["current_difficulty"]),
    )

    action, reason, action_idx = get_adaptive_action(
        rl_state_data={
            "current_difficulty": rl["current_difficulty"],
            "accuracy_window": rl["accuracy_window"],
            "q_table": rl["q_table"],
        },
        topic_mastery=mastery_score,
        consec_correct=rl["consecutive_correct"],
        consec_wrong=rl["consecutive_wrong"],
        total_answers=rl["total_answers"],
    )

    next_difficulty = determine_next_difficulty(action, rl["current_difficulty"])
    next_state = get_next_state_key(
        accuracy=rl["accuracy_window"],
        mastery=mastery_score,
        consec_correct=rl["consecutive_correct"],
        consec_wrong=rl["consecutive_wrong"],
        next_difficulty_idx=DIFFICULTIES.index(next_difficulty),
    )

    rl["q_table"] = update_q_table(
        rl["q_table"], current_state, action_idx, reward, next_state
    )

    # Update streaks (post-action, like quiz.py)
    if is_correct:
        rl["consecutive_correct"] += 1
        rl["consecutive_wrong"] = 0
        mastery_score = min(mastery_score + 4, 100)
    else:
        rl["consecutive_wrong"] += 1
        rl["consecutive_correct"] = 0
        mastery_score = max(mastery_score - 2, 0)

    rl["total_answers"] += 1
    rl["current_difficulty"] = next_difficulty

    # Simplified rolling accuracy (last 10)
    if not hasattr(simulate_answer, "history"):
        simulate_answer.history = []
    simulate_answer.history = ([is_correct] + simulate_answer.history)[:10]
    rl["accuracy_window"] = sum(simulate_answer.history) / len(simulate_answer.history)

    return {
        "correct": is_correct,
        "reward": reward,
        "action": action,
        "reason": reason,
        "next_difficulty": next_difficulty,
        "mastery": round(mastery_score, 1),
        "accuracy_window": round(rl["accuracy_window"], 3),
        "state": current_state,
        "epsilon": round(get_epsilon(rl["total_answers"]), 4),
    }


print("=" * 70)
print("RL QUIZ ADAPTATION SIMULATION")
print("=" * 70)

# Scenario 1: Strong performer — 8 correct in a row
print("\n--- Scenario 1: Strong performer (8 correct) ---")
rl = {"current_difficulty": "medium", "accuracy_window": 0.5,
      "consecutive_correct": 0, "consecutive_wrong": 0,
      "q_table": {}, "total_answers": 0}
mastery_score = 20.0
simulate_answer.history = []

for i in range(8):
    r = simulate_answer(True, response_time=10, confidence="very_sure")
    print(f"  Q{i+1}: reward={r['reward']:+.2f} action={r['action']:<22} "
          f"diff={r['next_difficulty']:<8} mastery={r['mastery']} acc={r['accuracy_window']}")

# Scenario 2: Struggling learner — 5 wrong in a row
print("\n--- Scenario 2: Struggling learner (5 wrong) ---")
rl = {"current_difficulty": "hard", "accuracy_window": 0.6,
      "consecutive_correct": 0, "consecutive_wrong": 0,
      "q_table": {}, "total_answers": 25}
mastery_score = 30.0
simulate_answer.history = [True, False, True]

for i in range(5):
    r = simulate_answer(False, confidence="not_sure")
    print(f"  Q{i+1}: reward={r['reward']:+.2f} action={r['action']:<22} "
          f"diff={r['next_difficulty']:<8} mastery={r['mastery']} streak_wrong={rl['consecutive_wrong']}")

# Scenario 3: Bellman Q-table convergence check
print("\n--- Scenario 3: Q-table growth after 30 mixed answers ---")
rl = {"current_difficulty": "medium", "accuracy_window": 0.5,
      "consecutive_correct": 0, "consecutive_wrong": 0,
      "q_table": {}, "total_answers": 0}
mastery_score = 50.0
simulate_answer.history = []
pattern = [True, True, False, True, False, False, True, True, True, True]

for i in range(30):
    simulate_answer(pattern[i % len(pattern)])

print(f"  States visited: {len(rl['q_table'])}")
print(f"  Total answers: {rl['total_answers']}")
print(f"  Final difficulty: {rl['current_difficulty']}")
print(f"  Final mastery: {mastery_score}")
print(f"  Final accuracy window: {rl['accuracy_window']:.3f}")
print(f"  Epsilon: {get_epsilon(rl['total_answers']):.4f}")
for state, qvals in sorted(rl["q_table"].items()):
    best = max(range(len(qvals)), key=lambda i: qvals[i])
    from rl.q_learning import ACTIONS
    print(f"    {state} -> best={ACTIONS[best]} Q={max(qvals):.3f}")

print("\n" + "=" * 70)
print("SIMULATION COMPLETE")
print("=" * 70)
