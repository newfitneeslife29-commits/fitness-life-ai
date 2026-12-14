"""Database schema. Every tenant-owned row carries organization_id; API queries
always filter by it (see app/deps.py). Decisions are documented in DECISIONS.md.
"""
from __future__ import annotations

import enum
import uuid
from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

JSONType = JSON().with_variant(JSONB(), "postgresql")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> uuid.UUID:
    return uuid.uuid4()


def _enum(e: type[enum.Enum], name: str) -> Enum:
    return Enum(e, name=name, values_callable=lambda x: [m.value for m in x], validate_strings=True)


# ---------------------------------------------------------------- enums
class Role(str, enum.Enum):
    owner = "owner"
    admin = "admin"
    member = "member"
    viewer = "viewer"


class JobStatus(str, enum.Enum):
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    PAUSED = "PAUSED"
    WAITING_FOR_CREDENTIALS = "WAITING_FOR_CREDENTIALS"
    WAITING_FOR_APPROVAL = "WAITING_FOR_APPROVAL"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


TERMINAL_JOB_STATUSES = {JobStatus.COMPLETED, JobStatus.FAILED, JobStatus.CANCELLED}


class TaskStatus(str, enum.Enum):
    pending = "pending"
    running = "running"
    done = "done"
    failed = "failed"
    skipped = "skipped"


class CandidateStatus(str, enum.Enum):
    DISCOVERED = "DISCOVERED"
    RESEARCHING = "RESEARCHING"
    PROMISING = "PROMISING"
    INCONCLUSIVE = "INCONCLUSIVE"
    VALIDATED = "VALIDATED"
    REJECTED = "REJECTED"
    SCALABLE = "SCALABLE"


class ProblemLevel(str, enum.Enum):
    mentioned = "mentioned"
    recurring = "recurring"
    important = "important"
    willing_to_pay = "willing_to_pay"
    commercially_viable = "commercially_viable"


class SignalStage(str, enum.Enum):
    none = "none"
    interest = "interest"
    attention = "attention"
    intention = "intention"
    purchase = "purchase"
    sustained = "sustained"
    seasonal = "seasonal"


class Reliability(str, enum.Enum):
    verified = "verified"  # read from an official API / primary source
    unverified = "unverified"  # stated by a source, not cross-checked
    estimated = "estimated"  # derived by a documented method
    user_input = "user_input"


class ExperimentStatus(str, enum.Enum):
    draft = "draft"
    approved = "approved"
    running = "running"
    completed = "completed"
    cancelled = "cancelled"


class ExperimentResult(str, enum.Enum):
    pending = "pending"
    success = "success"
    failure = "failure"
    inconclusive = "inconclusive"


class AssetStatus(str, enum.Enum):
    awaiting_approval = "awaiting_approval"
    queued = "queued"
    in_progress = "in_progress"
    completed = "completed"
    failed = "failed"
    nsfw = "nsfw"
    canceled = "canceled"


class IntegrationStatus(str, enum.Enum):
    not_configured = "not_configured"
    pending_credentials = "pending_credentials"
    connected = "connected"
    error = "error"


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


# ---------------------------------------------------------------- tenancy & auth
class Organization(TimestampMixin, Base):
    __tablename__ = "organizations"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    daily_budget_usd: Mapped[float] = mapped_column(Float, nullable=False, default=10.0)
    data_retention_days: Mapped[int] = mapped_column(Integer, nullable=False, default=365)


