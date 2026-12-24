"""
Provider abstraction for AI Tutor and Quiz Generation.

Supports multiple providers with a unified interface:
- Groq (OpenAI-compatible)
- xAI Grok (OpenAI-compatible)
- Structured response validation
- Consistent error handling
"""

from __future__ import annotations

import os
import json
import re
import asyncio
import logging
from typing import Any, Dict, List, Optional, Tuple, Literal
from abc import ABC, abstractmethod

import httpx

# Import os was already added above

logger = logging.getLogger(__name__)

# ============================================================
# Environment Configuration
# ============================================================

from dotenv import load_dotenv
load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip()
GROQ_BASE_URL = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")

XAI_API_KEY = os.getenv("XAI_API_KEY", "").strip()
XAI_MODEL = os.getenv("XAI_MODEL", "grok-4.3").strip()
XAI_BASE_URL = os.getenv("XAI_BASE_URL", "https://api.x.ai/v1").rstrip("/")

REQUEST_TIMEOUT = int(os.getenv("AI_TIMEOUT", "90"))
MAX_RETRIES = int(os.getenv("AI_MAX_RETRIES", "6"))


# ============================================================
# Provider Interface
# ============================================================

class LLMProvider(ABC):
    """Abstract base class for LLM providers."""
    
    @abstractmethod
    async def chat_completion(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 8000,
        response_format: Optional[Dict[str, str]] = None,
    ) -> Tuple[str, Dict[str, Any]]:
        """
        Execute a chat completion request.
        
        Returns (response_text, metadata_dict)
        """
        pass
    
    @abstractmethod
    def validate_response(self, response: str, expected_schema: Optional[Dict] = None) -> bool:
        """Validate that the response matches expected format."""
        pass
    
    @abstractmethod
    def get_status(self) -> Dict[str, Any]:
        """Return provider status and configuration."""
        pass


class GroqProvider(LLMProvider):
    """Groq provider (OpenAI-compatible API)."""
    
    def __init__(self, api_key: str, model: str, base_url: str):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url
        self._last_error: Optional[str] = None
        self._last_ok: bool = False
    
    async def chat_completion(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 8000,
        response_format: Optional[Dict[str, str]] = None,
    ) -> Tuple[str, Dict[str, Any]]:
        timeout = httpx.Timeout(REQUEST_TIMEOUT, connect=15.0)
        
        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if response_format:
            payload["response_format"] = response_format
        
        async with httpx.AsyncClient(timeout=timeout) as client:
            for attempt in range(1, MAX_RETRIES + 1):
                try:
                    resp = await client.post(
                        f"{self.base_url}/chat/completions",
                        headers={
                            "Authorization": f"Bearer {self.api_key}",
                            "Content-Type": "application/json",
                        },
                        json=payload,
                    )
                    
                    if resp.status_code != 200:
                        self._last_error = f"HTTP {resp.status_code}: {resp.text[:200]}"
                        self._last_ok = False
                        if resp.status_code in (429, 500, 502, 503) and attempt < MAX_RETRIES:
                            await asyncio.sleep(min(2 ** (attempt - 1) * 5, 60))
                            continue
                        raise Exception(self._last_error)
                    
                    data = resp.json()
                    content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
                    if not content:
                        raise Exception("Empty response from provider")
                    
                    self._last_error = None
                    self._last_ok = True
                    return content, {"provider": "groq", "model": self.model}
                    
                except Exception as e:
                    self._last_error = str(e)
                    self._last_ok = False
                    if attempt < MAX_RETRIES:
                        await asyncio.sleep(min(2 ** (attempt - 1) * 5, 60))
                        continue
                    raise
    
    def validate_response(self, response: str, expected_schema: Optional[Dict] = None) -> bool:
        """Validate JSON response if schema provided."""
        if not expected_schema:
            return bool(response.strip())
        
        try:
            parsed = json.loads(response)
            if isinstance(expected_schema, dict):
                for key in expected_schema:
                    if key not in parsed:
                        return False
            return True
        except:
            return False
    
    def get_status(self) -> Dict[str, Any]:
        return {
            "provider": "groq",
            "model": self.model,
            "available": bool(self.api_key),
            "last_error": self._last_error,
            "last_ok": self._last_ok,
        }


