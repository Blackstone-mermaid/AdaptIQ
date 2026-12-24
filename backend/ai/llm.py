from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from dataclasses import dataclass
from typing import Any, Dict, Optional, Type, TypeVar

import httpx
from pydantic import BaseModel, ValidationError
from dotenv import load_dotenv

load_dotenv()


logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


def _retry_delay(exc: LLMProviderError) -> float:
    if exc.status_code != 429:
        return 8.0
    match = re.search(r"try again in ([0-9]+(?:\.[0-9]+)?)s", str(exc), re.I)
    if match:
        return min(60.0, float(match.group(1)) + 2.0)
    return 15.0


@dataclass(frozen=True)
class LLMConfig:
    provider: str
    model: str
    api_key: str
    base_url: str
    temperature: float
    max_tokens: int
    timeout: int
    max_retries: int


class LLMProviderError(RuntimeError):
    def __init__(self, message: str, status_code: Optional[int] = None, retryable: bool = False):
        super().__init__(message)
        self.status_code = status_code
        self.retryable = retryable


@dataclass
class LLMResult:
    text: str
    provider: str
    model: str
    usage: Dict[str, Any]
    prompt_version: Optional[str] = None


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, str(default)))
    except ValueError:
        return default


def load_config() -> LLMConfig:
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    xai_key = os.getenv("XAI_API_KEY", "").strip()
    # Some existing .env files store a Groq gsk_ key in XAI_API_KEY.
    # Normalize that credential into Groq instead of sending it to xAI.
    if not groq_key and xai_key.startswith("gsk_"):
        groq_key = xai_key
    provider = os.getenv("LLM_PROVIDER", "").strip().lower()
    if not provider:
        provider = "groq" if groq_key else ("xai" if xai_key else "")
    provider = "groq" if provider in ("groq", "gsk") else "xai"

    if provider == "groq":
        api_key = groq_key or (xai_key if xai_key.startswith("gsk_") else "")
        model = os.getenv("LLM_MODEL", os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")).strip()
        base_url = os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")
    else:
        api_key = xai_key
        model = os.getenv("LLM_MODEL", os.getenv("XAI_MODEL", "grok-4.3")).strip()
        base_url = os.getenv("XAI_BASE_URL", "https://api.x.ai/v1").rstrip("/")

    return LLMConfig(
        provider=provider,
        model=model,
        api_key=api_key,
        base_url=base_url,
        temperature=max(0.0, min(2.0, _env_float("LLM_TEMPERATURE", 0.4))),
        max_tokens=max(1, _env_int("LLM_MAX_TOKENS", 8000)),
        timeout=max(1, _env_int("LLM_REQUEST_TIMEOUT", _env_int("AI_TIMEOUT", 90))),
        max_retries=max(0, min(5, _env_int("LLM_MAX_RETRIES", _env_int("AI_MAX_RETRIES", 3)))),
    )


class LLMProvider:
    async def generate(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> LLMResult:
        raise NotImplementedError

    async def generate_structured(
        self,
        messages: list[dict[str, str]],
        schema: Type[T],
        *,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
        prompt_version: Optional[str] = None,
    ) -> tuple[T, LLMResult]:
        raise NotImplementedError

    async def check_health(self) -> Dict[str, Any]:
        raise NotImplementedError

    def get_model_info(self) -> Dict[str, Any]:
        raise NotImplementedError


class OpenAICompatibleAdapter(LLMProvider):
    def __init__(self, config: LLMConfig):
        self.config = config

    async def generate(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
    ) -> LLMResult:
        if not self.config.api_key:
            raise LLMProviderError("No AI API key configured", retryable=False)

        payload = {
            "model": self.config.model,
            "messages": messages,
            "temperature": self.config.temperature if temperature is None else temperature,
            "max_tokens": self.config.max_tokens if max_tokens is None else max_tokens,
        }
        last_error: Optional[LLMProviderError] = None
        for attempt in range(self.config.max_retries + 1):
            try:
                async with httpx.AsyncClient(timeout=httpx.Timeout(self.config.timeout, connect=15)) as client:
                    response = await client.post(
                        f"{self.config.base_url}/chat/completions",
                        headers={
                            "Authorization": f"Bearer {self.config.api_key}",
                            "Content-Type": "application/json",
                        },
                        json=payload,
                    )
                if response.status_code != 200:
                    retryable = response.status_code in (429, 500, 502, 503, 504)
                    raise LLMProviderError(
                        f"{response.status_code}: {response.text[:300]}",
                        response.status_code,
                        retryable,
                    )
                data = response.json()
                content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
                if not content:
                    raise LLMProviderError("Empty response from provider", retryable=False)
                return LLMResult(
                    text=content,
                    provider=self.config.provider,
                    model=self.config.model,
                    usage=data.get("usage") or {},
                )
            except LLMProviderError as exc:
                last_error = exc
                if not exc.retryable or attempt >= self.config.max_retries:
                    raise
                await asyncio.sleep(_retry_delay(exc) if exc.status_code == 429 else min(2 ** attempt, 8))
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_error = LLMProviderError(str(exc), retryable=True)
                if attempt >= self.config.max_retries:
                    raise last_error
                await asyncio.sleep(15)

        raise last_error or LLMProviderError("Provider request failed")

    async def generate_structured(
        self,
        messages: list[dict[str, str]],
        schema: Type[T],
        *,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
        prompt_version: Optional[str] = None,
    ) -> tuple[T, LLMResult]:
        if not self.config.api_key:
            raise LLMProviderError("No AI API key configured", retryable=False)
        messages = list(messages)
        messages.append({
            "role": "system",
            "content": "Return a single valid JSON object matching the requested schema. Do not wrap JSON in markdown.",
        })
        payload = {
            "model": self.config.model,
            "messages": messages,
            "temperature": self.config.temperature if temperature is None else temperature,
            "max_tokens": self.config.max_tokens if max_tokens is None else max_tokens,
            "response_format": {"type": "json_object"},
        }
        last_error: Optional[LLMProviderError] = None
        for attempt in range(self.config.max_retries + 1):
            try:
                async with httpx.AsyncClient(timeout=httpx.Timeout(self.config.timeout, connect=15)) as client:
                    response = await client.post(
                        f"{self.config.base_url}/chat/completions",
                        headers={
                            "Authorization": f"Bearer {self.config.api_key}",
                            "Content-Type": "application/json",
                        },
                        json=payload,
                    )
                if response.status_code != 200:
                    retryable = response.status_code in (429, 500, 502, 503, 504)
                    raise LLMProviderError(
                        f"{response.status_code}: {response.text[:300]}",
                        response.status_code,
                        retryable,
                    )
                data = response.json()
                content = data.get("choices", [{}])[0].get("message", {}).get("content", "")
                if not content:
                    raise LLMProviderError("Empty response from provider", retryable=False)
                parsed = _extract_json(content)
                try:
                    model = schema.model_validate(parsed)
                except ValidationError as exc:
                    raise LLMProviderError(f"Structured output validation failed: {exc}", retryable=False)
                result = LLMResult(
                    text=content,
                    provider=self.config.provider,
                    model=self.config.model,
                    usage=data.get("usage") or {},
                    prompt_version=prompt_version,
                )
                return model, result
            except LLMProviderError as exc:
                last_error = exc
                if not exc.retryable or attempt >= self.config.max_retries:
                    raise
                await asyncio.sleep(_retry_delay(exc) if exc.status_code == 429 else min(2 ** attempt, 8))
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_error = LLMProviderError(str(exc), retryable=True)
                if attempt >= self.config.max_retries:
                    raise last_error
                await asyncio.sleep(15)
        raise last_error or LLMProviderError("Provider request failed")

    async def check_health(self) -> Dict[str, Any]:
        if not self.config.api_key:
            return {"provider": self.config.provider, "model": self.config.model, "available": False}
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(min(self.config.timeout, 15), connect=5)) as client:
                response = await client.get(
                    f"{self.config.base_url}/models",
                    headers={"Authorization": f"Bearer {self.config.api_key}"},
                )
            return {
                "provider": self.config.provider,
                "model": self.config.model,
                "available": response.status_code == 200,
                "status_code": response.status_code,
            }
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            return {"provider": self.config.provider, "model": self.config.model, "available": False, "error": str(exc)}

    def get_model_info(self) -> Dict[str, Any]:
        return {"provider": self.config.provider, "model": self.config.model}


class GroqAdapter(OpenAICompatibleAdapter):
    pass


class XAIAdapter(OpenAICompatibleAdapter):
    pass


def _extract_json(text: str) -> Any:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.I)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start >= 0 and end > start:
            return json.loads(cleaned[start:end + 1])
        raise LLMProviderError("Provider returned invalid JSON", retryable=False)


def get_provider(config: Optional[LLMConfig] = None) -> LLMProvider:
    config = config or load_config()
    if config.provider == "groq":
        return GroqAdapter(config)
    return XAIAdapter(config)


async def get_status() -> Dict[str, Any]:
    provider = get_provider()
    health = await provider.check_health()
    health.update(provider.get_model_info())
    return health
