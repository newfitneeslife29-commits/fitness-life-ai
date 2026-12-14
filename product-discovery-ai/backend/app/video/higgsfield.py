"""Higgsfield API adapter.

Built from the official docs at https://docs.higgsfield.ai (read 2026-12-14):
- Base URL https://api.higgsfield.ai; auth header `Authorization: Key KEY_ID:KEY_SECRET`.
- POST /{endpoint_id} submits (async) -> {status, request_id, status_url, cancel_url}.
- `Idempotency-Key` header makes retries safe (same key + same body = same request).
- GET /requests/{id}/status -> queued | in_progress | completed | failed | nsfw | canceled;
  video output at `video.url`; files kept ~7 days (`expires_at`): download them.
- POST /estimate/{endpoint_id} with the same body -> {"usd": "..."} (no charge).
- POST /requests/{id}/cancel only while queued (202).
- Errors: 401 bad creds, 403 insufficient balance, 422 validation/idempotency mismatch,
  423 model blocked, 429 queue full (Retry-After), 5xx retry with backoff.
Verified in this environment: /estimate for minimax/hailuo-2.3/standard/image-to-video
returned 200 {"usd": "0.280"} for a 6 s video. No paid generation was submitted.
"""
from __future__ import annotations

import time
from typing import Any

import httpx

from ..config import get_settings
from .base import StatusResult, Submission, VideoProvider, VideoProviderError

# Models documented on docs.higgsfield.ai that take a product image as input.
# Field schemas copied from each model page; validated before submission.
MODELS: dict[str, dict[str, Any]] = {
    "minimax/hailuo-2.3/standard/image-to-video": {
        "title": "Hailuo 2.3 Standard - image to video (768p)",
        "docs": "https://docs.higgsfield.ai/docs/models/hailuo-2-3/standard-image-to-video.md",
        "required": ["prompt", "image_url"],
        "fields": {"prompt": str, "image_url": str, "duration": int, "prompt_optimizer": bool},
        "allowed": {"duration": [6, 10]},
    },
}

TERMINAL = {"completed", "failed", "nsfw", "canceled"}


class HiggsfieldProvider(VideoProvider):
    name = "higgsfield"
    docs_url = "https://docs.higgsfield.ai/docs"

    def __init__(self, credential: str | None = None, client: httpx.Client | None = None):
        s = get_settings()
        self.base = s.higgsfield_base_url.rstrip("/")
        # BYOK: the server key is a fallback only when the operator explicitly allows it.
        self._credential = credential if credential is not None else (s.hf_api_key if s.allow_server_paid_credentials else None)
        self.client = client or httpx.Client(timeout=httpx.Timeout(30.0, connect=10.0))

    def configured(self) -> bool:
        return bool(self._credential and ":" in self._credential)

    def _headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        if not self.configured():
            raise VideoProviderError("Higgsfield is not connected: add your own API key (KEY_ID and KEY_SECRET) in Integrations")
        return {"Authorization": f"Key {self._credential}", "Content-Type": "application/json", **(extra or {})}

    def models(self) -> list[dict[str, Any]]:
        return [{"id": k, "title": v["title"], "docs": v["docs"], "allowed": v.get("allowed", {})} for k, v in MODELS.items()]

    @staticmethod
    def validate(model: str, params: dict[str, Any]) -> dict[str, Any]:
        spec = MODELS.get(model)
        if not spec:
            raise VideoProviderError(f"Model '{model}' is not in the verified catalogue", 400)
        body = {k: v for k, v in params.items() if k in spec["fields"] and v is not None}
        for req in spec["required"]:
            if not body.get(req):
                raise VideoProviderError(f"'{req}' is required for {model}", 400)
        for k, allowed in spec.get("allowed", {}).items():
            if k in body and body[k] not in allowed:
                raise VideoProviderError(f"'{k}' must be one of {allowed}", 400)
        return body

    def _call(self, method: str, url: str, *, json: Any = None, headers: dict[str, str] | None = None, retries: int = 3) -> httpx.Response:
        delay = 2.0
        for attempt in range(retries + 1):
            try:
                r = self.client.request(method, url, json=json, headers=self._headers(headers))
            except httpx.HTTPError as e:
                if attempt < retries:
                    time.sleep(delay)
                    delay = min(delay * 2, 20)
                    continue
                raise VideoProviderError(f"network error: {e}", retryable=True) from e
            if r.status_code in (429, 500, 502, 503) and attempt < retries:
                ra = r.headers.get("retry-after")
                time.sleep(min(float(ra) if ra and ra.replace(".", "").isdigit() else delay, 30))
                delay = min(delay * 2, 20)
                continue
            return r
        raise VideoProviderError("retries exhausted", retryable=True)

    @staticmethod
    def _error(r: httpx.Response) -> VideoProviderError:
        try:
            detail = r.json().get("detail")
        except ValueError:
            detail = r.text[:300]
        msgs = {401: "invalid Higgsfield credentials", 403: "insufficient Higgsfield balance", 404: "model or request not found for this account",
                422: "request rejected by validation", 423: "model temporarily blocked", 429: "Higgsfield queue full"}
        return VideoProviderError(f"{msgs.get(r.status_code, 'Higgsfield error')} ({r.status_code}): {str(detail)[:300]}",
                                  r.status_code, retryable=r.status_code in (423, 429, 500, 503))

    def estimate(self, model: str, params: dict[str, Any]) -> float:
        body = self.validate(model, params)
        r = self._call("POST", f"{self.base}/estimate/{model}", json=body)
        if r.status_code != 200:
            raise self._error(r)
        return float(r.json()["usd"])

    def submit(self, model: str, params: dict[str, Any], idempotency_key: str) -> Submission:
        body = self.validate(model, params)
        r = self._call("POST", f"{self.base}/{model}", json=body, headers={"Idempotency-Key": idempotency_key})
        if r.status_code not in (200, 201, 202):
            raise self._error(r)
        d = r.json()
        return Submission(request_id=d["request_id"], status=d.get("status", "queued"), status_url=d.get("status_url"), cancel_url=d.get("cancel_url"))

    def status(self, request_id: str, status_url: str | None = None) -> StatusResult:
        url = status_url if status_url and status_url.startswith(self.base) else f"{self.base}/requests/{request_id}/status"
        r = self._call("GET", url)
        if r.status_code != 200:
            raise self._error(r)
        d = r.json()
        out = (d.get("video") or {}).get("url") or ((d.get("images") or [{}])[0].get("url") if d.get("images") else None)
        return StatusResult(status=d.get("status", "unknown"), output_url=out, error=d.get("error"), expires_at=d.get("expires_at"), raw=d)

    def cancel(self, request_id: str) -> bool:
        r = self._call("POST", f"{self.base}/requests/{request_id}/cancel", retries=1)
        return r.status_code == 202


PROVIDERS = {"higgsfield": HiggsfieldProvider}


def get_provider(name: str, credential: str | None = None) -> VideoProvider:
    if name not in PROVIDERS:
        raise VideoProviderError(f"unknown provider {name}")
    return PROVIDERS[name](credential=credential)
