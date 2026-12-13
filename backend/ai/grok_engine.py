"""
Grok (xAI) Quiz Generation Engine
=================================

Adaptive Learning Companion

Replaces the old Gemini engine. xAI exposes an OpenAI-compatible
Chat Completions API, so we call it directly with httpx
(no extra SDK needed).

Features
--------
- Async (httpx.AsyncClient, no thread hop)
- Real retries with exponential backoff (429 / 5xx / timeouts)
- Enforced request timeout (AI_TIMEOUT)
- JSON mode (response_format=json_object) + tolerant parsing
- Partial results are KEPT; only the missing questions are re-requested
- Auto-recovery if the configured model name is unknown (uses /v1/models)
- Loud, specific errors: the failure reason is logged AND returned to the API
- Template fallback only as the very last resort
"""

from dotenv import load_dotenv

load_dotenv()

import os
import json
import re
import asyncio
import logging
from typing import Any, Dict, List, Optional, Tuple

import httpx

logger = logging.getLogger(__name__)

# ============================================================
# Environment
# ============================================================

XAI_API_KEY = os.getenv("XAI_API_KEY", "").strip()
XAI_MODEL = os.getenv("XAI_MODEL", "grok-4.3").strip()
XAI_BASE_URL = os.getenv("XAI_BASE_URL", "https://api.x.ai/v1").rstrip("/")

# Groq (OpenAI-compatible) - used when GROQ_API_KEY is set, or when the
# XAI_API_KEY actually holds a Groq key (gsk_... prefix).
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
GROQ_BASE_URL = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")


def _resolve_provider() -> Tuple[str, str, str, str]:
    """Pick (provider, api_key, base_url, default_model)."""
    if GROQ_API_KEY:
        return "groq", GROQ_API_KEY, GROQ_BASE_URL, GROQ_MODEL
    if XAI_API_KEY.startswith("gsk_"):
        # gsk_ keys belong to Groq, not xAI - don't send them to api.x.ai
        return "groq", XAI_API_KEY, GROQ_BASE_URL, GROQ_MODEL
    return "xai", XAI_API_KEY, XAI_BASE_URL, XAI_MODEL


_PROVIDER, _API_KEY, _BASE_URL, _DEFAULT_MODEL = _resolve_provider()

REQUEST_TIMEOUT = int(os.getenv("AI_TIMEOUT", "90"))
MAX_RETRIES = int(os.getenv("AI_MAX_RETRIES", "3"))

# Updated at runtime; shown by /status so you can see the real problem.
_state: Dict[str, Any] = {
    "provider": _PROVIDER,
    "model": _DEFAULT_MODEL,
    "last_error": None,
    "last_ok": None,
}

# ============================================================
# Prompt
# ============================================================

DIFFICULTY_GUIDE = {
    "easy": "Simple recall and beginner-level questions.",
    "medium": "Application-based questions requiring reasoning.",
    "hard": "Analytical questions requiring deeper understanding.",
}

SYSTEM_PROMPT = (
    "You are an expert quiz author. You reply with ONE valid JSON object and "
    "nothing else: no markdown, no code fences, no commentary."
)


def build_prompt(
    topic: str,
    subtopic: Optional[str],
    difficulty: str,
    count: int,
    existing_questions: Optional[List[str]] = None,
) -> str:
    focus = f"{topic} (focus: {subtopic})" if subtopic else topic
    guide = DIFFICULTY_GUIDE.get(difficulty, DIFFICULTY_GUIDE["medium"])

    avoid = ""
    if existing_questions:
        listed = "\n".join(f"- {q[:160]}" for q in existing_questions[:20])
        avoid = (
            "\nDo NOT repeat or closely paraphrase any of these existing "
            f"questions:\n{listed}\n"
        )

    return f"""Write {count} multiple-choice questions about: {focus}.
Difficulty: {difficulty}. {guide}
{avoid}
Rules:
- Each question has exactly 4 options and exactly ONE correct option.
- "correct_answer" is the 0-based index (0, 1, 2 or 3) of the correct option.
- Spread the correct answer position across 0-3; do not always use the same one.
- Options must be plausible, distinct, and must NOT start with "A)", "B)" etc.
- Do not use "All of the above" or "None of the above".
- "explanation" is 1-2 sentences explaining why the answer is correct.

Return exactly this JSON shape:
{{"questions": [{{"question_text": "...", "options": ["...", "...", "...", "..."], "correct_answer": 0, "explanation": "..."}}]}}"""


