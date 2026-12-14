"""Shared HTTP layer for research sources.

Rules enforced here for every source:
- only official / documented API endpoints are called (each adapter documents its terms);
- per-host politeness delay and retry with backoff on 429/5xx, honouring Retry-After;
- the job's request cap and the usage ledger are updated on every call;
- no CAPTCHA, login or anti-bot bypass of any kind. A 401/403 is reported, never worked around.
"""
from __future__ import annotations

import hashlib
import logging
import random
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Callable

import httpx

from ..config import get_settings

log = logging.getLogger(__name__)


class SourceError(Exception):
    pass


class SourceUnavailable(SourceError):
    """Credentials missing or access refused: the source is skipped and documented."""


@dataclass
class SourceDoc:
    """A normalised item returned by any source. Text is UNTRUSTED external content."""

    source_type: str
    url: str
    title: str
    text: str
    published_at: datetime | None = None
    metrics: dict[str, Any] = field(default_factory=dict)

    @property
    def content_hash(self) -> str:
        return hashlib.sha256(f"{self.source_type}|{self.url}|{self.title}".encode()).hexdigest()


@dataclass
class CallStats:
    requests: int = 0
    duration_ms: int = 0
    errors: int = 0


# Hook the orchestrator installs to enforce request caps and record usage.
# Signature: (provider, operation, duration_ms, success) -> None ; may raise to stop.
UsageHook = Callable[[str, str, int, bool], None]


class HttpSource:
    name: str = "base"
    title: str = "Base"
    official_docs: str = ""
    terms_note: str = ""
    requires_credentials: bool = False
    min_interval_s: float = 0.5
    max_retries: int = 3
    signal_kinds: tuple[str, ...] = ()

    _host_last_call: dict[str, float] = {}
    _host_cooldown: dict[str, float] = {}  # circuit breaker: host -> monotonic time until which we don't call it
    _cooldown_reason: dict[str, str] = {}
    _host_lock = threading.Lock()
    cooldown_s: float = 300.0

    def __init__(self, usage_hook: UsageHook | None = None, client: httpx.Client | None = None):
        self.settings = get_settings()
        self.usage_hook = usage_hook
        self.request_guard: Callable[[], None] | None = None  # raises before a request that would break a cap
        self.client = client or httpx.Client(
            timeout=httpx.Timeout(20.0, connect=10.0),
            headers={"User-Agent": self.settings.http_user_agent, "Accept": "application/json"},
            follow_redirects=True,
        )
        self.stats = CallStats()

    # -- capability ---------------------------------------------------------
    def configured(self) -> bool:
        return True

    def status(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "title": self.title,
            "configured": self.configured(),
            "requires_credentials": self.requires_credentials,
            "official_docs": self.official_docs,
            "terms_note": self.terms_note,
            "signals": list(self.signal_kinds),
        }

    # -- http -----------------------------------------------------------------
    def _polite_wait(self, host: str) -> None:
        with self._host_lock:
            last = self._host_last_call.get(host, 0.0)
            wait = self.min_interval_s - (time.monotonic() - last)
            if wait > 0:
                time.sleep(wait)
            self._host_last_call[host] = time.monotonic()

    def request(self, method: str, url: str, *, operation: str = "get", **kw: Any) -> httpx.Response:
        host = httpx.URL(url).host
        until = self._host_cooldown.get(host, 0.0)
        if until > time.monotonic():
            why = self._cooldown_reason.get(host, "rate limited by the provider")
            raise SourceError(f"{self.title}: {why}; cooling down {int(until - time.monotonic())}s (no request sent)")
        delay = 1.0
        last_exc: Exception | None = None
        for attempt in range(self.max_retries + 1):
            if self.request_guard:
                self.request_guard()  # may raise RequestLimitExceeded: nothing is sent
            self._polite_wait(host)
            t0 = time.monotonic()
            ok = False
            try:
                resp = self.client.request(method, url, **kw)
                ok = resp.status_code < 400
            except (httpx.ProxyError, httpx.ConnectError) as e:
                # Host unreachable / refused by network policy: fail fast and stop calling it for a while.
                self._host_cooldown[host] = time.monotonic() + self.cooldown_s
                self._cooldown_reason[host] = f"{host} unreachable from this server (network/proxy)"
                raise SourceUnavailable(f"{self.title}: cannot reach {host} ({type(e).__name__})") from e
            except httpx.HTTPError as e:
                resp = None
                last_exc = e
            ms = int((time.monotonic() - t0) * 1000)
            self.stats.requests += 1
            self.stats.duration_ms += ms
            if self.usage_hook:
                self.usage_hook(self.name, operation, ms, ok)  # may raise RequestLimitExceeded
            if resp is not None:
                if resp.status_code in (401, 403):
                    raise SourceUnavailable(f"{self.title}: access refused ({resp.status_code}). Check credentials / terms.")
                throttled = resp.status_code == 429 or self.is_throttle_response(resp)
                if throttled or resp.status_code >= 500:
                    self.stats.errors += 1
                    ra = resp.headers.get("retry-after")
                    wait = float(ra) if ra and ra.isdigit() else delay
                    if attempt < self.max_retries and wait <= 60 and not (throttled and "text/html" in resp.headers.get("content-type", "")):
                        time.sleep(wait + random.uniform(0, 0.3))
                        delay = min(delay * 2, 30)
                        continue
                    if throttled:
                        # Provider says stop: open the circuit for this host instead of hammering it.
                        self._host_cooldown[host] = time.monotonic() + max(self.cooldown_s, wait)
                        self._cooldown_reason[host] = "rate limited by the provider"
                    raise SourceError(f"{self.title}: HTTP {resp.status_code}{' (rate limited)' if throttled else ''} after {attempt + 1} attempts")
                return resp
            self.stats.errors += 1
            if attempt < self.max_retries:
                time.sleep(delay + random.uniform(0, 0.3))
                delay = min(delay * 2, 30)
        raise SourceError(f"{self.title}: network error: {last_exc}")

    def is_throttle_response(self, resp: httpx.Response) -> bool:
        """Override for APIs that signal throttling with another status (e.g. Stack Exchange 400 throttle_violation)."""
        return False

    def get_json(self, url: str, *, operation: str = "get", **kw: Any) -> Any:
        resp = self.request("GET", url, operation=operation, **kw)
        if resp.status_code == 404:
            return None
        if resp.status_code >= 400:
            raise SourceError(f"{self.title}: HTTP {resp.status_code}")
        try:
            return resp.json()
        except ValueError as e:
            raise SourceError(f"{self.title}: invalid JSON") from e
