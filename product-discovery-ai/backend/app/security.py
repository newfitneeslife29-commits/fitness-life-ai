"""Password hashing, opaque session tokens, secret encryption and log redaction."""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import re
import secrets
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken

from .config import get_settings

_ph = PasswordHasher()
log = logging.getLogger(__name__)


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _ph.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def password_problems(password: str) -> list[str]:
    problems = []
    if len(password) < 10:
        problems.append("at least 10 characters")
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        problems.append("letters and numbers")
    return problems


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# ---------------------------------------------------------------- encryption at rest
class SecretBox:
    """Fernet (AES-128-CBC + HMAC-SHA256) wrapper for integration credentials."""

    def __init__(self, key: str | None):
        if not key:
            settings = get_settings()
            if settings.is_production:
                raise RuntimeError("SECRETS_ENCRYPTION_KEY is required in production")
            # Development only: derive a stable key so local data stays readable.
            # Logged loudly; never used when ENVIRONMENT=production.
            log.warning("SECRETS_ENCRYPTION_KEY not set: using an insecure development key")
            key = base64.urlsafe_b64encode(hashlib.sha256(b"pdai-dev-only-key").digest()).decode()
        self._f = Fernet(key.encode() if isinstance(key, str) else key)

    def encrypt(self, data: dict[str, Any]) -> str:
        return self._f.encrypt(json.dumps(data).encode()).decode()

    def decrypt(self, token: str) -> dict[str, Any]:
        try:
            return json.loads(self._f.decrypt(token.encode()))
        except InvalidToken as e:  # wrong key or tampered
            raise ValueError("credentials cannot be decrypted with the configured key") from e


_box: SecretBox | None = None


def secret_box() -> SecretBox:
    global _box
    if _box is None:
        _box = SecretBox(get_settings().secrets_encryption_key)
    return _box


def credential_hint(value: str) -> str:
    value = value.strip()
    return "…" + value[-4:] if len(value) >= 8 else "…"


# ---------------------------------------------------------------- redaction
_SECRET_PATTERNS = [
    re.compile(r"(Authorization:\s*)(\S+\s+)?\S+", re.I),
    re.compile(r"(sk-ant-[A-Za-z0-9_\-]{4})[A-Za-z0-9_\-]+"),
    re.compile(r"((?:api[_-]?key|secret|token|password|access_token)[\"'=:\s]+)[^\s\"'&,]+", re.I),
]


def redact(text: str) -> str:
    for p in _SECRET_PATTERNS:
        text = p.sub(lambda m: m.group(1) + "[REDACTED]", text)
    return text


class RedactingFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact(record.msg)
        if record.args:
            record.args = tuple(redact(a) if isinstance(a, str) else a for a in record.args)
        return True