# ============================================================
# JSON extraction
# ============================================================

def extract_json(text: str) -> Dict[str, Any]:
    text = (text or "").strip()

    try:
        return json.loads(text)
    except Exception:
        pass

    cleaned = re.sub(r"```(?:json)?", "", text, flags=re.IGNORECASE)
    cleaned = cleaned.replace("```", "").strip()

    try:
        return json.loads(cleaned)
    except Exception:
        pass

    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start != -1 and end > start:
        try:
            return json.loads(cleaned[start : end + 1])
        except Exception:
            pass

    raise ValueError("No valid JSON found in Grok response.")


# ============================================================
# Errors
# ============================================================

class GrokError(Exception):
    """Raised for API failures. `retryable` controls the retry loop."""

    def __init__(self, message: str, status: Optional[int] = None, retryable: bool = False):
        super().__init__(message)
        self.status = status
        self.retryable = retryable


def _explain_http_error(status: int, body: str) -> GrokError:
    snippet = (body or "")[:300].replace("\n", " ")
    console = "console.groq.com" if _PROVIDER == "groq" else "console.x.ai"
    provider = "Groq" if _PROVIDER == "groq" else "xAI"

    if status in (401, 403):
        return GrokError(
            f"{status} auth error - API key is wrong, revoked, or lacks "
            f"access to this model. Check {console}. ({snippet})",
            status,
        )
    if status in (400, 404):
        return GrokError(
            f"{status} bad request / model not found - check model "
            f"('{_state['model']}'). ({snippet})",
            status,
        )
    if status == 402 or (status == 429 and "credit" in snippet.lower()):
        return GrokError(
            f"{status} no credits / quota - add credits at {console}. ({snippet})",
            status,
        )
    if status == 429:
        return GrokError(f"429 rate limited. ({snippet})", status, retryable=True)
    if status >= 500:
        return GrokError(f"{status} {provider} server error. ({snippet})", status, retryable=True)
    return GrokError(f"HTTP {status}: {snippet}", status)


# ============================================================
# xAI requests
# ============================================================

def _headers() -> Dict[str, str]:
    return {
        "Authorization": f"Bearer {_API_KEY}",
        "Content-Type": "application/json",
    }


async def _discover_model(client: httpx.AsyncClient) -> Optional[str]:
    """Ask the provider which models this key can use; pick a chat model."""
    resp = await client.get(f"{_BASE_URL}/models", headers=_headers())
    if resp.status_code != 200:
        return None

    ids = [m.get("id", "") for m in resp.json().get("data", [])]
    skip = (
        "image", "imagine", "video", "vision", "embed",
        "whisper", "guard", "tts", "playai", "orpheus",
    )
    candidates = [i for i in ids if i and not any(x in i for x in skip)]
    if not candidates:
        return None

    # Prefer fast/cheap chat variants - quiz generation needs no heavy reasoning
    prefs = ("versatile", "instant", "fast", "mini", "120b", "70b")
    for pref in prefs:
        for c in candidates:
            if pref in c:
                return c
    return sorted(candidates)[-1]


async def _chat_once(client: httpx.AsyncClient, prompt: str) -> str:
    payload = {
        "model": _state["model"],
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.7,
        "response_format": {"type": "json_object"},
    }

    resp = await client.post(
        f"{_BASE_URL}/chat/completions",
        headers=_headers(),
        json=payload,
    )

    if resp.status_code != 200:
        raise _explain_http_error(resp.status_code, resp.text)

    data = resp.json()
    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        raise GrokError(f"Unexpected response shape: {str(data)[:300]}", retryable=True)

    if not content or not content.strip():
        raise GrokError("Grok returned an empty response.", retryable=True)

    return content


