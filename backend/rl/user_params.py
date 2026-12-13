"""
Per-user RL parameters (pure Python, no DB access).

Every user owns their own copy of:

  * Q-learning hyper-parameters   alpha, gamma, epsilon (+ min / decay)
  * Reward weights                speed threshold, confidence bonus,
                                  over-confidence penalty, ...
  * RL-vs-rules trust offset      how much THIS user's policy is trusted

...and a `stats` dict holding the running statistics used to tune them
(TD-error EMA, reward volatility, speed baseline, confidence calibration,
per-(state,action) visit counts, ...).

All of it is plain JSON so it can be stored in one DB row per user and
re-loaded on login.  `adapt_after_answer()` is called after every answered
question and nudges the parameters using only that user's own data.
"""

from __future__ import annotations

import copy
import math
import os
from typing import Any, Dict, Optional, Tuple

PARAMS_VERSION = 1


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, default))
    except (TypeError, ValueError):
        return float(default)


# ---------------------------------------------------------------------------
# Defaults (new users start here; env vars RL_* can override the starting point)
# ---------------------------------------------------------------------------

def default_params() -> Dict[str, Any]:
    return {
        "version": PARAMS_VERSION,

        # --- Q-learning ---------------------------------------------------
        "alpha": _env_float("RL_ALPHA", 0.15),
        "gamma": _env_float("RL_GAMMA", 0.85),

        "epsilon": _env_float("RL_EPSILON", 0.30),          # current value
        "epsilon_start": _env_float("RL_EPSILON", 0.30),
        "epsilon_min": _env_float("RL_MIN_EPSILON", 0.05),
        "epsilon_decay": _env_float("RL_DECAY", 0.995),

        # --- reward weights (same meaning as the old global constants) ----
        "r_correct": 1.0,
        "r_speed": 0.30,
        "speed_ratio": 0.70,          # bonus if time <= ratio * estimated
        "r_streak": 0.10,
        "streak_cap": 0.40,
        "conf_very_bonus": 0.20,
        "conf_fairly_bonus": 0.10,
        "hint_pen_correct": 0.10,
        "r_wrong": 0.50,
        "wrong_streak_pen": 0.10,
        "wrong_streak_cap": 0.50,
        "hint_pen_wrong": 0.15,
        "overconfidence_penalty": 0.0,  # learned: very_sure but wrong

        # --- memory-aware reward terms ------------------------------------
        # Approximate split of the reward signal:
        #   ~40% learning gain   -> w_learning_gain * mastery_delta
        #   ~30% retention       -> w_retention on spaced-review answers
        #   ~20% engagement      -> streak / speed / confidence (above)
        #   ~10% efficiency      -> frustration & hint penalties (below)
        "w_learning_gain": 0.12,   # per mastery_score point gained/lost
        "w_retention": 0.35,       # bonus for correct answers on due reviews
        "w_frustration": 0.30,     # extra penalty while session frustration is high

        # --- policy blend -------------------------------------------------
        "rl_trust_offset": 0.0,         # added to the RL-vs-rules schedule
    }


def default_stats(accuracy: float = 0.5) -> Dict[str, Any]:
    return {
        "n": 0,
        "td_abs_ema": 0.5,
        "reward_mean": 0.0,
        "reward_var": 0.25,
        "acc_fast": accuracy,
        "acc_slow": accuracy,
        "last_reexplore": -999,

        "speed_ratio_ema": None,
        "speed_n": 0,

        "very_sure_n": 0,
        "very_sure_acc": 0.8,

        "src_reward": {"rl": 0.0, "rules": 0.0},
        "src_n": {"rl": 0, "rules": 0},
        "last_source": None,

        "visits": {},                  # "state|action" -> count

        # --- learner memory (see rl/memory.py) ----------------------------
        # session_memory:  right-now state (rolling acc, hints, frustration)
        # longterm_memory: who the student is (learning rate, hint tendency,
        #                  review recall, confidence calibration)
        "session_memory": {},
        "longterm_memory": {},
    }


BOUNDS: Dict[str, Tuple[float, float]] = {
    "alpha": (0.05, 0.35),
    "gamma": (0.60, 0.95),
    "epsilon": (0.0, 0.60),
    "epsilon_start": (0.0, 0.60),
    "epsilon_min": (0.0, 0.30),
    "epsilon_decay": (0.90, 1.0),
    "speed_ratio": (0.35, 1.0),
    "conf_very_bonus": (0.0, 0.25),
    "overconfidence_penalty": (0.0, 0.25),
    "w_learning_gain": (0.0, 0.5),
    "w_retention": (0.0, 0.8),
    "w_frustration": (0.0, 0.8),
    "rl_trust_offset": (-0.25, 0.25),
}


def _clamp(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))


def normalize_params(raw: Optional[dict]) -> Dict[str, Any]:
    """Fill missing keys with defaults and clamp to safe bounds.
    Makes old / partial / corrupted DB rows safe to load."""
    params = default_params()
    if isinstance(raw, dict):
        for k, v in raw.items():
            if k in params and isinstance(v, (int, float)) and not isinstance(v, bool):
                params[k] = float(v)
    for k, (lo, hi) in BOUNDS.items():
        params[k] = round(_clamp(params[k], lo, hi), 5)
    params["version"] = PARAMS_VERSION
    return params


