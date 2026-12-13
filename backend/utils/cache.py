"""
Tiny in-process TTL cache (thread-safe, no external deps).

Used for read-heavy GET endpoints (analytics, mastery, recommendations).
Every answer submission calls invalidate_user() so cached views never go
stale after learning happens.

Note: in-memory only - fine for a single-process dev server / small
deployment. For multi-worker prod, swap for Redis.
"""

from __future__ import annotations

import threading
import time
from typing import Any, Optional

_lock = threading.Lock()
_store: dict = {}  # key -> (expires_at, value)

DEFAULT_TTL = 30.0


def cache_get(key: str, ttl: float = DEFAULT_TTL) -> Optional[Any]:
    with _lock:
        item = _store.get(key)
        if item is None:
            return None
        expires_at, value = item
        if time.monotonic() > expires_at:
            _store.pop(key, None)
            return None
        return value


def cache_set(key: str, value: Any, ttl: float = DEFAULT_TTL) -> None:
    with _lock:
        _store[key] = (time.monotonic() + ttl, value)
        # opportunistic sweep so the dict can't grow forever
        if len(_store) > 5000:
            now = time.monotonic()
            for k in [k for k, (exp, _) in _store.items() if exp <= now]:
                _store.pop(k, None)


def cache_delete(key: str) -> None:
    with _lock:
        _store.pop(key, None)


def invalidate_prefix(prefix: str) -> int:
    """Drop every key starting with `prefix`. Returns count removed."""
    with _lock:
        keys = [k for k in _store if k.startswith(prefix)]
        for k in keys:
            _store.pop(k, None)
        return len(keys)


def invalidate_user(user_id: int) -> int:
    """Drop all cached views for one user (call after any write)."""
    return invalidate_prefix(f"u{user_id}:")