async def _grok_request(prompt: str) -> str:
    """One logical request with retries, backoff and model auto-recovery."""
    if not _API_KEY:
        raise GrokError(
            "No AI API key configured. Set GROQ_API_KEY (console.groq.com) "
            "or XAI_API_KEY (console.x.ai, must start with xai-) in backend/.env."
        )

    timeout = httpx.Timeout(REQUEST_TIMEOUT, connect=15.0)
    last_exc: Optional[Exception] = None
    model_recovered = False

    async with httpx.AsyncClient(timeout=timeout) as client:
        for attempt in range(1, MAX_RETRIES + 1):
            try:
                return await _chat_once(client, prompt)

            except GrokError as e:
                last_exc = e

                # Unknown model -> look up a valid one once, then retry.
                if e.status in (400, 404) and not model_recovered:
                    model_recovered = True
                    new_model = await _discover_model(client)
                    if new_model and new_model != _state["model"]:
                        logger.warning(
                            "Model '%s' rejected; switching to '%s'",
                            _state["model"], new_model,
                        )
                        _state["model"] = new_model
                        continue

                if not e.retryable:
                    raise

            except (httpx.TimeoutException, httpx.TransportError) as e:
                last_exc = GrokError(
                    f"Network/timeout error talking to xAI "
                    f"({type(e).__name__}: {e}). Timeout is {REQUEST_TIMEOUT}s "
                    f"(AI_TIMEOUT).",
                    retryable=True,
                )

            if attempt < MAX_RETRIES:
                delay = 2 ** (attempt - 1)
                logger.warning(
                    "Grok attempt %d/%d failed: %s - retrying in %ss",
                    attempt, MAX_RETRIES, last_exc, delay,
                )
                await asyncio.sleep(delay)

    raise last_exc or GrokError("Unknown Grok failure.")


# ============================================================
# Validation
# ============================================================

def _validate_questions(
    raw: Any,
    topic: str,
    subtopic: Optional[str],
    seen: set,
) -> List[dict]:
    out: List[dict] = []
    if not isinstance(raw, list):
        return out

    for q in raw:
        if not isinstance(q, dict):
            continue

        text = str(q.get("question_text") or q.get("question") or "").strip()
        explanation = str(q.get("explanation") or "").strip()
        options = q.get("options")

        if not text or not isinstance(options, list) or len(options) != 4:
            continue

        options = [re.sub(r"^\s*[A-Da-d][\)\.\:]\s+", "", str(o)).strip() for o in options]
        if any(not o for o in options) or len(set(o.lower() for o in options)) != 4:
            continue

        try:
            answer = int(q.get("correct_answer"))
        except (TypeError, ValueError):
            continue
        if answer not in (0, 1, 2, 3):
            continue

        key = text.lower()
        if key in seen:
            continue
        seen.add(key)

        out.append({
            "question_text": text,
            "options": options,
            "correct_answer": answer,
            "explanation": explanation or "See the correct option above.",
            "subtopic": q.get("subtopic") or subtopic or topic,
            "estimated_time": int(q.get("estimated_time", 30) or 30),
            "tags": q.get("tags") or [topic.lower()],
        })

    return out


# ============================================================
# Fallback (last resort only)
# ============================================================

def _fallback_questions(topic: str, subtopic: Optional[str], difficulty: str, count: int) -> List[dict]:
    actual = subtopic or topic

    templates = [
        {
            "question_text": f"What is a fundamental concept of {actual}?",
            "options": [
                f"A core principle of {actual}",
                "An unrelated concept",
                "A common misconception",
                "None of the above",
            ],
            "correct_answer": 0,
            "explanation": f"Understanding the basics of {actual} is important.",
        },
        {
            "question_text": f"Why is {actual} important within {topic}?",
            "options": [
                "It helps build understanding",
                "It has no importance",
                "It is unrelated",
                "None of these",
            ],
            "correct_answer": 0,
            "explanation": f"{actual} contributes to understanding {topic}.",
        },
    ]

    questions = []
    for i in range(count):
        q = dict(templates[i % len(templates)])
        q["question_text"] = q["question_text"].rstrip("?") + f" (Q{i + 1})?"
        q["subtopic"] = actual
        q["estimated_time"] = 30
        q["tags"] = [topic.lower()]
        questions.append(q)
    return questions


# ============================================================
# Public API
# ============================================================