def normalize_stats(raw: Optional[dict], accuracy: float = 0.5) -> Dict[str, Any]:
    stats = default_stats(accuracy)
    if isinstance(raw, dict):
        for k, v in raw.items():
            if k not in stats:
                continue
            if isinstance(stats[k], dict) and isinstance(v, dict):
                stats[k] = {**stats[k], **v}
            elif not isinstance(stats[k], dict):
                stats[k] = v
    return stats


# ---------------------------------------------------------------------------
# Using the parameters
# ---------------------------------------------------------------------------

ALPHA_FLOOR = 0.03
VISIT_DECAY = 0.05


def effective_alpha(params: dict, stats: dict, state_key: str, action_idx: int) -> float:
    """Learning rate for ONE (state, action) pair of THIS user: the user's
    alpha, shrinking as that pair is visited more (standard convergence trick)."""
    n = stats.get("visits", {}).get(f"{state_key}|{action_idx}", 0)
    return max(ALPHA_FLOOR, params["alpha"] / (1.0 + VISIT_DECAY * n))


def compute_reward_personalized(
    params: dict,
    is_correct: bool,
    response_time: float,
    estimated_time: int,
    consec_correct: int,
    consec_wrong: int,
    confidence: str,
    hint_used: bool,
    ctx: Optional[dict] = None,
) -> float:
    """
    Memory-aware reward.  Same base shape as
    rl.q_learning.compute_reward but every weight comes from this user's
    own parameter set, plus three context terms driven by the learner
    memory (see rl/memory.py):

      ctx["mastery_delta"] : change in topic mastery_score this answer
                             (+learning gain / -lost ground)
      ctx["review_due"]    : question was served because spaced review
                             was due -> retention signal
      ctx["frustration"]   : session frustration level 0..1 -> extra
                             penalty on misses, small recovery bonus
    """
    p = params
    ctx = ctx or {}
    reward = 0.0

    if is_correct:
        reward += p["r_correct"]

        if estimated_time and estimated_time > 0 and response_time <= estimated_time * p["speed_ratio"]:
            reward += p["r_speed"]

        reward += min(consec_correct * p["r_streak"], p["streak_cap"])

        if confidence == "very_sure":
            reward += p["conf_very_bonus"]
        elif confidence == "fairly_sure":
            reward += p["conf_fairly_bonus"]

        if hint_used:
            reward -= p["hint_pen_correct"]
    else:
        reward -= p["r_wrong"]
        reward -= min(consec_wrong * p["wrong_streak_pen"], p["wrong_streak_cap"])

        if hint_used:
            reward -= p["hint_pen_wrong"]

        if confidence == "very_sure":
            reward -= p["overconfidence_penalty"]

    # ---- memory-aware terms ----------------------------------------------

    # Learning gain: reward actual mastery movement on this topic
    # (clamped so one answer can never dominate the signal).
    try:
        mastery_delta = float(ctx.get("mastery_delta", 0.0) or 0.0)
    except (TypeError, ValueError):
        mastery_delta = 0.0
    reward += p["w_learning_gain"] * max(-2.0, min(4.0, mastery_delta))

    # Retention: answering a due spaced-repetition item correctly is the
    # strongest evidence of durable learning.
    if ctx.get("review_due"):
        reward += p["w_retention"] if is_correct else -p["w_retention"] * 0.5

    # Frustration: misses while the session is deteriorating cost extra;
    # recovering (correct while frustrated) earns a small bonus.
    try:
        frustration = float(ctx.get("frustration", 0.0) or 0.0)
    except (TypeError, ValueError):
        frustration = 0.0
    if frustration >= 0.45:
        if is_correct:
            reward += p["w_frustration"] * 0.4 * frustration
        else:
            reward -= p["w_frustration"] * frustration

    return round(reward, 3)


# ---------------------------------------------------------------------------
# Learning the parameters
# ---------------------------------------------------------------------------

