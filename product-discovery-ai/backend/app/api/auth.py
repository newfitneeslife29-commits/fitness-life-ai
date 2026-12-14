from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..audit import audit
from ..config import get_settings
from ..db import get_db
from ..deps import SESSION_COOKIE, Ctx, client_ip, get_ctx
from ..models import AuthSession, Invitation, Membership, Organization, Role, User
from ..ratelimit import limiter
from ..schemas import ChangePasswordIn, LoginIn, MeOut, RegisterIn
from ..security import hash_password, hash_token, new_session_token, password_problems, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])
LOCK_AFTER = 8
LOCK_MINUTES = 15


def _start_session(db: Session, response: Response, user: User, org_id, request: Request) -> str:
    s = get_settings()
    token = new_session_token()
    db.add(AuthSession(token_hash=hash_token(token), user_id=user.id, organization_id=org_id,
                       expires_at=datetime.now(timezone.utc) + timedelta(hours=s.session_ttl_hours),
                       ip=client_ip(request), user_agent=(request.headers.get("user-agent") or "")[:400]))
    response.set_cookie(SESSION_COOKIE, token, httponly=True, secure=s.cookie_secure, samesite="lax",
                        max_age=s.session_ttl_hours * 3600, path="/")
    return token


@router.post("/register", status_code=201)
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    s = get_settings()
    if not limiter.hit(f"register:{client_ip(request)}", 10, 3600):
        raise HTTPException(429, "Too many sign-ups from this address")
    first_user = (db.scalar(select(func.count()).select_from(User)) or 0) == 0
    invite = None
    if body.invite_token:
        invite = db.scalar(select(Invitation).where(Invitation.token_hash == hash_token(body.invite_token)).with_for_update())
        now = datetime.now(timezone.utc)
        if (invite is None or invite.accepted_at or invite.revoked_at or invite.expires_at <= now
                or invite.email.lower() != body.email.lower()):
            raise HTTPException(400, "Invitation is invalid, expired or for another email")
    if not s.allow_registration and not first_user and invite is None:
        raise HTTPException(403, "Registration is closed")
    problems = password_problems(body.password)
    if problems:
        raise HTTPException(422, "Password needs " + " and ".join(problems))
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists")
    user = User(email=email, name=body.name or email.split("@")[0], password_hash=hash_password(body.password))
    db.add(user)
    if invite is not None:
        org_id, role = invite.organization_id, invite.role
        invite.accepted_at = datetime.now(timezone.utc)
    else:
        org = Organization(name=body.organization_name or f"{user.name}'s workspace", daily_budget_usd=s.org_daily_budget_usd)
        db.add(org)
        db.flush()
        org_id, role = org.id, Role.owner
    db.flush()
    db.add(Membership(user_id=user.id, organization_id=org_id, role=role))
    token = _start_session(db, response, user, org_id, request)
    audit(db, "auth.register", org_id=org_id, user_id=user.id, ip=client_ip(request),
          details={"via_invitation": True, "role": role.value} if invite else None)
    db.commit()
    return _token_body(request, token)


def _token_body(request: Request, token: str) -> dict:
    """Browsers get only the HttpOnly cookie. API clients that ask (X-Client: api) also get a bearer token."""
    return {"ok": True, "token": token} if request.headers.get("x-client") == "api" else {"ok": True}


@router.post("/login")
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    ip = client_ip(request)
    if not limiter.hit(f"login:{ip}", 30, 300) or not limiter.hit(f"login:{body.email.lower()}", 10, 300):
        raise HTTPException(429, "Too many attempts, try again in a few minutes")
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    now = datetime.now(timezone.utc)
    if user and user.locked_until and user.locked_until > now:
        raise HTTPException(423, "Account temporarily locked after failed attempts")
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        if user:
            user.failed_logins += 1
            if user.failed_logins >= LOCK_AFTER:
                user.locked_until = now + timedelta(minutes=LOCK_MINUTES)
                user.failed_logins = 0
            audit(db, "auth.login_failed", org_id=None, user_id=user.id, ip=ip)
            db.commit()
        raise HTTPException(401, "Wrong email or password")
    user.failed_logins = 0
    m = db.scalar(select(Membership).where(Membership.user_id == user.id).order_by(Membership.created_at))
    if m is None:
        raise HTTPException(403, "No organization")
    token = _start_session(db, response, user, m.organization_id, request)
    audit(db, "auth.login", org_id=m.organization_id, user_id=user.id, ip=ip)
    db.commit()
    return _token_body(request, token)


@router.post("/logout")
def logout(response: Response, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    sess = db.get(AuthSession, ctx.session_id)
    if sess:
        sess.revoked_at = datetime.now(timezone.utc)
    audit(db, "auth.logout", org_id=ctx.org_id, user_id=ctx.user_id, ip=ctx.ip)
    db.commit()
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"ok": True}


@router.get("/me", response_model=MeOut)
def me(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> MeOut:
    org = db.get(Organization, ctx.org_id)
    return MeOut(id=ctx.user.id, email=ctx.user.email, name=ctx.user.name, organization_id=ctx.org_id,
                 organization_name=org.name if org else "", role=ctx.role.value)


@router.post("/change-password")
def change_password(body: ChangePasswordIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    if not verify_password(body.current_password, ctx.user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Current password is wrong")
    problems = password_problems(body.new_password)
    if problems:
        raise HTTPException(422, "Password needs " + " and ".join(problems))
    user = db.get(User, ctx.user_id)
    assert user
    user.password_hash = hash_password(body.new_password)
    # revoke every other session
    for s in db.scalars(select(AuthSession).where(AuthSession.user_id == user.id, AuthSession.id != ctx.session_id,
                                                  AuthSession.revoked_at.is_(None))):
        s.revoked_at = datetime.now(timezone.utc)
    audit(db, "auth.password_changed", org_id=ctx.org_id, user_id=user.id, ip=ctx.ip)
    db.commit()
    return {"ok": True}


@router.get("/sessions")
def sessions(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(AuthSession).where(AuthSession.user_id == ctx.user_id, AuthSession.revoked_at.is_(None),
                                                AuthSession.expires_at > datetime.now(timezone.utc)).order_by(AuthSession.created_at.desc()))
    return [{"id": str(s.id), "created_at": s.created_at, "expires_at": s.expires_at, "ip": s.ip, "user_agent": s.user_agent,
             "current": s.id == ctx.session_id} for s in rows]


@router.delete("/sessions/{session_id}")
def revoke_session(session_id: uuid.UUID, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    s = db.scalar(select(AuthSession).where(AuthSession.user_id == ctx.user_id, AuthSession.id == session_id))
    if not s:
        raise HTTPException(404, "Not found")
    s.revoked_at = datetime.now(timezone.utc)
    audit(db, "auth.session_revoked", org_id=ctx.org_id, user_id=ctx.user_id, entity_id=session_id, ip=ctx.ip)
    db.commit()
    return {"ok": True}
