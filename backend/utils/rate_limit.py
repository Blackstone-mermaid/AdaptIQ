"""
In-process sliding-window rate limiter (no external deps).

Usage as a FastAPI dependency:

    from utils.rate_limit import rate_limit

    @router.post("/login")
    def login(..., _rl=Depends(rate_limit(10, 60))):
        ...

Keys are "prefix:client_ip". Limits brute-force on auth endpoints and
protects the expensive AI generation endpoint. Single-process only -
for multi-worker deployments put a shared store (Redis) behind this.
"""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

_lock = threading.Lock()
_hits: dict = defaultdict(deque)  # key -> deque[timestamps]


def _client_key(request: Request, prefix: str) -> str:
    host = request.client.host if request.client else "unknown"
    # honour X-Forwarded-For when behind a proxy (Render/Vercel)
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        host = fwd.split(",")[0].strip()
    return f"{prefix}:{host}"


def rate_limit(limit: int, window_seconds: int, prefix: str = "rl"):
    """
    Returns a FastAPI dependency enforcing `limit` requests per
    `window_seconds` per client IP.
    """

    def dependency(request: Request):
        key = _client_key(request, prefix)
        now = time.monotonic()
        cutoff = now - window_seconds

        with _lock:
            q = _hits[key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= limit:
                retry = int(q[0] + window_seconds - now) + 1
                raise HTTPException(
                    status_code=429,
                    detail=f"Too many requests. Try again in {retry}s.",
                    headers={"Retry-After": str(retry)},
                )
            q.append(now)

            # periodic cleanup of idle keys
            if len(_hits) > 10000:
                for k in [k for k, v in _hits.items() if not v or v[-1] <= cutoff]:
                    _hits.pop(k, None)

    return dependency
