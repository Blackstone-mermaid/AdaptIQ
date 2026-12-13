"""
End-to-end test of per-user RL personalization (uses a throw-away SQLite DB).

    python test_rl_personalization.py

Checks:
  1. every user gets their own parameter row
  2. parameters are learned separately (two different users diverge)
  3. every answer is written to the dataset table
  4. a brand-new session ("login again") reloads the SAME weights + params
  5. dataset export (json + csv) works and is per-user
"""
import os, sys, tempfile, random

tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{tmp}/test.db"
os.environ["SECRET_KEY"] = "test-secret"
os.environ.setdefault("RL_EPSILON", "0.30")
random.seed(7)

from fastapi.testclient import TestClient
from database.db import create_tables, SessionLocal
from models.models import Question, UserRLParams, RLExperience, RLState
from main import app

create_tables()
client = TestClient(app)


def register(name):
    r = client.post("/api/auth/register", json={
        "username": name, "email": f"{name}@x.com", "password": "pw123456"})
    assert r.status_code == 200, r.text
    return r.json()


def login(name):
    r = client.post("/api/auth/login", json={"email": f"{name}@x.com", "password": "pw123456"})
    assert r.status_code == 200, r.text
    return r.json()


def hdr(tok):
    return {"Authorization": f"Bearer {tok['access_token']}"}


# questions
db = SessionLocal()
qids = []
for i in range(40):
    q = Question(topic="Python", subtopic="x", difficulty=["easy", "medium", "hard"][i % 3],
                 question_text=f"q{i}", options=["a", "b", "c", "d"], correct_answer=1,
                 explanation="e", estimated_time=30, ai_generated=False)
    db.add(q); db.flush(); qids.append(q.id)
db.commit(); db.close()

alice = register("alice")
bob = register("bob")
assert alice["rl_profile"]["loaded"] and bob["rl_profile"]["loaded"]
print("1. register -> each user has an RL profile")

def play(tok, n, p_correct, rt, conf):
    for i in range(n):
        ok = random.random() < p_correct
        r = client.post("/api/quiz/submit", headers=hdr(tok), json={
            "question_id": qids[i % len(qids)],
            "selected_answer": 1 if ok else 0,
            "response_time": rt, "confidence": conf, "hint_used": False})
        assert r.status_code == 200, r.text

# Alice: accurate, fast, confident.  Bob: often wrong, slow, but "very_sure" (overconfident)
play(alice, 60, 0.92, 8, "very_sure")
play(bob, 60, 0.35, 28, "very_sure")

pa = client.get("/api/quiz/rl-profile?include_q_table=true", headers=hdr(alice)).json()
pb = client.get("/api/quiz/rl-profile?include_q_table=true", headers=hdr(bob)).json()

print("\n2. learned parameters differ per user:")
keys = ["alpha", "gamma", "epsilon", "speed_ratio", "conf_very_bonus", "overconfidence_penalty", "rl_trust_offset"]
print(f"   {'param':24s}{'alice':>10s}{'bob':>10s}")
for k in keys:
    print(f"   {k:24s}{pa['params'][k]:>10}{pb['params'][k]:>10}")
assert pa["params"] != pb["params"]
assert pb["params"]["overconfidence_penalty"] > pa["params"]["overconfidence_penalty"], "bob is overconfident"
assert pa["params"]["speed_ratio"] < pb["params"]["speed_ratio"], "alice is faster than bob"
assert pa["q_table"] != pb["q_table"]

print("\n3. dataset rows written:", pa["experience_records"], pb["experience_records"])
assert pa["experience_records"] == 60 and pb["experience_records"] == 60

# 4. simulate logout -> login: brand-new DB session, values must be identical
saved_a = pa["all_params"]; saved_q = pa["q_table"]
alice2 = login("alice")
rp = alice2["rl_profile"]
assert rp["loaded"] and rp["total_answers"] == 60
assert rp["params"]["alpha"] == round(saved_a["alpha"], 4)
assert rp["params"]["gamma"] == round(saved_a["gamma"], 4)
assert rp["params"]["epsilon"] == round(saved_a["epsilon"], 4)
assert rp["q_states"] == len(saved_q)
pa2 = client.get("/api/quiz/rl-profile?include_q_table=true", headers=hdr(alice2)).json()
assert pa2["q_table"] == saved_q and pa2["all_params"] == saved_a
print(f"\n4. re-login reloaded alice: {rp['q_states']} Q-states, params identical, load_count={rp['load_count']}")

# continuing to learn after reload keeps building on the same values
play(alice2, 5, 0.9, 8, "very_sure")
pa3 = client.get("/api/quiz/rl-profile", headers=hdr(alice2)).json()
assert pa3["total_answers"] == 65 and pa3["experience_records"] == 65
print("   ...and learning continues from the loaded state (65 answers)")

# 5. export
j = client.get("/api/quiz/rl-dataset?format=json", headers=hdr(alice2)).json()
assert j["records"] == 65 and all(r["user_id"] == j["data"][0]["user_id"] for r in j["data"])
c = client.get("/api/quiz/rl-dataset?format=csv", headers=hdr(bob))
assert c.status_code == 200 and c.text.count("\n") == 61
print("\n5. dataset export ok. sample row:")
row = j["data"][-1]
print("  ", {k: row[k] for k in ["step", "state_key", "action", "action_source", "reward", "next_state_key", "td_error", "alpha_used", "gamma", "epsilon"]})

# DB-level proof
db = SessionLocal()
assert db.query(UserRLParams).count() == 2
assert db.query(RLExperience).count() == 125
print("\nDB rows: user_rl_params=2, rl_experience_log=125  -> ALL TESTS PASSED")