class XAIProvider(LLMProvider):
    """xAI Grok provider (OpenAI-compatible API)."""
    
    def __init__(self, api_key: str, model: str, base_url: str):
        self.api_key = api_key
        self.model = model
        self.base_url = base_url
        self._last_error: Optional[str] = None
        self._last_ok: bool = False
    
    async def chat_completion(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: int = 8000,
        response_format: Optional[Dict[str, str]] = None,
    ) -> Tuple[str, Dict[str, Any]]:
        timeout = httpx.Timeout(REQUEST_TIMEOUT, connect=15.0)
        
        payload = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if response_format:
            payload["response_format"] = response_format
        
        async with httpx.AsyncClient(timeout=timeout) as client:
            for attempt in range(1, MAX_RETRIES + 1):
                try:
                    resp = await client.post(
                        f"{self.base_url}/chat/completions",
                        headers={
                            "Authorization": f"Bearer {self.api_key}",
                            "Content-Type": "application/json",
                        },
                        json=payload,
                    )
                    
                    if resp.status_code != 200:
                        self._last_error = f"HTTP {resp.status_code}: {resp.text[:200]}"
                        self._last_ok = False
                        if resp.status_code in (429, 500, 502, 503) and attempt < MAX_RETRIES:
                            await asyncio.sleep(min(2 ** (attempt - 1) * 5, 60))
                            continue
                        raise Exception(self._last_error)
                    
                    data = resp.json()
                    content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
                    if not content:
                        raise Exception("Empty response from provider")
                    
                    self._last_error = None
                    self._last_ok = True
                    return content, {"provider": "xai", "model": self.model}
                    
                except Exception as e:
                    self._last_error = str(e)
                    self._last_ok = False
                    if attempt < MAX_RETRIES:
                        await asyncio.sleep(min(2 ** (attempt - 1) * 5, 60))
                        continue
                    raise
    
    def validate_response(self, response: str, expected_schema: Optional[Dict] = None) -> bool:
        if not expected_schema:
            return bool(response.strip())
        
        try:
            parsed = json.loads(response)
            if isinstance(expected_schema, dict):
                for key in expected_schema:
                    if key not in parsed:
                        return False
            return True
        except:
            return False
    
    def get_status(self) -> Dict[str, Any]:
        return {
            "provider": "xai",
            "model": self.model,
            "available": bool(self.api_key),
            "last_error": self._last_error,
            "last_ok": self._last_ok,
        }


# ============================================================
# Provider Factory
# ============================================================

def get_provider() -> Optional[LLMProvider]:
    """Get the active LLM provider based on configuration."""
    # Auto-detect: if XAI key starts with gsk_, it's actually a Groq key
    if XAI_API_KEY.startswith("gsk_"):
        if GROQ_API_KEY:
            return GroqProvider(GROQ_API_KEY, GROQ_MODEL, GROQ_BASE_URL)
        return GroqProvider(XAI_API_KEY, GROQ_MODEL, GROQ_BASE_URL)
    
    # Explicit Groq
    if GROQ_API_KEY:
        return GroqProvider(GROQ_API_KEY, GROQ_MODEL, GROQ_BASE_URL)
    
    # xAI
    if XAI_API_KEY:
        return XAIProvider(XAI_API_KEY, XAI_MODEL, XAI_BASE_URL)
    
    return None


def get_all_providers() -> List[Dict[str, Any]]:
    """Get status of all configured providers."""
    providers = []
    
    if GROQ_API_KEY:
        groq = GroqProvider(GROQ_API_KEY, GROQ_MODEL, GROQ_BASE_URL)
        providers.append(groq.get_status())
    
    if XAI_API_KEY and not XAI_API_KEY.startswith("gsk_"):
        xai = XAIProvider(XAI_API_KEY, XAI_MODEL, XAI_BASE_URL)
        providers.append(xai.get_status())
    
    return providers


# ============================================================
# Legacy Functions (backward compatibility)
# ============================================================

# For backward compatibility, define the global state variables
# that the old functions expect
_PROVIDER = "unknown"
_API_KEY = ""
_BASE_URL = ""
_DEFAULT_MODEL = ""
_state = {
    "provider": "unknown",
    "model": "",
    "last_error": None,
    "last_ok": False,
}

def _resolve_provider_legacy() -> Tuple[str, str, str, str]:
    """Legacy provider resolution for backward compatibility."""
    if GROQ_API_KEY:
        return "groq", GROQ_API_KEY, GROQ_BASE_URL, GROQ_MODEL
    if XAI_API_KEY.startswith("gsk_"):
        return "groq", XAI_API_KEY, GROQ_BASE_URL, GROQ_MODEL
    return "xai", XAI_API_KEY, XAI_BASE_URL, XAI_MODEL

