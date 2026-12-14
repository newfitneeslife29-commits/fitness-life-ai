"""Pydantic schemas for API input/output and for structured agent outputs."""
from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

MARKETS = {"US": "United States", "CA": "Canada", "DE": "Germany", "GB": "United Kingdom", "AU": "Australia"}

# Categories that are excluded by default: regulated, high-liability, or not legitimately dropshippable.
ALWAYS_EXCLUDED = [
    "weapons", "drugs", "supplements", "medical devices", "prescription", "tobacco", "vape",
    "alcohol", "adult", "counterfeit", "baby food", "infant sleep", "car seats", "hoverboards",
    "lithium batteries (loose)", "pesticides", "cosmetics with active ingredients",
]

DEFAULT_CATEGORIES = [
    "home organization", "kitchen", "cleaning", "pets", "car accessories", "fitness",
    "outdoor & camping", "office & desk", "travel", "garden", "bathroom", "sleep",
]


class ResearchConfig(BaseModel):
    """User-configurable research parameters. Stored on the project and snapshotted on each job."""

    market: Literal["US", "CA", "DE", "GB", "AU"] = "US"
    language: str = "en"
    seed_topics: list[str] = Field(default_factory=list, max_length=30, description="Problems, niches or product ideas to start from")
    categories: list[str] = Field(default_factory=lambda: list(DEFAULT_CATEGORIES), max_length=40)
    excluded_categories: list[str] = Field(default_factory=list, max_length=60)
    target_price_min: float = Field(20, ge=1, le=10_000)
    target_price_max: float = Field(80, ge=1, le=10_000)
    max_supplier_cost: float = Field(20, ge=0.1, le=5_000)
    min_margin_pct: float = Field(60, ge=0, le=95, description="Minimum gross margin %")
    ad_budget_test_usd: float = Field(300, ge=0, le=1_000_000, description="Budget the user is willing to spend on a first test")
    max_delivery_days: int = Field(15, ge=1, le=90)
    max_risk: Literal["low", "medium", "high"] = "medium"
    acceptable_competition: Literal["low", "moderate", "high"] = "moderate"
    num_candidates: int = Field(25, ge=1, le=1000, description="Max candidates to fully evaluate")
    depth: Literal["quick", "standard", "deep"] = "standard"
    budget_usd: float = Field(2.0, ge=0, le=50, description="Max spend on paid APIs (LLM etc.) for one job")
    max_minutes: int = Field(30, ge=1, le=24 * 60)
    use_llm: bool = True
    sources: list[str] = Field(default_factory=list, description="Empty = every available source")

    @field_validator("seed_topics", "categories", "excluded_categories")
    @classmethod
    def _clean(cls, v: list[str]) -> list[str]:
        out = []
        for s in v:
            s = " ".join(str(s).split())[:120]
            if s and s.lower() not in {x.lower() for x in out}:
                out.append(s)
        return out

    @model_validator(mode="after")
    def _ranges(self) -> "ResearchConfig":
        if self.target_price_min > self.target_price_max:
            raise ValueError("target_price_min must be <= target_price_max")
        if self.max_supplier_cost >= self.target_price_max:
            raise ValueError("max_supplier_cost must be below target_price_max")
        return self

    def all_exclusions(self) -> list[str]:
        return ALWAYS_EXCLUDED + self.excluded_categories


# ---------------------------------------------------------------- auth
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=200)
    name: str = Field("", max_length=200)
    organization_name: str = Field("", max_length=200)
    invite_token: str | None = Field(None, max_length=200, description="Join an existing organization instead of creating one")


class InviteIn(BaseModel):
    email: EmailStr
    role: Literal["admin", "member", "viewer"] = "member"


class MemberRoleIn(BaseModel):
    role: Literal["admin", "member", "viewer"]


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=10, max_length=200)


class MeOut(BaseModel):
    id: uuid.UUID
    email: str
    name: str
    organization_id: uuid.UUID
    organization_name: str
    role: str


# ---------------------------------------------------------------- research
class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field("", max_length=4000)
    config: ResearchConfig = Field(default_factory=ResearchConfig)


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ProjectOut(ORM):
    id: uuid.UUID
    name: str
    description: str
    config: dict[str, Any]
    archived: bool
    created_at: datetime


class JobOut(ORM):
    id: uuid.UUID
    project_id: uuid.UUID
    status: str
    phase: str
    progress: float
    budget_usd: float
    spent_usd: float
    max_requests: int
    requests_made: int
    status_reason: str | None
    error: str | None
    started_at: datetime | None
    finished_at: datetime | None
    heartbeat_at: datetime | None
    created_at: datetime
    summary: dict[str, Any]
    config: dict[str, Any]


class BudgetExtendIn(BaseModel):
    add_usd: float = Field(0, ge=0, le=50)
    add_requests: int = Field(0, ge=0, le=5000)
    add_minutes: int = Field(0, ge=0, le=24 * 60)


class CandidateOut(ORM):
    id: uuid.UUID
    job_id: uuid.UUID
    name: str
    description: str
    category: str
    solution_hypothesis: str
    differentiation: str
    origin: str
    status: str
    status_reason: str
    overall_score: float | None
    confidence: str
    evidence_coverage: float
    competition_level: str
    favorite: bool
    created_at: datetime


class CandidateUpdate(BaseModel):
    favorite: bool | None = None
    differentiation: str | None = Field(None, max_length=4000)
    description: str | None = Field(None, max_length=4000)


class DecisionIn(BaseModel):
    decision: Literal["test", "hold", "reject", "reconsider"]
    rationale: str = Field("", max_length=4000)


