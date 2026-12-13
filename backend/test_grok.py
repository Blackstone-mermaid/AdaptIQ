"""
Run:  python test_grok.py
Prints the REAL result/error of the Grok integration (no silent fallback).
"""
import asyncio
from ai import grok_engine as g


async def main():
    print("Key set :", bool(g.XAI_API_KEY), "| model:", g.XAI_MODEL, "| url:", g.XAI_BASE_URL)
    if not g.XAI_API_KEY:
        print("ERROR: set XAI_API_KEY in backend/.env"); return

    qs, meta = await g.generate_questions_with_meta("Python", "Lists", "easy", 3)
    print("\nMETA:", meta)
    for i, q in enumerate(qs, 1):
        print(f"\nQ{i}. {q['question_text']}")
        for j, o in enumerate(q["options"]):
            print(f"   {'*' if j == q['correct_answer'] else ' '} {j}. {o}")
    if meta["source"] != "grok":
        print("\n>>> NOT fully AI generated. Reason:", meta["error"])


asyncio.run(main())
