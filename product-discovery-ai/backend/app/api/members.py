"""Organization members and invitations (owner/admin only for changes)."""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..audit import audit
from ..config import get_settings
from ..db import get_db
from ..deps import Ctx, get_ctx
from ..models import AuthSession, Invitation, Membership, Role, User
from ..schemas import InviteIn, MemberRoleIn
from ..security import hash_token, new_session_token

router = APIRouter(prefix="/api", tags=["members"])
INVITE_DAYS = 7


@router.get("/members")
def list_members(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.execute(select(Membership, User).join(User, User.id == Membership.user_id)
                      .where(Membership.organization_id == ctx.org_id).order_by(Membership.created_at)).all()
    return [{"user_id": str(u.id), "email": u.email, "name": u.name, "role": m.role.value, "active": u.is_active,
             "joined_at": m.created_at, "you": u.id == ctx.user_id} for m, u in rows]


def _get_membership(db: Session, ctx: Ctx, user_id: uuid.UUID) -> Membership:
    m = db.scalar(select(Membership).where(Membership.organization_id == ctx.org_id, Membership.user_id == user_id))
    if m is None:
        raise HTTPException(404, "Member not found")
    return m


def _owners(db: Session, org_id: uuid.UUID) -> int:
    return db.scalar(select(func.count()).select_from(Membership).where(Membership.organization_id == org_id,
                                                                        Membership.role == Role.owner)) or 0


@router.patch("/members/{user_id}")
def change_role(user_id: uuid.UUID, body: MemberRoleIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    ctx.require(Role.owner, Role.admin)
    m = _get_membership(db, ctx, user_id)
    if m.role == Role.owner:
        raise HTTPException(409, "The owner's role cannot be changed")
    if ctx.role == Role.admin and m.role == Role.admin and user_id != ctx.user_id:
        raise HTTPException(403, "Only the owner can change another admin")
    before = m.role.value
    m.role = Role(body.role)
    audit(db, "member.role_changed", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="user", entity_id=user_id,
          details={"from": before, "to": body.role}, ip=ctx.ip)
    db.commit()
    return {"ok": True, "role": m.role.value}


@router.delete("/members/{user_id}")
def remove_member(user_id: uuid.UUID, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    ctx.require(Role.owner, Role.admin)
    m = _get_membership(db, ctx, user_id)
    if m.role == Role.owner:
        raise HTTPException(409, "The owner cannot be removed")
    if ctx.role == Role.admin and m.role == Role.admin:
        raise HTTPException(403, "Only the owner can remove an admin")
    if user_id == ctx.user_id:
        raise HTTPException(409, "You cannot remove yourself")
    # Revoke the member's sessions in this organization, then drop the membership.
    now = datetime.now(timezone.utc)
    for s in db.scalars(select(AuthSession).where(AuthSession.user_id == user_id, AuthSession.organization_id == ctx.org_id,
                                                   AuthSession.revoked_at.is_(None))):
        s.revoked_at = now
    db.delete(m)
    audit(db, "member.removed", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="user", entity_id=user_id, ip=ctx.ip)
    db.commit()
    return {"ok": True}


@router.get("/invitations")
def list_invitations(ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> list[dict]:
    ctx.require(Role.owner, Role.admin)
    now = datetime.now(timezone.utc)
    rows = db.scalars(select(Invitation).where(Invitation.organization_id == ctx.org_id).order_by(Invitation.created_at.desc()).limit(100))
    return [{"id": str(i.id), "email": i.email, "role": i.role.value, "created_at": i.created_at, "expires_at": i.expires_at,
             "status": "accepted" if i.accepted_at else "revoked" if i.revoked_at else "expired" if i.expires_at <= now else "pending"}
            for i in rows]


@router.post("/invitations", status_code=201)
def invite(body: InviteIn, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    """Creates a one-time link. The token is shown only in this response (share it yourself; no email is sent)."""
    ctx.require(Role.owner, Role.admin)
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "This email already has an account. Multi-organization accounts are not supported yet.")
    pending = db.scalar(select(func.count()).select_from(Invitation).where(
        Invitation.organization_id == ctx.org_id, Invitation.accepted_at.is_(None), Invitation.revoked_at.is_(None),
        Invitation.expires_at > datetime.now(timezone.utc)))
    if (pending or 0) >= 50:
        raise HTTPException(429, "Too many pending invitations")
    token = new_session_token()
    inv = Invitation(organization_id=ctx.org_id, email=email, role=Role(body.role), token_hash=hash_token(token), created_by=ctx.user_id,
                     expires_at=datetime.now(timezone.utc) + timedelta(days=INVITE_DAYS))
    db.add(inv)
    db.flush()
    audit(db, "member.invited", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="invitation", entity_id=inv.id,
          details={"email": email, "role": body.role}, ip=ctx.ip)
    db.commit()
    link = f"{get_settings().app_base_url.rstrip('/')}/register?invite={token}&email={email}"
    return {"id": str(inv.id), "invite_link": link, "expires_at": inv.expires_at}


@router.delete("/invitations/{invitation_id}")
def revoke_invitation(invitation_id: uuid.UUID, ctx: Ctx = Depends(get_ctx), db: Session = Depends(get_db)) -> dict:
    ctx.require(Role.owner, Role.admin)
    inv = db.scalar(select(Invitation).where(Invitation.id == invitation_id, Invitation.organization_id == ctx.org_id))
    if inv is None:
        raise HTTPException(404, "Invitation not found")
    inv.revoked_at = datetime.now(timezone.utc)
    audit(db, "member.invitation_revoked", org_id=ctx.org_id, user_id=ctx.user_id, entity_type="invitation", entity_id=inv.id, ip=ctx.ip)
    db.commit()
    return {"ok": True}