class SupplierOfferIn(BaseModel):
    supplier_name: str = Field(min_length=1, max_length=300)
    platform: str = Field("manual", max_length=48)
    title: str = Field("", max_length=1000)
    product_url: str | None = Field(None, max_length=2000)
    unit_cost: float = Field(ge=0, le=100_000)
    shipping_cost: float | None = Field(None, ge=0, le=10_000)
    shipping_days_min: int | None = Field(None, ge=0, le=180)
    shipping_days_max: int | None = Field(None, ge=0, le=180)
    moq: int | None = Field(None, ge=1)
    rating: float | None = Field(None, ge=0, le=5)
    review_count: int | None = Field(None, ge=0)
    orders_count: int | None = Field(None, ge=0)
    return_policy: str = Field("", max_length=2000)
    samples_available: bool | None = None
    customization: bool | None = None
    verified: bool = False
    risk_notes: str = Field("", max_length=4000)

    @field_validator("product_url")
    @classmethod
    def _url(cls, v: str | None) -> str | None:
        if v and not v.startswith(("http://", "https://")):
            raise ValueError("must be an http(s) URL")
        return v


# ---------------------------------------------------------------- creative & experiments
class CreativeProjectIn(BaseModel):
    candidate_id: uuid.UUID
    name: str = Field(min_length=1, max_length=200)
    product_facts: dict[str, Any] = Field(default_factory=dict, description="Verified specs, claims you can prove, image URLs")


class GenerateConceptsIn(BaseModel):
    count: int = Field(10, ge=1, le=40)
    angles: list[str] = Field(default_factory=list)
    audiences: list[str] = Field(default_factory=list, max_length=10)
    use_llm: bool = True


class ConceptUpdate(BaseModel):
    title: str | None = Field(None, max_length=300)
    hook: str | None = Field(None, max_length=2000)
    script_short: str | None = Field(None, max_length=8000)
    script_long: str | None = Field(None, max_length=20000)
    visual_prompt: str | None = Field(None, max_length=4000)
    status: Literal["draft", "approved", "rejected"] | None = None
    favorite: bool | None = None


class VideoRequestIn(BaseModel):
    concept_id: uuid.UUID
    model: str | None = Field(None, max_length=200)
    image_url: str = Field(..., max_length=2000, description="Public URL of a REAL product image")
    duration: int = Field(6, ge=1, le=30)
    prompt: str | None = Field(None, max_length=4000)

    @field_validator("image_url")
    @classmethod
    def _https(cls, v: str) -> str:
        if not v.startswith("https://"):
            raise ValueError("image_url must be a public https URL")
        return v


class Criterion(BaseModel):
    metric: Literal["ctr", "cpc", "cpm", "cvr", "cpa", "roas", "purchases", "add_to_cart_rate", "signups", "survey_intent_pct", "profit"]
    op: Literal[">=", "<=", ">", "<"]
    value: float


class ExperimentIn(BaseModel):
    candidate_id: uuid.UUID
    type: Literal["landing_page", "waitlist", "survey", "price_test", "small_ad_test", "creative_test", "interviews", "sample_order", "quality_check", "purchase_intent"]
    name: str = Field(min_length=1, max_length=200)
    hypothesis: str = Field("", max_length=4000)
    success_criteria: list[Criterion] = Field(default_factory=list, max_length=10)
    failure_criteria: list[Criterion] = Field(default_factory=list, max_length=10)
    min_sample: dict[str, float] = Field(default_factory=lambda: {"clicks": 300, "spend": 100})
    budget_usd: float = Field(0, ge=0, le=100_000)


class MetricIn(BaseModel):
    candidate_id: uuid.UUID
    experiment_id: uuid.UUID | None = None
    concept_id: uuid.UUID | None = None
    channel: Literal["meta", "tiktok", "google", "other"]
    audience: str = Field("", max_length=200)
    day: date
    impressions: int = Field(ge=0)
    clicks: int = Field(ge=0)
    add_to_carts: int = Field(0, ge=0)
    purchases: int = Field(0, ge=0)
    spend: float = Field(ge=0)
    revenue: float = Field(0, ge=0)
    cogs: float = Field(0, ge=0)
    refunds: float = Field(0, ge=0)

    @field_validator("clicks")
    @classmethod
    def _clicks(cls, v: int, info: Any) -> int:
        imp = info.data.get("impressions")
        if imp is not None and v > imp:
            raise ValueError("clicks cannot exceed impressions")
        return v


class MetricsImportIn(BaseModel):
    candidate_id: uuid.UUID
    experiment_id: uuid.UUID | None = None
    concept_id: uuid.UUID | None = None
    channel: Literal["meta", "tiktok", "google", "other"]
    csv: str = Field(min_length=1, max_length=2_000_000, description="CSV exported from the ad platform (or our template)")


class IntegrationCredentialsIn(BaseModel):
    credentials: dict[str, str] = Field(default_factory=dict)
    config: dict[str, Any] = Field(default_factory=dict)

    @field_validator("credentials")
    @classmethod
    def _limit(cls, v: dict[str, str]) -> dict[str, str]:
        if len(v) > 10 or any(len(k) > 64 or len(x) > 4000 for k, x in v.items()):
            raise ValueError("credentials too large")
        return v


class OrgSettingsIn(BaseModel):
    name: str | None = Field(None, max_length=200)
    daily_budget_usd: float | None = Field(None, ge=0, le=10_000)
    data_retention_days: int | None = Field(None, ge=7, le=3650)