def _update_global_state():
    global _PROVIDER, _API_KEY, _BASE_URL, _DEFAULT_MODEL, _state
    _PROVIDER, _API_KEY, _BASE_URL, _DEFAULT_MODEL = _resolve_provider_legacy()
    _state["provider"] = _PROVIDER
    _state["model"] = _DEFAULT_MODEL

async def _grok_request_legacy(prompt: str) -> str:
    """Legacy wrapper using new provider abstraction."""
    _update_global_state()
    provider = get_provider()
    if not provider:
        raise Exception("No AI provider configured")
    
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": prompt},
    ]
    
    response, meta = await provider.chat_completion(
        messages,
        temperature=0.7,
        max_tokens=8000,
        response_format={"type": "json_object"},
    )
    
    # Update state
    _state["last_error"] = provider._last_error
    _state["last_ok"] = provider._last_ok
    
    return response

# Override the old _grok_request to use the new implementation
_grok_request = _grok_request_legacy

async def get_status() -> Dict[str, Any]:
    """Get AI provider status."""
    providers = get_all_providers()
    active = get_provider()
    
    return {
        "provider": active.__class__.__name__.replace("Provider", "").lower() if active else "none",
        "model": active.model if active else None,
        "available": active is not None,
        "last_error": active._last_error if active else None,
        "last_ok": active._last_ok if active else False,
        "all_providers": providers,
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

    decoder = json.JSONDecoder()
    for index, char in enumerate(cleaned):
        if char != "{":
            continue
        try:
            value, _ = decoder.raw_decode(cleaned[index:])
            if isinstance(value, dict):
                return value
        except Exception:
            pass

    raise ValueError("No valid JSON found in Grok response.")


# ============================================================
# Errors
# ============================================================

class GrokError(Exception):
    """Raised for API failures. `retryable` controls the retry loop."""

    def __init__(self, message: str, status: Optional[int] = None,
                 retryable: bool = False, retry_after: Optional[float] = None):
        self.retry_after = retry_after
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
        # Groq tells us exactly how long to wait: "try again in 23.5s"
        wait = None
        m = re.search(r"try again in ([0-9.]+)s", body or "", re.IGNORECASE)
        if m:
            try:
                wait = float(m.group(1))
            except ValueError:
                wait = None
        return GrokError(
            f"429 rate limited. ({snippet})", status,
            retryable=True, retry_after=wait,
        )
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
        "max_tokens": 8000,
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
                # honour provider wait hints (Groq TPM windows need 10-60s)
                hinted = getattr(last_exc, "retry_after", None)
                if hinted:
                    delay = min(hinted + 1.5, 90.0)
                else:
                    delay = min(2 ** (attempt - 1) * 5, 60.0)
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
    "introduction",   # topic intro + why it matters
    "concept",        # core concepts explained step by step
    "definitions",    # important definitions & terminology
    "subtopics",      # breakdown of subtopics
    "detailed",       # in-depth explanations (algorithms, derivations, diagrams-in-text)
    "examples",       # real-world / worked examples
    "formulas",       # key formulas (or "Not applicable")
    "comparison",     # comparison tables where relevant
    "advantages",     # advantages & disadvantages / applications
    "misconceptions", # common mistakes & misconceptions
    "exam_points",    # important examination points
    "interview",      # interview / exam questions with answers
    "summary",        # concise summary
    "key_takeaways",  # key takeaways + revision points
]

