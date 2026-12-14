"""Provider-neutral interface for AI video generation. Add a provider by
subclassing VideoProvider and registering it in PROVIDERS."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class Submission:
    request_id: str
    status: str
    status_url: str | None
    cancel_url: str | None


@dataclass
class StatusResult:
    status: str  # queued | in_progress | completed | failed | nsfw | canceled
    output_url: str | None = None
    error: str | None = None
    expires_at: str | None = None
    raw: dict[str, Any] | None = None


class VideoProviderError(Exception):
    def __init__(self, message: str, status_code: int | None = None, retryable: bool = False):
        super().__init__(message)
        self.status_code, self.retryable = status_code, retryable


class VideoProvider:
    name = "base"
    docs_url = ""

    def configured(self) -> bool:
        raise NotImplementedError

    def models(self) -> list[dict[str, Any]]:
        raise NotImplementedError

    def estimate(self, model: str, params: dict[str, Any]) -> float:
        raise NotImplementedError

    def submit(self, model: str, params: dict[str, Any], idempotency_key: str) -> Submission:
        raise NotImplementedError

    def status(self, request_id: str, status_url: str | None = None) -> StatusResult:
        raise NotImplementedError

    def cancel(self, request_id: str) -> bool:
        raise NotImplementedError