async def generate_questions_with_meta(
    topic: str,
    subtopic: Optional[str],
    difficulty: str,
    count: int,
    existing_texts: Optional[List[str]] = None,
) -> Tuple[List[dict], Dict[str, Any]]:
    """
    Returns (questions, meta). meta tells the caller what really happened:
      source: "grok" | "mixed" | "fallback"
      ai_count / fallback_count / model / error
    """
    existing_texts = list(existing_texts or [])
    seen = {t.strip().lower() for t in existing_texts}
    collected: List[dict] = []
    error: Optional[str] = None

    # Up to 2 rounds: initial request, then one top-up for whatever is missing.
    for round_no in range(2):
        missing = count - len(collected)
        if missing <= 0:
            break

        ask = missing if round_no == 0 else missing + 1
        prompt = build_prompt(
            topic, subtopic, difficulty, ask,
            existing_questions=existing_texts + [c["question_text"] for c in collected],
        )

        try:
            raw = await _grok_request(prompt)
            parsed = extract_json(raw)
            items = parsed.get("questions", []) if isinstance(parsed, dict) else parsed
            collected.extend(_validate_questions(items, topic, subtopic, seen))
            _state["last_error"] = None
            _state["last_ok"] = True
        except Exception as e:
            error = f"{type(e).__name__}: {e}"
            _state["last_error"] = error
            _state["last_ok"] = False
            logger.error("Grok generation failed (round %d): %s", round_no + 1, error)
            break  # retries already happened inside _grok_request

    collected = collected[:count]
    ai_count = len(collected)

    if ai_count >= count:
        return collected, {
            "source": "grok", "ai_count": ai_count, "fallback_count": 0,
            "model": _state["model"], "error": None,
        }

    if ai_count and not error:
        error = f"Grok returned only {ai_count}/{count} valid questions."

    filler = _fallback_questions(topic, subtopic, difficulty, count - ai_count)
    return collected + filler, {
        "source": "mixed" if ai_count else "fallback",
        "ai_count": ai_count,
        "fallback_count": len(filler),
        "model": _state["model"],
        "error": error or "Unknown error",
    }


async def generate_questions(
    topic: str,
    subtopic: Optional[str],
    difficulty: str,
    count: int,
    existing_texts: Optional[List[str]] = None,
) -> List[dict]:
    """Backwards-compatible wrapper (questions only)."""
    questions, _ = await generate_questions_with_meta(
        topic, subtopic, difficulty, count, existing_texts
    )
    return questions


# ============================================================
# Structured study notes (RAG-grounded)
# ============================================================

NOTE_SECTIONS = [
    "concept",        # beginner-friendly explanation
    "intermediate",   # deeper understanding
    "advanced",       # interview-level
    "definitions",    # core terminology
    "formulas",       # key formulas (or "N/A")
    "cheatsheet",     # quick revision guide
    "mindmap",        # topic relationships (text outline)
    "examples",       # real-life examples
    "mistakes",       # common mistakes / misconceptions
    "interview",      # important interview questions + answers
    "summary",        # last-minute revision notes
]

NOTES_PROMPT = """You are an expert teacher creating a complete study guide.

Topic: {topic}
{context_block}
Learning goal: {goal}

Write a JSON object with EXACTLY these keys, each containing a study-guide
section as a STRING (markdown allowed: headings, bullets, tables):

{section_list}

Rules:
- "concept": beginner-friendly explanation of the whole topic.
- "intermediate": deeper concepts and how they connect.
- "advanced": interview-level / expert understanding.
- "definitions": bullet list of core terms with 1-line definitions.
- "formulas": key formulas if applicable, else "Not applicable for this topic."
- "cheatsheet": ultra-compact revision bullets.
- "mindmap": text outline showing how subtopics relate (use indentation).
- "examples": 3-5 real-life/practical examples.
- "mistakes": frequent misconceptions and how to avoid them.
- "interview": 8-12 important interview questions each followed by a short answer.
- "summary": one-page last-minute revision notes.

Return ONLY the JSON object, no markdown fences."""


