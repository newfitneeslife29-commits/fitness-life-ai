"""Ad analytics and experiment evaluation with explicit evidence thresholds.

Labels (never upgraded without data):
  ai_prediction -> hypothesis -> inconclusive -> promising_candidate -> provisional_winner -> data_backed_winner
"""
from __future__ import annotations

import math
from collections import defaultdict
from typing import Any, Iterable

from ..models import CampaignMetric


def derived(m: dict[str, float]) -> dict[str, float | None]:
    imp, clk, pur, spend, rev = m["impressions"], m["clicks"], m["purchases"], m["spend"], m["revenue"]
    atc = m.get("add_to_carts", 0)
    profit = rev - spend - m.get("cogs", 0) - m.get("refunds", 0)

    def div(a: float, b: float) -> float | None:
        return round(a / b, 4) if b else None

    return {
        "cpm": div(spend * 1000, imp), "ctr": div(clk, imp), "cpc": div(spend, clk), "cvr": div(pur, clk), "cpa": div(spend, pur),
        "roas": div(rev, spend), "add_to_cart_rate": div(atc, clk), "profit": round(profit, 2),
    }


def aggregate(rows: Iterable[CampaignMetric], key=None) -> dict[Any, dict[str, Any]]:
    groups: dict[Any, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for r in rows:
        k = key(r) if key else "all"
        g = groups[k]
        for f in ("impressions", "clicks", "add_to_carts", "purchases", "spend", "revenue", "cogs", "refunds"):
            g[f] += float(getattr(r, f) or 0)
    return {k: {**{f: round(v, 2) for f, v in g.items()}, **derived(g)} for k, g in groups.items()}


def wilson(successes: float, n: float, z: float = 1.96) -> tuple[float, float]:
    if n <= 0:
        return (0.0, 1.0)
    p = successes / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    a = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return ((c - a) / d, (c + a) / d)


def two_prop_p(x1: float, n1: float, x2: float, n2: float) -> float | None:
    if min(n1, n2) <= 0:
        return None
    p = (x1 + x2) / (n1 + n2)
    se = math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2))
    if se == 0:
        return None
    z = abs(x1 / n1 - x2 / n2) / se
    return math.erfc(z / math.sqrt(2))  # two-sided


def label_creatives(per_creative: dict[Any, dict[str, Any]], min_clicks: int = 100) -> dict[Any, dict[str, Any]]:
    """Compare creatives on purchase rate per click when purchases exist, else on CTR."""
    out: dict[Any, dict[str, Any]] = {}
    if not per_creative:
        return out
    metric = "purchases" if sum(v["purchases"] for v in per_creative.values()) >= 10 else "clicks"
    base_n = "clicks" if metric == "purchases" else "impressions"
    rates = {k: (v[metric] / v[base_n] if v[base_n] else 0) for k, v in per_creative.items()}
    best = max(rates, key=rates.get)
    for k, v in per_creative.items():
        lo, hi = wilson(v[metric], v[base_n])
        info = {"metric": f"{metric}/{base_n}", "rate": round(rates[k], 5), "ci95": [round(lo, 5), round(hi, 5)]}
        if v["clicks"] < min_clicks:
            info["label"], info["why"] = "inconclusive", f"only {int(v['clicks'])} clicks (< {min_clicks})"
        elif k != best:
            info["label"], info["why"] = "hypothesis", "not the best performer on current data"
        else:
            others = [o for o in per_creative if o != k and per_creative[o]["clicks"] >= min_clicks]
            if not others:
                info["label"], info["why"] = "promising_candidate", "no other creative with enough data to compare"
            else:
                ps = [two_prop_p(v[metric], v[base_n], per_creative[o][metric], per_creative[o][base_n]) for o in others]
                worst_p = max(p for p in ps if p is not None) if any(p is not None for p in ps) else 1.0
                enough = v["clicks"] >= 1000 and (metric == "clicks" or v["purchases"] >= 20)
                if worst_p < 0.05 and enough:
                    info["label"], info["why"] = "data_backed_winner", f"better than all others, p<{worst_p:.3f}, large sample"
                elif worst_p < 0.10:
                    info["label"], info["why"] = "provisional_winner", f"better than others, p={worst_p:.3f}; needs more data"
                else:
                    info["label"], info["why"] = "promising_candidate", f"highest rate but difference not significant (p={worst_p:.2f})"
        out[k] = info
    return out


OPS = {">=": lambda a, b: a >= b, "<=": lambda a, b: a <= b, ">": lambda a, b: a > b, "<": lambda a, b: a < b}


def evaluate_experiment(criteria_success: list[dict], criteria_failure: list[dict], min_sample: dict[str, float],
                        totals: dict[str, Any], extra: dict[str, float] | None = None) -> dict[str, Any]:
    values = {**totals, **(extra or {})}
    sample_ok = all(float(values.get(k) or 0) >= v for k, v in (min_sample or {}).items())
    checks = []

    def check(c: dict, kind: str) -> bool | None:
        v = values.get(c["metric"])
        ok = None if v is None else OPS[c["op"]](float(v), float(c["value"]))
        checks.append({"kind": kind, **c, "actual": v, "met": ok})
        return ok

    succ = [check(c, "success") for c in criteria_success]
    fail = [check(c, "failure") for c in criteria_failure]
    if not sample_ok:
        result, why = "inconclusive", "minimum sample not reached"
    elif any(f is True for f in fail):
        result, why = "failure", "a failure criterion was met"
    elif succ and all(s is True for s in succ):
        result, why = "success", "all success criteria met with the minimum sample"
    else:
        result, why = "inconclusive", "success criteria not all met"
    return {"result": result, "why": why, "sample_ok": sample_ok, "checks": checks, "values": {k: values.get(k) for k in ("impressions", "clicks", "purchases", "spend", "ctr", "cpa", "roas", "profit")}}