class User(TimestampMixin, Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    failed_logins: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    daily_budget_usd: Mapped[float | None] = mapped_column(Float)

    memberships: Mapped[list[Membership]] = relationship(back_populates="user", cascade="all, delete-orphan")


class Membership(TimestampMixin, Base):
    __tablename__ = "memberships"
    __table_args__ = (UniqueConstraint("user_id", "organization_id"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[Role] = mapped_column(_enum(Role, "role"), nullable=False, default=Role.member)

    user: Mapped[User] = relationship(back_populates="memberships")
    organization: Mapped[Organization] = relationship()


class Invitation(Base):
    """One-time invitation to join an organization. Only the token hash is stored."""

    __tablename__ = "invitations"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    role: Mapped[Role] = mapped_column(_enum(Role, "role"), nullable=False, default=Role.member)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuthSession(Base):
    __tablename__ = "auth_sessions"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ip: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(400))


# ---------------------------------------------------------------- research
class ResearchProject(TimestampMixin, Base):
    __tablename__ = "research_projects"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    config: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class ResearchJob(TimestampMixin, Base):
    __tablename__ = "research_jobs"
    __table_args__ = (
        Index("ix_jobs_claim", "status", "lease_expires_at"),
        CheckConstraint("budget_usd >= 0", name="ck_job_budget_nonneg"),
        CheckConstraint("progress >= 0 AND progress <= 1", name="ck_job_progress_range"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("research_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    status: Mapped[JobStatus] = mapped_column(_enum(JobStatus, "job_status"), nullable=False, default=JobStatus.QUEUED)
    phase: Mapped[str] = mapped_column(String(64), nullable=False, default="queued")
    progress: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    config: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    budget_usd: Mapped[float] = mapped_column(Float, nullable=False, default=2.0)
    spent_usd: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    max_requests: Mapped[int] = mapped_column(Integer, nullable=False, default=400)
    requests_made: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    deadline_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lease_owner: Mapped[str | None] = mapped_column(String(128))
    lease_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status_reason: Mapped[str | None] = mapped_column(Text)
    error: Mapped[str | None] = mapped_column(Text)
    checkpoint: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    summary: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    activity: Mapped[list[Any]] = mapped_column(JSONType, nullable=False, default=list)


class ResearchTask(Base):
    __tablename__ = "research_tasks"
    __table_args__ = (UniqueConstraint("job_id", "agent", "key", name="uq_task_idempotency"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("research_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    agent: Mapped[str] = mapped_column(String(64), nullable=False)
    key: Mapped[str] = mapped_column(String(300), nullable=False)
    status: Mapped[TaskStatus] = mapped_column(_enum(TaskStatus, "task_status"), nullable=False, default=TaskStatus.pending)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    input: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    output: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    error: Mapped[str | None] = mapped_column(Text)
    cost_usd: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ResearchSource(Base):
    """One fetched document / API response used as evidence."""

    __tablename__ = "research_sources"
    __table_args__ = (UniqueConstraint("job_id", "content_hash", name="uq_source_dedupe"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("research_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    source_type: Mapped[str] = mapped_column(String(64), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False, default="")
    excerpt: Mapped[str] = mapped_column(Text, nullable=False, default="")
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    meta: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)


class Problem(TimestampMixin, Base):
    __tablename__ = "problems"
    __table_args__ = (UniqueConstraint("job_id", "normalized_key", name="uq_problem_dedupe"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("research_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    normalized_key: Mapped[str] = mapped_column(String(300), nullable=False)
    statement: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    level: Mapped[ProblemLevel] = mapped_column(_enum(ProblemLevel, "problem_level"), nullable=False, default=ProblemLevel.mentioned)
    mention_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    distinct_sources: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    keywords: Mapped[list[str]] = mapped_column(JSONType, nullable=False, default=list)
    rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")
    extracted_by: Mapped[str] = mapped_column(String(32), nullable=False, default="heuristic")


class ProductCandidate(TimestampMixin, Base):
    __tablename__ = "product_candidates"
    __table_args__ = (UniqueConstraint("job_id", "normalized_key", name="uq_candidate_dedupe"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("research_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    problem_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("problems.id", ondelete="SET NULL"))
    normalized_key: Mapped[str] = mapped_column(String(300), nullable=False)
    name: Mapped[str] = mapped_column(String(300), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    category: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    solution_hypothesis: Mapped[str] = mapped_column(Text, nullable=False, default="")
    differentiation: Mapped[str] = mapped_column(Text, nullable=False, default="")
    origin: Mapped[str] = mapped_column(String(32), nullable=False, default="heuristic")  # heuristic | llm | user
    status: Mapped[CandidateStatus] = mapped_column(_enum(CandidateStatus, "candidate_status"), nullable=False, default=CandidateStatus.DISCOVERED, index=True)
    status_reason: Mapped[str] = mapped_column(Text, nullable=False, default="")
    overall_score: Mapped[float | None] = mapped_column(Float)
    confidence: Mapped[str] = mapped_column(String(16), nullable=False, default="none")
    evidence_coverage: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    competition_level: Mapped[str] = mapped_column(String(32), nullable=False, default="not_evaluable")
    demand_summary: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    competition_summary: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    risk_summary: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    critique: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    finance_summary: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    next_experiment: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    missing_info: Mapped[list[str]] = mapped_column(JSONType, nullable=False, default=list)
    favorite: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    evaluations: Mapped[list[ProductEvaluation]] = relationship(back_populates="candidate", cascade="all, delete-orphan")


class Evidence(Base):
    __tablename__ = "evidence"
    __table_args__ = (Index("ix_evidence_candidate", "candidate_id"), Index("ix_evidence_problem", "problem_id"))
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    job_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("research_jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    source_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("research_sources.id", ondelete="SET NULL"))
    problem_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("problems.id", ondelete="SET NULL"))
    candidate_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("product_candidates.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(48), nullable=False)  # complaint | question | demand_signal | competition_signal | risk_signal | supplier_signal | workaround | feature_request
    stage: Mapped[SignalStage] = mapped_column(_enum(SignalStage, "signal_stage"), nullable=False, default=SignalStage.none)
    excerpt: Mapped[str] = mapped_column(Text, nullable=False, default="")
    url: Mapped[str | None] = mapped_column(Text)
    metric_name: Mapped[str | None] = mapped_column(String(120))
    metric_value: Mapped[float | None] = mapped_column(Float)
    reliability: Mapped[Reliability] = mapped_column(_enum(Reliability, "reliability"), nullable=False, default=Reliability.unverified)
    extracted_by: Mapped[str] = mapped_column(String(32), nullable=False, default="api")
    observed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ProductEvaluation(TimestampMixin, Base):
    __tablename__ = "product_evaluations"
    __table_args__ = (
        UniqueConstraint("candidate_id", "dimension", name="uq_eval_dimension"),
        CheckConstraint("score IS NULL OR (score >= 0 AND score <= 10)", name="ck_eval_score_range"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    candidate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("product_candidates.id", ondelete="CASCADE"), nullable=False)
    dimension: Mapped[str] = mapped_column(String(64), nullable=False)
    score: Mapped[float | None] = mapped_column(Float)  # NULL = cannot be scored with the evidence available
    confidence: Mapped[str] = mapped_column(String(16), nullable=False, default="none")
    meaning: Mapped[str] = mapped_column(Text, nullable=False, default="")
    rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")
    evidence_ids: Mapped[list[str]] = mapped_column(JSONType, nullable=False, default=list)
    missing_info: Mapped[list[str]] = mapped_column(JSONType, nullable=False, default=list)
    change_factors: Mapped[list[str]] = mapped_column(JSONType, nullable=False, default=list)
    method: Mapped[str] = mapped_column(String(32), nullable=False, default="rules")

    candidate: Mapped[ProductCandidate] = relationship(back_populates="evaluations")


class Supplier(TimestampMixin, Base):
    __tablename__ = "suppliers"
    __table_args__ = (UniqueConstraint("organization_id", "platform", "external_id", name="uq_supplier_external"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    platform: Mapped[str] = mapped_column(String(48), nullable=False)  # aliexpress | cjdropshipping | alibaba | manual ...
    external_id: Mapped[str] = mapped_column(String(200), nullable=False)
    name: Mapped[str] = mapped_column(String(300), nullable=False)
    url: Mapped[str | None] = mapped_column(Text)
    rating: Mapped[float | None] = mapped_column(Float)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class SupplierOffer(TimestampMixin, Base):
    __tablename__ = "supplier_offers"
    __table_args__ = (CheckConstraint("unit_cost >= 0", name="ck_offer_cost_nonneg"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    candidate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("product_candidates.id", ondelete="CASCADE"), nullable=False, index=True)
    supplier_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("suppliers.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(Text, nullable=False, default="")
    product_url: Mapped[str | None] = mapped_column(Text)
    unit_cost: Mapped[float] = mapped_column(Numeric(12, 2, asdecimal=False), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="USD")
    shipping_cost: Mapped[float | None] = mapped_column(Numeric(12, 2, asdecimal=False))
    shipping_days_min: Mapped[int | None] = mapped_column(Integer)
    shipping_days_max: Mapped[int | None] = mapped_column(Integer)
    ships_to: Mapped[str] = mapped_column(String(8), nullable=False, default="US")
    moq: Mapped[int | None] = mapped_column(Integer)
    volume_pricing: Mapped[list[Any]] = mapped_column(JSONType, nullable=False, default=list)
    variants: Mapped[list[Any]] = mapped_column(JSONType, nullable=False, default=list)
    rating: Mapped[float | None] = mapped_column(Float)
    review_count: Mapped[int | None] = mapped_column(Integer)
    orders_count: Mapped[int | None] = mapped_column(Integer)
    return_policy: Mapped[str] = mapped_column(Text, nullable=False, default="")
    samples_available: Mapped[bool | None] = mapped_column(Boolean)
    customization: Mapped[bool | None] = mapped_column(Boolean)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="manual")  # api:<name> | manual
    verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    risk_notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    raw: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)


class ProfitCalculation(Base):
    __tablename__ = "profit_calculations"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    candidate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("product_candidates.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    inputs: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False)
    results: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ProductDecision(Base):
    __tablename__ = "product_decisions"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    candidate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("product_candidates.id", ondelete="CASCADE"), nullable=False, index=True)
    decided_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    decision: Mapped[str] = mapped_column(String(32), nullable=False)  # test | hold | reject | scale
    from_status: Mapped[str] = mapped_column(String(32), nullable=False)
    to_status: Mapped[str] = mapped_column(String(32), nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


# ---------------------------------------------------------------- creative & experiments
class CreativeProject(TimestampMixin, Base):
    __tablename__ = "creative_projects"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    candidate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("product_candidates.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    product_facts: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)  # verified specs, images
    settings: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)


class CreativeConcept(TimestampMixin, Base):
    __tablename__ = "creative_concepts"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("creative_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    angle: Mapped[str] = mapped_column(String(64), nullable=False)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    hook: Mapped[str] = mapped_column(Text, nullable=False)
    audience: Mapped[str] = mapped_column(Text, nullable=False, default="")
    value_proposition: Mapped[str] = mapped_column(Text, nullable=False, default="")
    script_short: Mapped[str] = mapped_column(Text, nullable=False, default="")
    script_long: Mapped[str] = mapped_column(Text, nullable=False, default="")
    visual_prompt: Mapped[str] = mapped_column(Text, nullable=False, default="")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")  # draft | approved | rejected
    favorite: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    compliance_flags: Mapped[list[Any]] = mapped_column(JSONType, nullable=False, default=list)
    generated_by: Mapped[str] = mapped_column(String(32), nullable=False, default="template")
    prediction_label: Mapped[str] = mapped_column(String(32), nullable=False, default="hypothesis")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)


class CreativeAsset(TimestampMixin, Base):
    __tablename__ = "creative_assets"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("creative_projects.id", ondelete="CASCADE"), nullable=False, index=True)
    concept_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("creative_concepts.id", ondelete="SET NULL"))
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    kind: Mapped[str] = mapped_column(String(16), nullable=False, default="video")
    provider: Mapped[str] = mapped_column(String(48), nullable=False)
    model: Mapped[str] = mapped_column(String(200), nullable=False)
    params: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    idempotency_key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, default=lambda: str(uuid.uuid4()))
    provider_request_id: Mapped[str | None] = mapped_column(String(128))
    status_url: Mapped[str | None] = mapped_column(Text)
    status: Mapped[AssetStatus] = mapped_column(_enum(AssetStatus, "asset_status"), nullable=False, default=AssetStatus.awaiting_approval)
    estimated_cost_usd: Mapped[float | None] = mapped_column(Float)
    output_url: Mapped[str | None] = mapped_column(Text)
    storage_key: Mapped[str | None] = mapped_column(Text)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    error: Mapped[str | None] = mapped_column(Text)
    approved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    favorite: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    poll_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class Experiment(TimestampMixin, Base):
    """Validation experiment (landing page, price test, small ad test, ...).
    Success/failure criteria are frozen when the experiment is approved."""

    __tablename__ = "experiments"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    candidate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("product_candidates.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    type: Mapped[str] = mapped_column(String(48), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    hypothesis: Mapped[str] = mapped_column(Text, nullable=False, default="")
    success_criteria: Mapped[list[Any]] = mapped_column(JSONType, nullable=False, default=list)
    failure_criteria: Mapped[list[Any]] = mapped_column(JSONType, nullable=False, default=list)
    min_sample: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    budget_usd: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[ExperimentStatus] = mapped_column(_enum(ExperimentStatus, "experiment_status"), nullable=False, default=ExperimentStatus.draft)
    approved_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    result: Mapped[ExperimentResult] = mapped_column(_enum(ExperimentResult, "experiment_result"), nullable=False, default=ExperimentResult.pending)
    result_detail: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")


class CampaignMetric(Base):
    __tablename__ = "campaign_metrics"
    __table_args__ = (
        Index("ix_metrics_candidate_date", "candidate_id", "day"),
        CheckConstraint("impressions >= 0 AND clicks >= 0 AND spend >= 0 AND purchases >= 0", name="ck_metrics_nonneg"),
        CheckConstraint("clicks <= impressions", name="ck_metrics_clicks_le_impr"),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    candidate_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("product_candidates.id", ondelete="CASCADE"), nullable=False)
    experiment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("experiments.id", ondelete="SET NULL"))
    concept_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("creative_concepts.id", ondelete="SET NULL"))
    channel: Mapped[str] = mapped_column(String(32), nullable=False)  # meta | tiktok | google | other
    audience: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    day: Mapped[date] = mapped_column(Date, nullable=False)
    impressions: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    clicks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    add_to_carts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    purchases: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    spend: Mapped[float] = mapped_column(Numeric(12, 2, asdecimal=False), nullable=False, default=0)
    revenue: Mapped[float] = mapped_column(Numeric(12, 2, asdecimal=False), nullable=False, default=0)
    cogs: Mapped[float] = mapped_column(Numeric(12, 2, asdecimal=False), nullable=False, default=0)
    refunds: Mapped[float] = mapped_column(Numeric(12, 2, asdecimal=False), nullable=False, default=0)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="manual")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


# ---------------------------------------------------------------- platform
class Integration(TimestampMixin, Base):
    __tablename__ = "integrations"
    __table_args__ = (UniqueConstraint("organization_id", "provider", name="uq_integration_provider"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String(48), nullable=False)
    status: Mapped[IntegrationStatus] = mapped_column(_enum(IntegrationStatus, "integration_status"), nullable=False, default=IntegrationStatus.not_configured)
    encrypted_credentials: Mapped[str | None] = mapped_column(Text)
    credential_hint: Mapped[str | None] = mapped_column(String(32))  # e.g. "…a1b2" — never the secret
    config: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(Text)


class UsageLedger(Base):
    __tablename__ = "usage_ledger"
    __table_args__ = (Index("ix_usage_org_time", "organization_id", "created_at"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    job_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("research_jobs.id", ondelete="SET NULL"), index=True)
    asset_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("creative_assets.id", ondelete="SET NULL"))
    provider: Mapped[str] = mapped_column(String(48), nullable=False)
    model: Mapped[str | None] = mapped_column(String(120))
    operation: Mapped[str] = mapped_column(String(80), nullable=False)
    category: Mapped[str] = mapped_column(String(32), nullable=False, default="research")  # research | llm | video | image
    requests: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    input_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    estimated_cost_usd: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    actual_cost_usd: Mapped[float | None] = mapped_column(Float)
    duration_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    success: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (Index("ix_audit_org_time", "organization_id", "created_at"),)
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_id)
    organization_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"))
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_type: Mapped[str | None] = mapped_column(String(48))
    entity_id: Mapped[str | None] = mapped_column(String(64))
    details: Mapped[dict[str, Any]] = mapped_column(JSONType, nullable=False, default=dict)
    ip: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