async def generate_study_notes(
    topic: str,
    goal: Optional[str],
    context_text: str,
    max_chars_per_section: int = 4000,
) -> Tuple[Dict[str, str], Dict[str, Any]]:
    """
    Generate the full structured study guide for a topic room.
    Returns ({section: body}, meta). Falls back to {} + error meta on failure.
    """
    context_block = ""
    if context_text:
        context_block = (
            "\nReference material from the student's uploaded notes "
            "(ground every section in this when relevant):\n"
            f"""{context_text}\n"""
        )

    section_list = "\n".join(f'- "{s}": <content>' for s in NOTE_SECTIONS)
    prompt = NOTES_PROMPT.format(
        topic=topic,
        context_block=context_block,
        goal=goal or "general mastery",
        section_list=section_list,
    )

    meta = {"model": _state["model"], "error": None}
    try:
        raw = await _grok_request(prompt)
        parsed = extract_json(raw)
        notes = {
            s: str(parsed.get(s, "")).strip()[:max_chars_per_section]
            for s in NOTE_SECTIONS
        }
        notes = {k: v for k, v in notes.items() if v}
        if not notes:
            raise GrokError("Model returned no usable note sections.")
        return notes, meta
    except Exception as e:
        meta["error"] = f"{type(e).__name__}: {e}"
        _state["last_error"] = meta["error"]
        _state["last_ok"] = False
        logger.error("Notes generation failed: %s", meta["error"])
        return {}, meta


# ============================================================
# Mixed-format assessments
# ============================================================

ASSESSMENT_TYPES = [
    "mcq",          # 4 options, auto-graded
    "truefalse",    # 2 options, auto-graded
    "fillup",       # text answer, self-graded
    "subjective",   # short answer, self-graded
    "case",         # case-based question, self-graded
    "coding",       # coding problem, self-graded
    "interview",    # interview question, self-graded
]

ASSESSMENT_PROMPT = """You are an expert examiner creating a mixed-format assessment.

Topic: {topic}
{context_block}
Difficulty mix: mostly {difficulty}; include a few one-step-easier and one-step-hard.
{perf_block}
Create {count} questions covering these types (label each with "type"):

{type_list}

Return ONLY this JSON:
{{"questions": [
  {{"type": "mcq", "question_text": "...", "options": ["..","..","..",".."], "correct_answer": 0, "explanation": "..."}},
  {{"type": "truefalse", "question_text": "... (True or False?)", "options": ["True","False"], "correct_answer": 0, "explanation": "..."}},
  {{"type": "fillup", "question_text": "Complete: ...", "model_answer": "...", "explanation": "..."}},
  {{"type": "subjective", "question_text": "...", "model_answer": "...", "explanation": "..."}},
  {{"type": "case", "question_text": "Case: ... Question: ...", "model_answer": "...", "explanation": "..."}},
  {{"type": "coding", "question_text": "Write a function that ...", "model_answer": "pseudocode/key points", "explanation": "..."}},
  {{"type": "interview", "question_text": "...", "model_answer": "...", "explanation": "..."}}
]}}

Rules:
- mcq/truefalse MUST have "options" (4 or 2) and 0-based "correct_answer".
- Other types MUST have "model_answer" (what a good answer contains).
- Every question needs a short "explanation".
- Vary difficulty; ground questions in the reference material when given.
- Return ONLY the JSON object."""


async def generate_assessment(
    topic: str,
    difficulty: str,
    count: int,
    context_text: str = "",
    performance_hint: str = "",
    allowed_types: Optional[List[str]] = None,
) -> Tuple[List[dict], Dict[str, Any]]:
    """
    Generate a mixed-format assessment grounded in RAG context and the
    student's performance hint. Returns (questions, meta).
    """
    types = allowed_types or ASSESSMENT_TYPES
    type_list = "\n".join(f"- {t}" for t in types)

    context_block = ""
    if context_text:
        context_block = (
            "\nReference material (ground questions in this):\n"
            f"{context_text}\n"
        )
    perf_block = ""
    if performance_hint:
        perf_block = f"\nStudent performance context: {performance_hint}\n"

    prompt = ASSESSMENT_PROMPT.format(
        topic=topic,
        context_block=context_block,
        difficulty=difficulty,
        perf_block=perf_block,
        count=count,
        type_list=type_list,
    )

    meta = {"model": _state["model"], "error": None}
    try:
        raw = await _grok_request(prompt)
        parsed = extract_json(raw)
        items = parsed.get("questions", []) if isinstance(parsed, dict) else parsed
        questions = _validate_assessment(items, types)
        if not questions:
            raise GrokError("Model returned no valid assessment questions.")
        return questions[:count], meta
    except Exception as e:
        meta["error"] = f"{type(e).__name__}: {e}"
        _state["last_error"] = meta["error"]
        _state["last_ok"] = False
        logger.error("Assessment generation failed: %s", meta["error"])
        return [], meta


