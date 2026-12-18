"""Simple in-memory sliding-window rate limiter.

LIMITATION: state is per-process and resets on restart. For multi-worker or
multi-instance deployments replace this with Redis-backed limiting.
"""
import time
from collections import defaultdict, deque

from app.core.config import settings

_hits: dict[str, deque[float]] = defaultdict(deque)


def _prune(key: str, window: float, now: float) -> None:
    dq = _hits[key]
    while dq and now - dq[0] > window:
        dq.popleft()


def is_rate_limited(key: str, max_attempts: int | None = None, window_seconds: int | None = None) -> tuple[bool, int]:
    """Returns (limited, retry_after_seconds). Records the attempt when called."""
    max_attempts = max_attempts or settings.login_rate_limit_max_attempts
    window = window_seconds or settings.login_rate_limit_window_seconds
    now = time.monotonic()
    _prune(key, window, now)
    dq = _hits[key]
    if len(dq) >= max_attempts:
        retry_after = int(window - (now - dq[0])) + 1
        return True, max(1, retry_after)
    dq.append(now)
    return False, 0


def reset(key: str) -> None:
    _hits.pop(key, None)