NOTES_PROMPT = """You are an expert professor creating comprehensive college-level
study notes for exam preparation.

Subject: {subject}
Topic: {topic}
{context_block}
Learning goal: {goal}

Write a JSON object with EXACTLY these keys. Each value is a STRING containing
markdown study-note content (headings, bullets, tables, LaTeX-ish math like
$E=mc^2$, code blocks where relevant):

{section_list}

Rules:
- Produce DETAILED, academically rigorous content - this is for real study,
  not a summary. Each section should be substantial (150-400 words typical).
- ADAPT the depth to the subject: OS/CS topics need algorithms, pseudocode,
  complexity and technical examples; Math needs derivations and solved
  problems; Humanities need chronology and key events. Do not force
  irrelevant content - if a section genuinely does not apply, write a single
  line saying so.
- GROUND the notes in the uploaded reference material when provided: prefer
  its terminology, notation, examples and emphasis. Where the material is
  silent, supplement from your own expertise. If documents conflict or seem
  wrong, note the uncertainty briefly instead of inventing facts.
- "detailed": the heart of the notes - step-by-step explanations,
  algorithms/pseudocode where applicable, worked examples.
- "comparison": markdown tables comparing related concepts/approaches.
- "exam_points": facts examiners love to test - edge cases, common traps,
  must-remember numbers/formulas.
- "interview": 8-12 questions each followed by a concise model answer.
- "key_takeaways": bullet list of revision points for last-minute review.

Return ONLY the JSON object, no markdown fences."""


MODIFY_PLAN_PROMPT = """You are editing study notes for a student.

Topic: {topic}
Student's instruction: "{instruction}"

The notes have these sections:
{section_index}

Decide which sections the instruction affects. Return ONLY a JSON object:
{{"targets": ["section_key1", "section_key2"]}}
Use ONLY keys from the list above. If the instruction is vague, pick the
1-3 most relevant sections. Max 4 targets."""


MODIFY_SECTION_PROMPT = """You are editing ONE section of study notes.

Topic: {topic}
Section: {section}
Student's instruction: "{instruction}"

Current section content:
{section_body}

Rewrite this section applying the instruction. Keep the same markdown
style and academic depth. Return ONLY a JSON object:
{{"text": "<full updated section text>"}}"""


async def modify_study_notes(
    subject: str,
    topic: str,
    instruction: str,
    sections: Dict[str, str],
) -> Tuple[Dict[str, str], Dict[str, Any]]:
    """
    Apply a natural-language edit instruction to note sections.

    Two-phase approach (robust for large notes + small model output
    limits):
      1. ask the model WHICH sections the instruction targets
      2. rewrite only those sections, one call each

    Returns (updated_sections, meta); unchanged sections pass through.
    """
    meta = {"model": _state["model"], "error": None}
    instruction = (instruction or "").strip()[:2000]
    if not instruction or not sections:
        return dict(sections), meta

    # ---- phase 1: pick target sections ----
    section_index = "\n".join(
        f'- "{k}": {str(v)[:120].strip()}' for k, v in sections.items()
    )
    plan_prompt = MODIFY_PLAN_PROMPT.format(
        topic=topic, instruction=instruction, section_index=section_index,
    )
    try:
        raw = await _grok_request(plan_prompt)
        parsed = extract_json(raw)
        targets = parsed.get("targets", []) if isinstance(parsed, dict) else []
        targets = [t for t in targets if t in sections][:4]
        if not targets:
            # fallback: let the model see everything is ambiguous -> concept+summary
            targets = [k for k in ("concept", "summary") if k in sections] or list(sections)[:1]
    except Exception as e:
        meta["error"] = f"plan phase failed: {type(e).__name__}: {e}"
        _state["last_error"] = meta["error"]
        return dict(sections), meta

    # ---- phase 2: rewrite each target section ----
    updated = dict(sections)
    changed = 0
    for sec in targets:
        body = str(sections.get(sec, ""))[:30000]
        prompt = MODIFY_SECTION_PROMPT.format(
            topic=topic, section=sec,
            instruction=instruction, section_body=body,
        )
        try:
            raw = await _grok_request(prompt)
            parsed = extract_json(raw)
            new_text = str(parsed.get("text", "")).strip()[:12000]
            if new_text:
                updated[sec] = new_text
                changed += 1
        except Exception as e:
            logger.warning("Section '%s' modify failed: %s", sec, e)

    if changed == 0 and targets:
        meta["error"] = "section rewrite failed for all targets"
    return updated, meta