def _validate_assessment(raw: Any, allowed: List[str]) -> List[dict]:
    out = []
    if not isinstance(raw, list):
        return out
    allowed_set = set(allowed)

    for q in raw:
        if not isinstance(q, dict):
            continue
        qtype = str(q.get("type") or "mcq").lower()
        if qtype not in allowed_set:
            qtype = "mcq" if "mcq" in allowed_set else allowed[0]

        text = str(q.get("question_text") or "").strip()
        if not text:
            continue

        item = {
            "type": qtype,
            "question_text": text,
            "explanation": str(q.get("explanation") or "").strip(),
            "estimated_time": int(q.get("estimated_time", 45) or 45),
        }

        if qtype in ("mcq", "truefalse"):
            options = q.get("options")
            if not isinstance(options, list) or len(options) < 2:
                continue
            options = [
                re.sub(r"^\s*[A-Da-d][\)\.\:]\s+", "", str(o)).strip()
                for o in options
            ][:4]
            try:
                answer = int(q.get("correct_answer"))
            except (TypeError, ValueError):
                continue
            if answer not in range(len(options)):
                continue
            item["options"] = options
            item["correct_answer"] = answer
        else:
            model = str(q.get("model_answer") or q.get("answer") or "").strip()
            if not model:
                continue
            item["model_answer"] = model

        out.append(item)
    return out


async def validate_subject(subject: str):
    subject = subject.strip()

    known_subjects = {
        "mathematics", "math", "algebra", "geometry", "calculus", "statistics",
        "probability", "trigonometry", "physics", "chemistry", "biology",
        "history", "geography", "economics", "finance", "accounting",
        "english", "literature", "psychology", "philosophy", "sociology",
        "computer science", "programming", "algorithms", "data structures",
        "machine learning", "artificial intelligence", "data science",
        "cybersecurity", "networking", "web development", "music theory",
    }

    if subject.lower() in known_subjects:
        return {"valid": True, "normalized": subject.title(), "reason": "Known subject"}

    if re.match(r"^[A-Za-z][A-Za-z\s\-]{2,60}$", subject):
        return {"valid": True, "normalized": subject.title(), "reason": "Accepted subject"}

    return {"valid": False, "normalized": "", "reason": "Invalid subject name"}


async def get_status():
    provider_name = "Groq" if _PROVIDER == "groq" else "Grok (xAI)"
    configured = bool(_API_KEY)

    if not configured:
        message = "Add GROQ_API_KEY or XAI_API_KEY to backend/.env"
    elif _state["last_error"]:
        message = f"{provider_name} configured ({_state['model']}) but last call failed: {_state['last_error']}"
    else:
        message = f"{provider_name} ready ({_state['model']})"

    return {
        "provider": provider_name,
        "model": _state["model"],
        "available": configured,
        "setup_needed": not configured,
        "last_error": _state["last_error"],
        "message": message,
    }


# ============================================================
# Free-form chat (AI Tutor)
# ============================================================

async def chat_completion(
    messages: List[Dict[str, str]],
    temperature: float = 0.4,
) -> Tuple[str, Dict[str, Any]]:
    """
    Simple chat completion for the AI Tutor. `messages` uses the
    OpenAI-style [{"role","content"}] format; we flatten to a single
    prompt for the underlying single-turn request API.
    """
    meta = {"model": _state["model"], "error": None}

    if not _API_KEY:
        meta["error"] = "No AI API key configured."
        return "", meta

    # flatten conversation into one prompt (system + history + latest)
    parts = []
    for m in messages:
        role = (m.get("role") or "user").lower()
        content = (m.get("content") or "").strip()
        if not content:
            continue
        if role == "system":
            parts.append(f"[Instructions]\n{content}")
        elif role == "assistant":
            parts.append(f"Tutor: {content}")
        else:
            parts.append(f"Student: {content}")
    prompt = "\n\n".join(parts) + "\n\nTutor:"

    try:
        raw = await _grok_request(prompt)
        return raw.strip(), meta
    except Exception as e:
        meta["error"] = f"{type(e).__name__}: {e}"
        _state["last_error"] = meta["error"]
        _state["last_ok"] = False
        return "", meta
