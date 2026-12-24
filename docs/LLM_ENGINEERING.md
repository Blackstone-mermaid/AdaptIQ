# LLM Engineering

Groq and xAI-compatible APIs are behind `backend/ai/llm.py`. Features use `generate`, `generate_structured`, `check_health`, and model metadata.

Configuration uses environment variables for provider, model, credentials, temperature, token limit, timeout, and retries. API keys are backend-only.

Prompts are centralized and versioned. Pydantic schemas validate syntax and selected semantic constraints. Provider/validation failures are handled without indefinite retry.
