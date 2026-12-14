"""Unit economics for a Shopify dropshipping product.

Pure functions, no I/O. Every default is an *assumption* and is reported back
in `assumptions` so the UI can show what still needs to be verified.
Gross margin is never presented as profit: profit always includes advertising,
payment fees, returns, chargebacks and allocated fixed costs.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

ScenarioName = Literal["conservative", "base", "optimistic"]


class FinanceInputs(BaseModel):
    # price
    sale_price: float = Field(..., gt=0, le=100_000, description="Price the customer pays for the product (USD)")
    shipping_charged: float = Field(0.0, ge=0, description="Shipping charged to the customer")
    # product & logistics (per order)
    unit_cost: float = Field(..., ge=0, description="Supplier price per unit")
    units_per_order: float = Field(1.0, gt=0, le=100)
    shipping_cost: float = Field(0.0, ge=0, description="Supplier shipping to the US, per order")
    fulfillment_cost: float = Field(0.0, ge=0, description="Agent / 3PL pick-pack fee per order")
    packaging_cost: float = Field(0.0, ge=0)
    duties_pct_of_cost: float = Field(
        0.0, ge=0, le=3,
        description="Import duties/tariffs as a fraction of product cost. The US ended the $800 de minimis "
        "exemption in Aug 2025; rates depend on HTS code and origin and change often - verify.",
    )
    # payment & platform
    payment_fee_pct: float = Field(0.029, ge=0, le=0.2, description="Shopify Payments US online rate on Basic (verify your plan)")
    payment_fee_fixed: float = Field(0.30, ge=0, le=5)
    sales_tax_absorbed_pct: float = Field(0.0, ge=0, le=0.2, description="Only if you absorb tax instead of collecting it")
    shopify_monthly: float = Field(39.0, ge=0, description="Shopify plan, monthly")
    apps_monthly: float = Field(0.0, ge=0)
    other_fixed_monthly: float = Field(0.0, ge=0, description="Domain, email, tools, VA...")
    creative_monthly: float = Field(0.0, ge=0, description="Creatives / UGC / AI video spend per month")
    other_variable_per_order: float = Field(0.0, ge=0, description="Customer support, insurance...")
    # acquisition
    cpa: float | None = Field(None, ge=0, description="Ad cost per purchase. If empty, derived from CPM/CTR/CVR")
    cpm: float | None = Field(None, gt=0, le=1000)
    ctr: float | None = Field(None, gt=0, le=1)
    cvr: float | None = Field(None, gt=0, le=1)
    # post-purchase
    return_rate: float = Field(0.05, ge=0, le=1)
    refund_share_of_price: float = Field(1.0, ge=0, le=1, description="Fraction of the price refunded on a return")
    return_handling_cost: float = Field(0.0, ge=0, description="Return label / processing per return")
    chargeback_rate: float = Field(0.005, ge=0, le=0.2)
    chargeback_fee: float = Field(15.0, ge=0)
    # volume
    orders_per_month: int = Field(100, ge=1, le=10_000_000)

    @model_validator(mode="after")
    def _need_acquisition(self) -> FinanceInputs:
        if self.cpa is None and not (self.cpm and self.ctr and self.cvr):
            raise ValueError("Give a CPA, or CPM + CTR + CVR to derive it")
        return self

    def effective_cpa(self) -> float:
        if self.cpa is not None:
            return self.cpa
        assert self.cpm and self.ctr and self.cvr
        # cost per click = CPM / (1000 * CTR); cost per purchase = CPC / CVR
        return self.cpm / (1000 * self.ctr) / self.cvr


class ScenarioAdjust(BaseModel):
    cpa_mult: float = 1.0
    unit_cost_mult: float = 1.0
    shipping_mult: float = 1.0
    return_rate_mult: float = 1.0
    orders_mult: float = 1.0


DEFAULT_SCENARIOS: dict[str, ScenarioAdjust] = {
    "conservative": ScenarioAdjust(cpa_mult=1.35, unit_cost_mult=1.10, shipping_mult=1.15, return_rate_mult=1.6, orders_mult=0.5),
    "base": ScenarioAdjust(),
    "optimistic": ScenarioAdjust(cpa_mult=0.8, unit_cost_mult=0.95, shipping_mult=1.0, return_rate_mult=0.75, orders_mult=1.5),
}


def _r(x: float) -> float:
    return round(x, 2)


def unit_economics(i: FinanceInputs) -> dict:
    revenue = i.sale_price + i.shipping_charged
    product = i.unit_cost * i.units_per_order
    duties = product * i.duties_pct_of_cost
    cogs = product + i.shipping_cost + i.fulfillment_cost + i.packaging_cost + duties
    gross_margin = revenue - cogs

    payment_fees = revenue * i.payment_fee_pct + i.payment_fee_fixed
    tax_absorbed = revenue * i.sales_tax_absorbed_pct
    # Expected return cost per order: refunded money + handling; the product is
    # assumed not resold (typical for dropshipping) so COGS is already sunk.
    returns_cost = i.return_rate * (i.sale_price * i.refund_share_of_price + i.return_handling_cost)
    chargeback_cost = i.chargeback_rate * (revenue + i.chargeback_fee)
    variable_other = i.other_variable_per_order

    contribution_before_ads = gross_margin - payment_fees - tax_absorbed - returns_cost - chargeback_cost - variable_other
    cpa = i.effective_cpa()
    contribution_margin = contribution_before_ads - cpa

    fixed_monthly = i.shopify_monthly + i.apps_monthly + i.other_fixed_monthly + i.creative_monthly
    fixed_per_order = fixed_monthly / i.orders_per_month
    net_profit_per_order = contribution_margin - fixed_per_order

    max_cpa = contribution_before_ads - fixed_per_order  # CPA at which net profit is zero
    breakeven_roas = revenue / max_cpa if max_cpa > 0 else None
    actual_roas = revenue / cpa if cpa > 0 else None
    breakeven_orders = fixed_monthly / contribution_margin if contribution_margin > 0 else None

    monthly_revenue = revenue * i.orders_per_month
    monthly_ad_spend = cpa * i.orders_per_month
    monthly_net = net_profit_per_order * i.orders_per_month

    return {
        "revenue_per_order": _r(revenue),
        "cogs_per_order": _r(cogs),
        "cost_breakdown": {
            "product": _r(product),
            "shipping": _r(i.shipping_cost),
            "fulfillment": _r(i.fulfillment_cost),
            "packaging": _r(i.packaging_cost),
            "duties": _r(duties),
            "payment_fees": _r(payment_fees),
            "tax_absorbed": _r(tax_absorbed),
            "returns_expected": _r(returns_cost),
            "chargebacks_expected": _r(chargeback_cost),
            "other_variable": _r(variable_other),
            "advertising_cpa": _r(cpa),
            "fixed_allocated": _r(fixed_per_order),
        },
        "gross_margin": _r(gross_margin),
        "gross_margin_pct": _r(100 * gross_margin / revenue),
        "contribution_before_ads": _r(contribution_before_ads),
        "contribution_margin": _r(contribution_margin),
        "contribution_margin_pct": _r(100 * contribution_margin / revenue),
        "net_profit_per_order": _r(net_profit_per_order),
        "net_margin_pct": _r(100 * net_profit_per_order / revenue),
        "cpa_used": _r(cpa),
        "max_cpa": _r(max_cpa),
        "breakeven_roas": _r(breakeven_roas) if breakeven_roas else None,
        "roas_at_cpa": _r(actual_roas) if actual_roas else None,
        "breakeven_orders_per_month": _r(breakeven_orders) if breakeven_orders else None,
        "monthly": {
            "orders": i.orders_per_month,
            "revenue": _r(monthly_revenue),
            "ad_spend": _r(monthly_ad_spend),
            "fixed_costs": _r(fixed_monthly),
            "net_profit": _r(monthly_net),
        },
        "profitable": net_profit_per_order > 0,
    }


def apply_scenario(i: FinanceInputs, adj: ScenarioAdjust) -> FinanceInputs:
    data = i.model_dump()
    cpa = i.effective_cpa() * adj.cpa_mult
    data.update(
        cpa=cpa,
        unit_cost=i.unit_cost * adj.unit_cost_mult,
        shipping_cost=i.shipping_cost * adj.shipping_mult,
        return_rate=min(1.0, i.return_rate * adj.return_rate_mult),
        orders_per_month=max(1, int(round(i.orders_per_month * adj.orders_mult))),
    )
    return FinanceInputs(**data)


def analyze(i: FinanceInputs, scenarios: dict[str, ScenarioAdjust] | None = None, verified: dict[str, bool] | None = None) -> dict:
    """Full analysis: three scenarios + list of unverified assumptions."""
    scenarios = scenarios or DEFAULT_SCENARIOS
    verified = verified or {}
    out = {name: unit_economics(apply_scenario(i, adj)) for name, adj in scenarios.items()}
    pending = []
    if not verified.get("unit_cost"):
        pending.append("Supplier unit cost is not verified (request a quote / sample).")
    if not verified.get("shipping_cost"):
        pending.append("Shipping cost to the US is not verified for this product's weight and size.")
    if not verified.get("cpa"):
        pending.append("CPA is an assumption until a real ad test produces purchases.")
    if i.duties_pct_of_cost == 0:
        pending.append("Import duties set to 0%: verify the HTS code and current US tariff for the origin country.")
    if i.return_rate <= 0.03:
        pending.append("Return rate below 3% is optimistic for dropshipping; verify with category data or a test.")
    base = out.get("base")
    verdict = "unknown"
    if base:
        cons = out.get("conservative", base)
        if cons["profitable"]:
            verdict = "profitable_even_in_conservative_case"
        elif base["profitable"]:
            verdict = "profitable_only_if_assumptions_hold"
        else:
            verdict = "not_profitable_under_base_assumptions"
    return {
        "scenarios": out,
        "scenario_adjustments": {k: v.model_dump() for k, v in scenarios.items()},
        "pending_verification": pending,
        "verdict": verdict,
        "inputs": i.model_dump(),
        "note": "Estimates from the inputs shown. Not a forecast of sales. Gross margin is not profit.",
    }


def suggest_price(unit_landed_cost: float, target_contribution_before_ads: float = 25.0) -> dict:
    """Simple price suggestion: price that leaves `target` dollars for ads + profit
    after fees and a 5% return allowance. Returned as a range, labelled estimate."""
    # price - landed - (0.029*price + 0.30) - 0.05*price = target
    p = (target_contribution_before_ads + unit_landed_cost + 0.30) / (1 - 0.029 - 0.05)
    lo, hi = p * 0.9, p * 1.15
    # charm pricing
    def charm(x: float) -> float:
        return max(0.99, round(x) - 0.01)

    return {"low": charm(lo), "base": charm(p), "high": charm(hi), "method": "target contribution before ads", "estimate": True}
