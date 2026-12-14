"""Request dependencies: authentication, tenant scoping, role checks, CSRF."""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, TypeVar

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import get_db
from .models import AuthSession, Membership, Role, User
from .ratelimit import limiter
from .security import hash_token

SESSION_COOKIE = "pdai_session"
CSRF_HEADER = "x-requested-with"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

T = TypeVar("T")


@dataclass
class Ctx:
    """Authenticated request context. org_id scopes every query."""

    user: User
    org_id: uuid.UUID
    role: Role
    session_id: uuid.UUID
    ip: str | None

    @property
    def user_id(self) -> uuid.UUID:
        return self.user.id

    def require(self, *roles: Role) -> None:
        if self.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Your role does not allow this action")

    def can_write(self) -> None:
        if self.role == Role.viewer:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Viewers cannot change data")


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def _token_from(request: Request) -> tuple[str | None, bool]:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:].strip(), False
    return request.cookies.get(SESSION_COOKIE), True


def get_ctx(request: Request, db: Session = Depends(get_db)) -> Ctx:
    token, from_cookie = _token_from(request)
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in")
    # CSRF: cookie-authenticated writes must carry a custom header, which a
    # cross-site form or simple request cannot send. Bearer tokens are not
    # sent automatically by browsers, so they are exempt.
    if from_cookie and request.method not in SAFE_METHODS and request.headers.get(CSRF_HEADER) != "pdai":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Missing CSRF header")
    sess = db.scalar(select(AuthSession).where(AuthSession.token_hash == hash_token(token)))
    now = datetime.now(timezone.utc)
    if sess is None or sess.revoked_at is not None or sess.expires_at <= now:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired")
    user = db.get(User, sess.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account disabled")
    membership = db.scalar(
        select(Membership).where(Membership.user_id == user.id, Membership.organization_id == sess.organization_id)
    )
    if membership is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "No access to this organization")
    ip = client_ip(request)
    # Per-user API rate limit (abuse protection).
    if not limiter.hit(f"user:{user.id}", limit=600, window_s=60):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many requests, slow down")
    return Ctx(user=user, org_id=sess.organization_id, role=membership.role, session_id=sess.id, ip=ip)


def get_owned(db: Session, model: type[T], obj_id: Any, ctx: Ctx) -> T:
    """Fetch a tenant-owned row or 404. Never reveals rows of other organizations."""
    try:
        obj_uuid = uuid.UUID(str(obj_id))
    except ValueError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found") from None
    obj = db.get(model, obj_uuid)
    if obj is None or getattr(obj, "organization_id", None) != ctx.org_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    return obj
