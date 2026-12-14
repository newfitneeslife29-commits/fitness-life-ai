import pytest
from pydantic import ValidationError

from app.services.finance import FinanceInputs, analyze, suggest_price, unit_economics


def base(**kw):
    d = dict(sale_price=40, unit_cost=8, shipping_cost=4, cpa=15, return_rate=0.05, chargeback_rate=0,
             shopify_monthly=0, orders_per_month=100)
    d.update(kw)
    return FinanceInputs(**d)


def test_hand_computed_unit_economics():
    r = unit_economics(base())
    # gross = 40 - 12 = 28
    assert r["gross_margin"] == 28
    # fees = 40*0.029+0.30 = 1.46 ; returns = 0.05*40 = 2 -> before ads 24.54
    assert r["contribution_before_ads"] == pytest.approx(24.54)
    assert r["contribution_margin"] == pytest.approx(9.54)
    assert r["net_profit_per_order"] == pytest.approx(9.54)
    assert r["max_cpa"] == pytest.approx(24.54)
    assert r["breakeven_roas"] == pytest.approx(40 / 24.54, abs=0.01)
    assert r["profitable"] is True


def test_gross_margin_is_never_profit():
    r = unit_economics(base(cpa=30))
    assert r["gross_margin"] > 0
    assert r["net_profit_per_order"] < 0
    assert r["profitable"] is False


def test_cpa_derived_from_funnel():
    i = base(cpa=None, cpm=10, ctr=0.01, cvr=0.02)
    assert i.effective_cpa() == pytest.approx(50.0)  # CPC 1.00 / 2%


def test_acquisition_required():
    with pytest.raises(ValidationError):
        FinanceInputs(sale_price=30, unit_cost=5)


def test_fixed_costs_allocated():
    r = unit_economics(base(shopify_monthly=39, apps_monthly=61, orders_per_month=50))
    assert r["cost_breakdown"]["fixed_allocated"] == 2.0


def test_scenarios_and_verdict_and_pending():
    a = analyze(base())
    s = a["scenarios"]
    assert s["conservative"]["net_profit_per_order"] < s["base"]["net_profit_per_order"] < s["optimistic"]["net_profit_per_order"]
    assert a["verdict"] in {"profitable_even_in_conservative_case", "profitable_only_if_assumptions_hold"}
    assert any("CPA" in p for p in a["pending_verification"])
    assert any("duties" in p.lower() for p in a["pending_verification"])
    assert analyze(base(cpa=40))["verdict"] == "not_profitable_under_base_assumptions"


def test_suggest_price_is_labelled_estimate():
    p = suggest_price(12)
    assert p["estimate"] is True and p["low"] < p["base"] < p["high"]
