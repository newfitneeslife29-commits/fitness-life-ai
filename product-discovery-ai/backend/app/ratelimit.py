"""Fixed-window rate limiter. Uses Redis when REDIS_URL is set (shared across
processes), otherwise an in-process dictionary (fine for one API process)."""
from __future__ import annotations

import threading
import time

from .config import get_settings


class RateLimiter:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._mem: dict[str, tuple[int, float]] = {}
        self._redis = None
        url = get_settings().redis_url
        if url:
            try:
                import redis

                self._redis = redis.Redis.from_url(url, socket_timeout=1)
                self._redis.ping()
            except Exception:  # Redis down: degrade to in-memory, never fail open silently on auth
                self._redis = None

    def hit(self, key: str, limit: int, window_s: int) -> bool:
        """Count one hit. Returns False when the limit is exceeded."""
        if self._redis is not None:
            try:
                bucket = f"rl:{key}:{int(time.time() // window_s)}"
                pipe = self._redis.pipeline()
                pipe.incr(bucket)
                pipe.expire(bucket, window_s)
                count = pipe.execute()[0]
                return int(count) <= limit
            except Exception:
                pass
        now = time.time()
        with self._lock:
            count, start = self._mem.get(key, (0, now))
            if now - start >= window_s:
                count, start = 0, now
            count += 1
            self._mem[key] = (count, start)
            if len(self._mem) > 50_000:  # bound memory
                self._mem.clear()
            return count <= limit

    def reset(self) -> None:
        with self._lock:
            self._mem.clear()


limiter = RateLimiter()