async def generate_study_notes(
    topic: str,
    goal: Optional[str],
    context_text: str,
    subject: str = "",
    max_chars_per_section: int = 8000,
    batch_size: int = 2,
) -> Tuple[Dict[str, str], Dict[str, Any]]:
    """
    Generate the full structured study guide for a topic room.

    Sections are generated in small batches - a single 14-section JSON
    response is too large for the model's output limit and gets
    truncated. Returns ({section: body}, meta).
    """
    context_block = ""
    if context_text:
        context_block = (
            "\nReference material from the student's uploaded notes "
            "(ground every section in this when relevant):\n"
            f"""{context_text}\n"""
        )

    try:
        from ai.llm import get_provider as get_llm_provider
        provider = get_llm_provider()
        provider_info = provider.get_model_info()
    except Exception:
        provider = None
        provider_info = {"model": _state["model"]}
    meta = {"model": provider_info.get("model"), "error": None, "batches": 0}
    notes: Dict[str, str] = {}

    groups = [
        NOTE_SECTIONS[i:i + batch_size]
        for i in range(0, len(NOTE_SECTIONS), batch_size)
    ]

    from ai.llm import LLMProviderError
    if provider is None:
        meta["error"] = "No AI provider configured"
        return {}, meta
    for gi, group in enumerate(groups):
        section_list = "\n".join(f'- "{s}": <content>' for s in group)
        prompt = NOTES_PROMPT.format(
            subject=subject or "General",
            topic=topic,
            context_block=context_block,
            goal=goal or "general mastery",
            section_list=section_list,
        )
        prompt += (
            f"\n\n(This is part {gi + 1} of {len(groups)} of the guide - "
            "write ONLY the sections listed above, at full depth.)"
        )

        try:
            llm_result = await provider.generate(
                [
                    {"role": "system", "content": "Return only valid JSON. Do not use markdown fences."},
                    {"role": "user", "content": prompt},
                ],
                temperature=0.2,
                max_tokens=4000,
            )
            raw = llm_result.text
            parsed = extract_json(raw)
            got = 0
            for sec in group:
                body = str(parsed.get(sec, "")).strip()[:max_chars_per_section]
                if body:
                    notes[sec] = body
                    got += 1
            for k, v in parsed.items():
                if k in NOTE_SECTIONS and k not in notes and isinstance(v, str) and v.strip():
                    notes[k] = v.strip()[:max_chars_per_section]
            meta["batches"] += 1
            if got == 0:
                logger.warning(
                    "Notes batch %d/%d returned no usable sections",
                    gi + 1, len(groups),
                )
        except Exception as e:
            err = f"{type(e).__name__}: {e}"
            logger.error("Notes batch %d/%d failed: %s", gi + 1, len(groups), err)
            if not notes:
                meta["error"] = err
                _state["last_error"] = err
                _state["last_ok"] = False
                return {}, meta
            meta["error"] = f"partial: {err}"

    if not notes:
        meta["error"] = meta.get("error") or "Model returned no usable note sections."
        return {}, meta
    return notes, meta


# ============================================================
# Mixed-format assessments
# ============================================================

ASSESSMENT_TYPES = [
    "mcq",               # 4 options, auto-graded
    "truefalse",         # 2 options, auto-graded
    "assertion_reason",  # A/R combos, auto-graded
    "fillup",            # text answer, AI-graded
    "subjective",        # short answer, AI-graded
    "long_answer",       # essay, AI-graded
    "case",              # case-based, AI-graded
    "scenario",          # scenario-based, AI-graded
    "application",       # application/problem-solving, AI-graded
    "coding",            # coding problem, AI-graded
    "interview",         # interview question, AI-graded
    "conceptual",        # conceptual explanation, AI-graded
]

# auto-graded types need options+correct_answer; rest are AI/self graded
AUTO_GRADED_TYPES = {"mcq", "truefalse", "assertion_reason"}

ASSESSMENT_PROMPT = """You are an expert examiner creating a mixed-format assessment.

Subject: {subject}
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
  {{"type": "assertion_reason", "question_text": "Assertion (A): ... Reason (R): ...", "options": ["Both A and R are true and R is the correct explanation of A","Both A and R are true but R is NOT the correct explanation of A","A is true but R is false","A is false but R is true"], "correct_answer": 0, "explanation": "..."}},
  {{"type": "fillup", "question_text": "Complete: ...", "model_answer": "...", "explanation": "..."}},
  {{"type": "subjective", "question_text": "...", "model_answer": "...", "explanation": "..."}},
  {{"type": "long_answer", "question_text": "Explain/Discuss ...", "model_answer": "structured key points", "explanation": "..."}},
  {{"type": "case", "question_text": "Case: ... Question: ...", "model_answer": "...", "explanation": "..."}},
  {{"type": "scenario", "question_text": "Scenario: ... What should be done?", "model_answer": "...", "explanation": "..."}},
  {{"type": "application", "question_text": "A practical problem to solve ...", "model_answer": "step-by-step solution", "explanation": "..."}},
  {{"type": "coding", "question_text": "Write a function that ...", "model_answer": "pseudocode/key points", "explanation": "..."}},
  {{"type": "interview", "question_text": "...", "model_answer": "...", "explanation": "..."}},
  {{"type": "conceptual", "question_text": "Why/How/Explain the concept of ...", "model_answer": "...", "explanation": "..."}}
]}}

Rules:
- mcq/truefalse/assertion_reason MUST have "options" and 0-based
  "correct_answer" (assertion_reason always uses the 4 standard A/R
  options shown above).
- All other types MUST have "model_answer" describing what a good answer
  contains (key points, not necessarily full prose).
- Every question needs a short "explanation".
- Pick question types that genuinely fit THIS topic - e.g. coding for CS,
  derivations for math, chronology for history. Do not force every type.
- Vary difficulty; ground questions in the reference material when given.
- Return ONLY the JSON object."""


