"""
In-process sliding-window rate limiter (no external deps).

Usage as a FastAPI dependency:

    from utils.rate_limit import rate_limit

    @router.post("/login")
    def login(..., _throttle=Depends(rate_limit(10, 60))):
        ...

Keys are "prefix:client_ip" or "prefix:user_id" for user-based limits.
Limits brute-force on auth endpoints and protects expensive AI generation endpoints.
Single-process only - for multi-worker deployments put a shared store (Redis) behind this.
"""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status

_lock = threading.Lock()
_hits: dict = defaultdict(deque)  # key -> deque[timestamps]


def _client_key(request: Request, prefix: str) -> str:
    host = request.client.host if request.client else "unknown"
    # honour X-Forwarded-For when behind a proxy (Render/Vercel)
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        host = fwd.split(",")[0].strip()
    return f"{prefix}:{host}"


def _user_key(user_id: int, prefix: str) -> str:
    """Create rate limit key based on user ID for user-based limits."""
    return f"{prefix}:user:{user_id}"


def rate_limit(limit: int, window_seconds: int, prefix: str = "api", per_user: bool = False):
    """
    Returns a FastAPI dependency enforcing `limit` requests per
    `window_seconds` per client IP or per user.
    
    Args:
        limit: Maximum number of requests allowed
        window_seconds: Time window in seconds
        prefix: Prefix for the rate limit key
        per_user: If True, rate limit per user instead of per IP
    """

    def dependency(request: Request = None, user_id: int = None):
        if per_user and user_id is not None:
            key = _user_key(user_id, prefix)
        else:
            if request is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Rate limiting error: missing request context"
                )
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
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={
                        "success": False,
                        "error": {
                            "code": "RATE_LIMIT_EXCEEDED",
                            "message": f"Too many requests. Try again in {retry}s.",
                            "retry_after": retry
                        }
                    },
                    headers={"Retry-After": str(retry)},
                )
            q.append(now)

            # periodic cleanup of idle keys
            if len(_hits) > 10000:
                for k in [k for k, v in _hits.items() if not v or v[-1] <= cutoff]:
                    _hits.pop(k, None)

    return dependency