def adapt_after_answer(
    params: dict,
    stats: dict,
    ev: Dict[str, Any],
) -> Tuple[Dict[str, Any], Dict[str, Any], Dict[str, Any]]:
    """
    Update this user's parameters from ONE new experience.

    ev keys: reward, td_error, is_correct, response_ratio (time/estimated or
             None), confidence, hint_used, source, state_key, action_idx

    Returns (new_params, new_stats, changes) - inputs are not mutated.
    `changes` lists every parameter that moved (for the dataset / debugging).
    """
    p = dict(params)
    s = copy.deepcopy(stats)
    before = dict(p)

    s["n"] += 1
    n = s["n"]

    reward = float(ev["reward"])
    td = float(ev["td_error"])
    correct = 1.0 if ev["is_correct"] else 0.0

    # ---- visit counts (drive per-pair alpha decay) ----------------------
    key = f"{ev['state_key']}|{ev['action_idx']}"
    s["visits"][key] = s["visits"].get(key, 0) + 1

    # ---- running statistics ---------------------------------------------
    s["td_abs_ema"] = 0.9 * s["td_abs_ema"] + 0.1 * abs(td)

    d = reward - s["reward_mean"]
    s["reward_mean"] += 0.1 * d
    s["reward_var"] = 0.9 * (s["reward_var"] + 0.1 * d * d)

    s["acc_fast"] += 0.20 * (correct - s["acc_fast"])
    s["acc_slow"] += 0.03 * (correct - s["acc_slow"])

    ratio = ev.get("response_ratio")
    if ev["is_correct"] and not ev.get("hint_used") and ratio is not None and ratio > 0:
        s["speed_n"] += 1
        if s["speed_ratio_ema"] is None:
            s["speed_ratio_ema"] = ratio
        else:
            s["speed_ratio_ema"] += 0.15 * (ratio - s["speed_ratio_ema"])

    if ev.get("confidence") == "very_sure":
        s["very_sure_n"] += 1
        rate = max(0.10, 1.0 / s["very_sure_n"])
        s["very_sure_acc"] += rate * (correct - s["very_sure_acc"])

    # Credit this reward to the source of the PREVIOUS decision (the one
    # that picked the difficulty this question was served at).
    prev = s.get("last_source")
    if prev:
        group = "rules" if prev == "rules" else "rl"
        s["src_n"][group] += 1
        rate = max(0.10, 1.0 / s["src_n"][group])
        s["src_reward"][group] += rate * (reward - s["src_reward"][group])
    s["last_source"] = ev.get("source")

    # ---- alpha: faster if the user keeps surprising the model ----------
    if n % 10 == 0:
        if s["td_abs_ema"] > 0.80:
            p["alpha"] *= 1.06
        elif s["td_abs_ema"] < 0.25:
            p["alpha"] *= 0.94

    # ---- gamma: predictable users -> look further ahead ----------------
    if n >= 10:
        std = math.sqrt(max(s["reward_var"], 0.0))
        target = 0.95 - 0.25 * min(std, 1.0)
        p["gamma"] += 0.05 * (target - p["gamma"])

    # ---- epsilon: decay, but re-explore if behaviour changed -----------
    p["epsilon"] = max(p["epsilon_min"], p["epsilon"] * p["epsilon_decay"])
    if n >= 10 and (s["acc_slow"] - s["acc_fast"]) > 0.25 and (n - s["last_reexplore"]) >= 10:
        p["epsilon"] = min(p["epsilon_start"], p["epsilon"] + 0.05)
        s["last_reexplore"] = n

    # ---- reward weights: personal baselines ----------------------------
    if s["speed_n"] >= 5 and s["speed_ratio_ema"] is not None:
        # "fast" means faster than THIS user's own typical pace
        p["speed_ratio"] = s["speed_ratio_ema"] * 0.90

    if s["very_sure_n"] >= 5:
        acc = s["very_sure_acc"]
        p["conf_very_bonus"] = 0.20 * _clamp((acc - 0.5) / 0.4, 0.0, 1.0)
        p["overconfidence_penalty"] = 0.25 * (1.0 - acc)

    # ---- trust in RL vs rule overrides ---------------------------------
    if n % 5 == 0 and s["src_n"]["rl"] >= 5 and s["src_n"]["rules"] >= 5:
        diff = s["src_reward"]["rl"] - s["src_reward"]["rules"]
        p["rl_trust_offset"] += _clamp(0.10 * diff, -0.02, 0.02)

    # ---- clamp + round --------------------------------------------------
    for k, (lo, hi) in BOUNDS.items():
        p[k] = round(_clamp(p[k], lo, hi), 5)

    for k in ("td_abs_ema", "reward_mean", "reward_var", "acc_fast", "acc_slow", "very_sure_acc"):
        s[k] = round(s[k], 5)
    if s["speed_ratio_ema"] is not None:
        s["speed_ratio_ema"] = round(s["speed_ratio_ema"], 5)
    for g in ("rl", "rules"):
        s["src_reward"][g] = round(s["src_reward"][g], 5)

    changes = {
        k: [before[k], p[k]]
        for k in p
        if k != "version" and isinstance(p[k], float) and abs(p[k] - before[k]) > 1e-9
    }
    return p, s, changes


def params_for_display(params: dict, stats: dict) -> Dict[str, Any]:
    """Compact, frontend-friendly summary."""
    return {
        "alpha": round(params["alpha"], 4),
        "gamma": round(params["gamma"], 4),
        "epsilon": round(params["epsilon"], 4),
        "speed_ratio": round(params["speed_ratio"], 3),
        "conf_very_bonus": round(params["conf_very_bonus"], 3),
        "overconfidence_penalty": round(params["overconfidence_penalty"], 3),
        "rl_trust_offset": round(params["rl_trust_offset"], 3),
        "updates": stats.get("n", 0),
        "td_error_ema": round(stats.get("td_abs_ema", 0.0), 3),
        "reward_volatility": round(math.sqrt(max(stats.get("reward_var", 0.0), 0.0)), 3),
    }