async def generate_assessment(
    topic: str,
    difficulty: str,
    count: int,
    context_text: str = "",
    performance_hint: str = "",
    allowed_types: Optional[List[str]] = None,
    subject: str = "",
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
        subject=subject or "General",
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

        if qtype in AUTO_GRADED_TYPES:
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




# ============================================================
# AI grading for subjective / long-answer questions
# ============================================================

GRADING_PROMPT = """You are a fair, rigorous examiner grading student answers.

Topic: {topic}
{perf_block}
For EACH question below, grade the student's answer against the model
answer using this rubric:
- conceptual_correctness (0-4)
- completeness (0-3)
- reasoning_clarity (0-3)
Total 0-10. Convert to a percentage: score_pct = total/10*100.

Be generous for partially-correct answers; deduct for factual errors,
missing key points, or irrelevant padding. If the student left it blank,
score 0.

QUESTIONS AND ANSWERS (JSON):
{items_json}

Return ONLY a JSON object:
{{"grades": [
  {{"index": 0, "score": 7.5, "feedback": "one-two sentence explanation of marks awarded/deducted", "missing": "key points missed (or empty)"}}
]}}
Return grades for EVERY index provided, in order."""


async def grade_answers(
    topic: str,
    questions: List[dict],
    answers: List[dict],
    performance_hint: str = "",
) -> Tuple[Dict[int, dict], Dict[str, Any]]:
    """
    AI-rubric grading for non-auto-graded question types.
    `answers` items: {"index": int, "text": str}
    Returns ({index: {score, feedback, missing}}, meta).
    """
    meta = {"model": _state["model"], "error": None}
    items = []
    for a in answers:
        i = int(a.get("index", -1))
        if i < 0 or i >= len(questions):
            continue
        q = questions[i]
        items.append({
            "index": len(items),
            "question": q.get("question_text", "")[:800],
            "type": q.get("type", ""),
            "model_answer": str(q.get("model_answer", ""))[:1200],
            "student_answer": str(a.get("text", ""))[:3000],
        })

    if not items:
        return {}, meta

    perf_block = f"Student context: {performance_hint}\n" if performance_hint else ""
    prompt = GRADING_PROMPT.format(
        topic=topic,
        perf_block=perf_block,
        items_json=json.dumps(items, ensure_ascii=False)[:55000],
    )

    try:
        raw = await _grok_request(prompt)
        parsed = extract_json(raw)
        grades_raw = parsed.get("grades", []) if isinstance(parsed, dict) else []
        out: Dict[int, dict] = {}
        for g in grades_raw:
            if not isinstance(g, dict):
                continue
            try:
                pos = int(g.get("index"))
            except (TypeError, ValueError):
                continue
            if 0 <= pos < len(items):
                try:
                    score = float(g.get("score", 0))
                except (TypeError, ValueError):
                    score = 0.0
                out[pos] = {
                    "score": round(max(0.0, min(100.0, score)), 1),
                    "feedback": str(g.get("feedback", ""))[:600],
                    "missing": str(g.get("missing", ""))[:400],
                }
        for pos in range(len(items)):
            out.setdefault(pos, {"score": 0.0, "feedback": "", "missing": ""})
        return out, meta
    except Exception as e:
        meta["error"] = f"{type(e).__name__}: {e}"
        _state["last_error"] = meta["error"]
        _state["last_ok"] = False
        logger.error("AI grading failed: %s", meta["error"])
        return {}, meta
