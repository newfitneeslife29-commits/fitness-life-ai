"""Per-candidate agents: demand, competition, supplier, risk, financial,
devil's advocate, scoring/decision and validation design."""
from __future__ import annotations

import math
from statistics import mean
from typing import Any

from pydantic import BaseModel, Field
from sqlalchemy import or_, select

from ..models import (
    CandidateStatus, Evidence, Problem, ProblemLevel, ProductCandidate, ProductEvaluation, ProfitCalculation,
    Reliability, ResearchSource, SignalStage, Supplier, SupplierOffer,
)
from ..services import risk_rules
from ..services.finance import FinanceInputs, analyze
from ..services.text import tokens
from ..sources.base import SourceError, SourceUnavailable
from .base import AgentContext
from .research import LEVEL_RANK, candidate_terms

# Base assumptions used when real data is missing. Every one is reported as an assumption.
ASSUMED = {"cpm": 14.0, "ctr": 0.015, "cvr": 0.025, "shipping_cost": 4.5, "duties_pct_of_cost": 0.25,
           "return_rate": 0.08, "apps_monthly": 30.0, "creative_monthly": 100.0, "orders_per_month": 100}


def _ev(ctx: AgentContext, cand: ProductCandidate, kind: str, stage: SignalStage, excerpt: str, url: str | None,
        metric: str | None = None, value: float | None = None, reliability: Reliability = Reliability.verified,
        by: str = "api") -> Evidence:
    e = Evidence(organization_id=ctx.job.organization_id, job_id=ctx.job.id, candidate_id=cand.id, kind=kind, stage=stage,
                 excerpt=excerpt[:600], url=url, metric_name=metric, metric_value=value, reliability=reliability, extracted_by=by)
    ctx.db.add(e)
    ctx.db.flush()
    return e


def candidate_evidence(ctx_db, cand: ProductCandidate) -> list[Evidence]:
    conds = [Evidence.candidate_id == cand.id]
    if cand.problem_id:
        conds.append(Evidence.problem_id == cand.problem_id)
    return list(ctx_db.scalars(select(Evidence).where(or_(*conds))))


# ------------------------------------------------------------------- demand
def demand(ctx: AgentContext, cand: ProductCandidate) -> dict[str, Any]:
    wiki = ctx.sources.get("wikipedia_pageviews")
    terms = candidate_terms(cand)
    out: dict[str, Any] = {"signals": {}, "notes": []}
    problem = ctx.db.get(Problem, cand.problem_id) if cand.problem_id else None
    if problem:
        out["signals"]["problem_level"] = problem.level.value
        out["signals"]["problem_mentions"] = problem.mention_count
        out["signals"]["distinct_sources"] = problem.distinct_sources
    evs = candidate_evidence(ctx.db, cand)
    stages: dict[str, int] = {}
    for e in evs:
        stages[e.stage.value] = stages.get(e.stage.value, 0) + 1
    out["signals"]["evidence_by_stage"] = stages
    views = [e.metric_value for e in evs if e.metric_name == "views" and e.metric_value]
    out["signals"]["question_views_total"] = int(sum(views)) if views else 0

    if wiki:
        titles = []
        try:
            t = wiki.resolve_title(terms)
            if t:
                titles.append(t)
        except (SourceError, SourceUnavailable):
            out["notes"].append("Wikipedia title search unavailable; tried direct article names.")
        words = terms.split()
        for cand_title in (" ".join(words), " ".join(words[-2:]), words[-1] if words else ""):
            if cand_title:
                titles.append(cand_title[:1].upper() + cand_title[1:].replace(" ", "_"))
        series = None
        for t in dict.fromkeys(titles):
            series = wiki.monthly_views(t)
            if series and series["series"]:
                break
        if series and len(series["series"]) >= 12:
            vals = [v for _, v in series["series"]]
            last12, prev12 = vals[-12:], vals[-24:-12] if len(vals) >= 24 else []
            avg = mean(last12)
            yoy = (sum(last12) / sum(prev12) - 1) if prev12 and sum(prev12) > 0 else None
            seasonality = max(last12) / avg if avg else None
            out["signals"]["wikipedia"] = {"article": series["article"], "avg_monthly_views": round(avg), "yoy_change": round(yoy, 3) if yoy is not None else None,
                                           "seasonality_peak_ratio": round(seasonality, 2) if seasonality else None, "url": series["url"]}
            stage = SignalStage.seasonal if seasonality and seasonality > 1.8 else (SignalStage.sustained if yoy is not None and yoy > -0.15 else SignalStage.attention)
            _ev(ctx, cand, "demand_signal", stage,
                f"Wikipedia article '{series['article']}': {avg:,.0f} views/month (12-mo avg), YoY {yoy:+.0%}" if yoy is not None else
                f"Wikipedia article '{series['article']}': {avg:,.0f} views/month", series["url"], "wiki_monthly_views", avg)
            out["notes"].append("Pageviews measure attention to the general topic, not intent to buy this product.")
        else:
            out["notes"].append(f"No Wikipedia article found for '{terms}'; attention not measured from this source.")
    hn = ctx.sources.get("hackernews")
    if hn and ctx.config.depth == "deep":
        docs = hn.search(terms, 1)
        total = (docs[0].metrics.get("total_hits") if docs else 0) or 0
        out["signals"]["hn_mentions"] = total
        _ev(ctx, cand, "demand_signal", SignalStage.attention, f"Hacker News items mentioning '{terms}': {total}",
            f"https://hn.algolia.com/?q={terms.replace(' ', '+')}", "hn_mentions", total)
    cand.demand_summary = out
    return {"terms": terms, **out["signals"]}


# ------------------------------------------------------------------- competition
def competition(ctx: AgentContext, cand: ProductCandidate) -> dict[str, Any]:
    terms = candidate_terms(cand)
    summary: dict[str, Any] = {"sources_used": [], "sources_unavailable": [], "level": "not_evaluable"}
    ebay = ctx.sources.get("ebay")
    meta = ctx.sources.get("meta_ad_library")
    if ebay and ebay.configured():
        r = ebay.search(terms)
        summary["ebay"] = r
        summary["sources_used"].append("ebay")
        n = r.get("total_listings")
        if n is None:
            pass
        elif n == 0:
            summary["level"] = "not_detected"
        else:
            summary["level"] = "apparently_low" if n < 300 else ("moderate" if n < 5000 else "high")
        _ev(ctx, cand, "competition_signal", SignalStage.none, f"eBay US active listings for '{terms}': {n}; median price {r.get('price_median')}",
            f"https://www.ebay.com/sch/i.html?_nkw={terms.replace(' ', '+')}", "ebay_active_listings", float(n or 0))
    else:
        summary["sources_unavailable"].append("ebay (credentials)")
    if meta and meta.configured():
        r = meta.count_ads(terms, country="DE")
        summary["meta_ads_eu"] = r
        summary["sources_used"].append("meta_ad_library")
        if r["distinct_advertisers"] >= 20:
            summary["level"] = "high"
        elif r["distinct_advertisers"] >= 5 and summary["level"] in ("not_evaluable", "not_detected", "apparently_low"):
            summary["level"] = "moderate"
    else:
        summary["sources_unavailable"].append("meta_ad_library (credentials)")
    if summary["level"] == "not_evaluable":
        summary["explanation"] = ("No competition source with credentials is configured. Competition is UNKNOWN - this is not 'low "
                                  "competition'. Connect eBay and/or Meta Ad Library, or check manually.")
    elif summary["level"] == "not_detected":
        summary["explanation"] = "No listings found on the sources checked. This may mean the product is named differently, not that there is no competition."
    cand.competition_summary = summary
    cand.competition_level = summary["level"]
    return {"level": summary["level"], "used": summary["sources_used"]}


# ------------------------------------------------------------------- suppliers
def suppliers(ctx: AgentContext, cand: ProductCandidate) -> dict[str, Any]:
    terms = candidate_terms(cand)
    found = 0
    unavailable = []
    for name in ("aliexpress", "cjdropshipping"):
        src = ctx.sources.get(name)
        if not src or not src.configured():
            unavailable.append(f"{name} (credentials)")
            continue
        for p in src.search(terms)[:8]:
            if p.get("unit_cost") is None:
                continue
            sup = ctx.db.scalar(select(Supplier).where(Supplier.organization_id == ctx.job.organization_id, Supplier.platform == name,
                                                       Supplier.external_id == (p.get("shop_id") or p["external_id"])))
            if sup is None:
                sup = Supplier(organization_id=ctx.job.organization_id, platform=name, external_id=p.get("shop_id") or p["external_id"],
                               name=f"{name} shop {p.get('shop_id') or p['external_id']}", url=p.get("shop_url") or p.get("url"))
                ctx.db.add(sup)
                ctx.db.flush()
            ctx.db.add(SupplierOffer(
                organization_id=ctx.job.organization_id, candidate_id=cand.id, supplier_id=sup.id, title=p.get("title", "")[:1000],
                product_url=p.get("url"), unit_cost=float(p["unit_cost"]), currency="USD", ships_to=ctx.config.market,
                rating=(p["positive_feedback_pct"] / 20) if p.get("positive_feedback_pct") else None,
                orders_count=int(p["orders_reported"]) if str(p.get("orders_reported") or "").isdigit() else None,
                source=f"api:{name}", verified=False, raw={k: v for k, v in p.items() if k != "url"},
                risk_notes="Price/orders as reported by the platform; shipping time and cost not verified.",
            ))
            found += 1
    if unavailable and not found:
        cand.missing_info = sorted(set((cand.missing_info or []) + ["Supplier offers: connect AliExpress/CJ or add offers manually"]))
    return {"offers": found, "unavailable": unavailable}


# ------------------------------------------------------------------- risk
def risk(ctx: AgentContext, cand: ProductCandidate) -> dict[str, Any]:
    text = f"{cand.name} {cand.description} {cand.solution_hypothesis}"
    flags = risk_rules.evaluate(text)
    recalls: list[dict[str, Any]] = []
    fda = 0
    cpsc, ofda = ctx.sources.get("cpsc_recalls"), ctx.sources.get("openfda")
    terms = candidate_terms(cand)
    noun = terms.split()[-1] if terms else cand.name
    if cpsc:
        for d in cpsc.search(noun)[:10]:
            recalls.append({"title": d.title, "url": d.url, "date": d.published_at.date().isoformat() if d.published_at else None,
                            "hazard": d.metrics.get("hazards")})
        if recalls:
            _ev(ctx, cand, "risk_signal", SignalStage.none, f"{len(recalls)} CPSC recalls mention '{noun}' (product family, not this exact item)",
                recalls[0]["url"], "cpsc_recalls", len(recalls))
    if ofda and any(f["id"] == "medical_claims" for f in flags):
        docs = ofda.search(noun)
        fda = len(docs)
        if docs:
            _ev(ctx, cand, "risk_signal", SignalStage.none, f"openFDA device enforcement reports mention '{noun}': {docs[0].metrics.get('total_matches')}",
                docs[0].url, "fda_enforcement", float(docs[0].metrics.get("total_matches") or fda))
    name_words = [w for w in cand.name.lower().split() if len(w) > 2]
    specific = sum(1 for r in recalls if name_words and all(w in (r["title"] or "").lower() for w in name_words))
    # Recalls found only through a generic noun ("box") say little about this product: they raise risk to at most medium.
    level = risk_rules.overall(flags, specific, fda)
    if recalls and level == "low":
        level = "medium"
    cand.risk_summary = {"level": level, "flags": flags, "recalls": recalls[:5], "recall_count": len(recalls),
                         "specific_recall_count": specific, "recall_search_term": noun, "fda_matches": fda,
                         "note": "Rule-based screening, not legal advice. Recalls refer to the product family."}
    return {"level": level, "flags": [f["id"] for f in flags], "recalls": len(recalls)}


# ------------------------------------------------------------------- finance
def financial(ctx: AgentContext, cand: ProductCandidate) -> dict[str, Any]:
    cfg = ctx.config
    offers = list(ctx.db.scalars(select(SupplierOffer).where(SupplierOffer.candidate_id == cand.id)))
    credible = [o for o in offers if o.unit_cost and o.unit_cost <= cfg.max_supplier_cost and (o.rating is None or o.rating >= 4.3)]
    assumptions: list[str] = []
    if credible:
        best = min(credible, key=lambda o: o.unit_cost + (o.shipping_cost or ASSUMED["shipping_cost"]))
        unit_cost = float(best.unit_cost)
        shipping = float(best.shipping_cost) if best.shipping_cost is not None else ASSUMED["shipping_cost"]
        verified_cost = best.verified
        if best.shipping_cost is None:
            assumptions.append(f"Shipping assumed ${ASSUMED['shipping_cost']:.2f}/order")
    else:
        unit_cost = cfg.max_supplier_cost
        shipping = ASSUMED["shipping_cost"]
        verified_cost = False
        assumptions.append(f"No supplier offer: unit cost set to your maximum (${cfg.max_supplier_cost:.2f}) as an upper bound")
        assumptions.append(f"Shipping assumed ${ASSUMED['shipping_cost']:.2f}/order")
    ebay_median = ((cand.competition_summary or {}).get("ebay") or {}).get("price_median")
    if ebay_median and cfg.target_price_min <= ebay_median <= cfg.target_price_max:
        price = float(ebay_median)
        assumptions.append("Price = median active eBay price")
    else:
        price = round((cfg.target_price_min + cfg.target_price_max) / 2) - 0.01
        assumptions.append("Price = middle of your target range (no market price data)")
    assumptions.append(f"CPA derived from assumed CPM ${ASSUMED['cpm']}, CTR {ASSUMED['ctr']:.1%}, CVR {ASSUMED['cvr']:.1%}")
    assumptions.append(f"Duties {ASSUMED['duties_pct_of_cost']:.0%} of product cost (estimate - verify HTS code)")
    risk_level = (cand.risk_summary or {}).get("level", "medium")
    ret = ASSUMED["return_rate"] * (1.8 if any(f["id"] == "sizing" for f in (cand.risk_summary or {}).get("flags", [])) else 1.0)
    inputs = FinanceInputs(sale_price=price, unit_cost=unit_cost, shipping_cost=shipping, duties_pct_of_cost=ASSUMED["duties_pct_of_cost"],
                           cpm=ASSUMED["cpm"], ctr=ASSUMED["ctr"], cvr=ASSUMED["cvr"], return_rate=ret,
                           apps_monthly=ASSUMED["apps_monthly"], creative_monthly=ASSUMED["creative_monthly"],
                           orders_per_month=ASSUMED["orders_per_month"])
    result = analyze(inputs, verified={"unit_cost": verified_cost, "shipping_cost": False, "cpa": False})
    result["assumptions"] = assumptions
    result["risk_level"] = risk_level
    ctx.db.add(ProfitCalculation(organization_id=ctx.job.organization_id, candidate_id=cand.id, inputs=inputs.model_dump(),
                                 results=result, label="automatic (research job)"))
    base = result["scenarios"]["base"]
    cand.finance_summary = {"verdict": result["verdict"], "price": price, "unit_cost": unit_cost, "gross_margin_pct": base["gross_margin_pct"],
                            "net_profit_per_order": base["net_profit_per_order"], "max_cpa": base["max_cpa"],
                            "breakeven_roas": base["breakeven_roas"], "assumptions": assumptions,
                            "pending_verification": result["pending_verification"], "based_on_real_offer": bool(credible)}
    return {"verdict": result["verdict"], "net_per_order": base["net_profit_per_order"]}


# ------------------------------------------------------------------- devil's advocate
class Critique(BaseModel):
    reasons: list[str] = Field(description="Concrete reasons this product could fail, most serious first")
    strongest_counterargument: str


def devils_advocate(ctx: AgentContext, cand: ProductCandidate) -> dict[str, Any]:
    reasons: list[dict[str, str]] = []

    def add(sev: str, text: str) -> None:
        reasons.append({"severity": sev, "reason": text})

    problem = ctx.db.get(Problem, cand.problem_id) if cand.problem_id else None
    if problem is None:
        add("major", "No consumer-problem evidence is linked: the idea comes from a seed, not from observed demand.")
    elif problem.level == ProblemLevel.mentioned:
        add("major", f"The problem appears in only {problem.mention_count} post(s): it may be anecdotal.")
    stages = (cand.demand_summary or {}).get("signals", {}).get("evidence_by_stage", {})
    if not stages.get("intention") and not stages.get("purchase"):
        add("major", "No evidence that people pay or want to pay for a solution (only interest/attention signals).")
    if cand.competition_level == "not_evaluable":
        add("major", "Competition is unknown: no marketplace/ad data source connected.")
    elif cand.competition_level == "high":
        add("major", "High competition detected: likely price war and expensive acquisition.")
    if not (cand.finance_summary or {}).get("based_on_real_offer"):
        add("major", "No real supplier offer: cost, quality, and delivery time are unverified.")
    fin = cand.finance_summary or {}
    verdict = fin.get("verdict")
    if verdict == "not_profitable_under_base_assumptions":
        add("fatal" if (fin.get("max_cpa") or 0) <= 0 else "major",
            f"Unprofitable under base assumptions (net ${fin.get('net_profit_per_order')}/order, max CPA ${fin.get('max_cpa')}).")
    elif verdict == "profitable_only_if_assumptions_hold":
        add("minor", "Profitable only if assumed CPA/returns hold; the conservative scenario loses money.")
    if (fin.get("max_cpa") or 0) < 15:
        add("major", f"Max affordable CPA (${fin.get('max_cpa')}) is too thin for cold paid traffic.")
    rk = cand.risk_summary or {}
    if rk.get("level") == "high":
        sev = "fatal" if rk.get("fda_matches") or rk.get("specific_recall_count", 0) >= 2 else "major"
        why = [f.get("note") or f.get("id") for f in rk.get("flags", []) if f.get("severity") == "high"]
        if rk.get("specific_recall_count"):
            why.append(f"{rk['specific_recall_count']} CPSC recall(s) naming this product")
        elif rk.get("recall_count"):
            why.append(f"{rk['recall_count']} CPSC recall(s) for the term '{rk.get('recall_search_term')}' (product family)")
        if rk.get("fda_matches"):
            why.append(f"{len(rk['fda_matches']) if isinstance(rk['fda_matches'], list) else rk['fda_matches']} openFDA enforcement match(es)")
        add(sev, "High regulatory/return risk: " + ("; ".join(map(str, why)) or "see risk tab")[:400])
    wiki = (cand.demand_summary or {}).get("signals", {}).get("wikipedia") or {}
    if wiki.get("yoy_change") is not None and wiki["yoy_change"] < -0.3:
        add("major", f"Attention to the topic fell {wiki['yoy_change']:.0%} year over year.")
    if wiki.get("seasonality_peak_ratio") and wiki["seasonality_peak_ratio"] > 1.8:
        add("minor", "Strongly seasonal attention: demand may not be sustained year-round.")
    if not cand.differentiation or cand.differentiation.lower() in ("unknown", ""):
        add("major", "No clear differentiation: a generic product invites copycats and price competition.")
    method = "rules"
    if ctx.llm:
        ev = candidate_evidence(ctx.db, cand)[:10]
        res = ctx.llm.structured(
            operation="critic.review", schema=Critique, max_tokens=2500,
            instruction=(f"Act as a skeptical investor. Product: {cand.name}. Hypothesis: {cand.solution_hypothesis}. Known facts: "
                         f"finance={fin}, competition={cand.competition_level}, risk={rk.get('level')}. Using only the facts and "
                         "documents given, list the strongest reasons a small Shopify store selling this to US consumers could fail."),
            docs=[(str(i), e.excerpt) for i, e in enumerate(ev)],
        )
        if res:
            method = "rules+llm"
            for r in res.reasons[:5]:
                add("llm", r[:400])
    fatal = any(r["severity"] == "fatal" for r in reasons)
    cand.critique = {"reasons": reasons, "fatal": fatal, "method": method}
    return {"reasons": len(reasons), "fatal": fatal}


# ------------------------------------------------------------------- scoring & decision
DIMENSIONS: list[tuple[str, float, str]] = [
    ("problem_evidence", 1.5, "How well documented the consumer problem is (posts, sources)."),
    ("need_intensity", 1.0, "How painful/frequent the problem looks (complaints, workarounds, engagement)."),
    ("willingness_to_pay", 1.5, "Evidence people pay or want to pay for a solution."),
    ("demand", 1.2, "Independent attention/interest signals (pageviews, question views, trend)."),
    ("competition", 1.0, "10 = little competition. Unscored when no competition data exists."),
    ("differentiation", 0.8, "Room to be clearly better than alternatives."),
    ("supplier_quality", 1.0, "Real, credible offers within cost limits."),
    ("acquisition_cost", 1.0, "Room for ad spend: max affordable CPA."),
    ("margin", 1.2, "Gross margin vs your minimum."),
    ("return_risk", 0.6, "10 = low expected returns."),
    ("regulatory_risk", 1.0, "10 = low regulatory/safety exposure."),
    ("logistics_risk", 0.6, "10 = easy to ship."),
    ("ad_content_potential", 0.5, "Can the benefit be demonstrated visually in seconds?"),
    ("ease_of_validation", 0.5, "Can it be tested cheaply within your budget?"),
    ("growth_potential", 0.6, "Trend direction and breadth of the problem."),
]
TOTAL_WEIGHT = sum(w for _, w, _ in DIMENSIONS)


def _clip(x: float) -> float:
    return round(max(0.0, min(10.0, x)), 1)


def score(ctx: AgentContext, cand: ProductCandidate) -> dict[str, Any]:
    cfg = ctx.config
    problem = ctx.db.get(Problem, cand.problem_id) if cand.problem_id else None
    evs = candidate_evidence(ctx.db, cand)
    ev_ids = lambda kinds: [str(e.id) for e in evs if e.kind in kinds][:20]  # noqa: E731
    sig = (cand.demand_summary or {}).get("signals", {})
    stages = sig.get("evidence_by_stage", {})
    fin, rk, comp = cand.finance_summary or {}, cand.risk_summary or {}, cand.competition_summary or {}
    flags = {f["id"]: f for f in rk.get("flags", [])}
    results: dict[str, dict[str, Any]] = {}

    def put(dim: str, s: float | None, conf: str, why: str, ids: list[str] | None = None, missing: list[str] | None = None,
            change: list[str] | None = None, method: str = "rules") -> None:
        results[dim] = {"score": None if s is None else _clip(s), "confidence": "none" if s is None else conf, "rationale": why,
                        "evidence_ids": ids or [], "missing_info": missing or [], "change_factors": change or [], "method": method}

    if problem:
        lvl = LEVEL_RANK[problem.level]
        put("problem_evidence", 2 + 1.5 * lvl + min(3, problem.mention_count / 3) + (1 if problem.distinct_sources > 1 else 0),
            "high" if problem.mention_count >= 6 else "medium" if problem.mention_count >= 3 else "low",
            f"Problem level '{problem.level.value}', {problem.mention_count} posts, {problem.distinct_sources} source type(s).",
            ev_ids({"complaint", "question", "workaround", "feature_request"}), [], ["More independent sources (Reddit, reviews)"])
        compl = stages.get("interest", 0)
        work = len([e for e in evs if e.kind == "workaround"])
        put("need_intensity", 2 + min(4, compl / 2) + min(2, work) + min(2, sum(1 for e in evs if e.kind == "complaint") / 2),
            "medium" if compl >= 4 else "low", f"{compl} interest-stage signals, {work} workaround mentions.",
            ev_ids({"complaint", "workaround"}), [], ["Interviews or surveys measuring frequency of the problem"])
    else:
        put("problem_evidence", None, "none", "No linked consumer problem.", missing=["Evidence that consumers have this problem"])
        put("need_intensity", None, "none", "No linked consumer problem.", missing=["Complaints / workaround evidence"])
    intent = stages.get("intention", 0) + 2 * stages.get("purchase", 0)
    if intent:
        put("willingness_to_pay", 3 + min(6, intent * 1.5), "low" if intent < 3 else "medium",
            f"{stages.get('intention', 0)} intention and {stages.get('purchase', 0)} purchase mentions in posts.",
            ev_ids({"willingness_to_pay", "price_complaint", "purchase_mention", "feature_request"}),
            ["Real conversion data (landing page / ad test)"], ["A landing-page pre-order test"])
    else:
        put("willingness_to_pay", None, "none", "No post shows intent to buy or prior purchases.",
            missing=["Purchase intent evidence"], change=["Waitlist/landing page signups", "Small ad test purchases"])
    wiki = sig.get("wikipedia") or {}
    qviews = sig.get("question_views_total", 0)
    if wiki or qviews:
        attn = (math.log10(wiki["avg_monthly_views"] + 1) * 1.4 if wiki.get("avg_monthly_views") else 0) + (math.log10(qviews + 1) if qviews else 0)
        trend = wiki.get("yoy_change")
        put("demand", attn + (1 if trend and trend > 0.1 else -1 if trend and trend < -0.2 else 0),
            "medium" if wiki and qviews else "low",
            f"Wikipedia {wiki.get('avg_monthly_views', 'n/a')} views/mo (YoY {trend}); {qviews} views on related questions. Attention ≠ purchases.",
            ev_ids({"demand_signal", "question"}), ["Search volume (Google Trends API access)", "Marketplace sales data"],
            ["Keyword volume data", "Marketplace best-seller ranks via licensed API"])
    else:
        put("demand", None, "none", "No attention/interest metric available.", missing=["Any demand metric"])
    level = cand.competition_level
    comp_map = {"apparently_low": 7.5, "moderate": 5.0, "high": 2.5}
    if level in comp_map:
        put("competition", comp_map[level], "medium" if len(comp.get("sources_used", [])) > 1 else "low",
            f"Competition '{level}' from {', '.join(comp.get('sources_used', []))}.", ev_ids({"competition_signal"}),
            [], ["Ad library saturation", "Shopify store count"])
    else:
        put("competition", None, "none", comp.get("explanation", "Competition not evaluated."),
            missing=["Competition data (eBay / Meta Ad Library credentials or manual review)"])
    diff = (cand.differentiation or "").strip().lower()
    if diff and diff != "unknown":
        put("differentiation", 6.0 if cand.origin == "llm" else 5.0, "low", "Differentiation is a hypothesis, not tested.",
            [], ["Customer feedback on the proposed improvement"], ["Competitor review mining"], method="hypothesis")
    else:
        put("differentiation", None, "none", "No differentiation identified.", missing=["A concrete improvement over alternatives"])
    if fin.get("based_on_real_offer"):
        offers = list(ctx.db.scalars(select(SupplierOffer).where(SupplierOffer.candidate_id == cand.id)))
        rated = [o.rating for o in offers if o.rating]
        put("supplier_quality", 4 + min(2, len(offers) / 3) + (2 if rated and max(rated) >= 4.6 else 0) + (2 if any(o.verified for o in offers) else 0),
            "low" if not any(o.verified for o in offers) else "medium", f"{len(offers)} offer(s); {'some' if any(o.verified for o in offers) else 'none'} verified.",
            [], ["Sample order", "Delivery time test"], ["Sample quality check"])
    else:
        put("supplier_quality", None, "none", "No supplier data.", missing=["Supplier offers"])
    max_cpa = fin.get("max_cpa")
    if max_cpa is not None:
        put("acquisition_cost", 10 * max(0, min(1, (max_cpa - 5) / 45)), "low",
            f"Max affordable CPA ${max_cpa} (assumption-based).", [], ["Real CPA from an ad test"], ["Ad test results"])
        gm = fin.get("gross_margin_pct") or 0
        put("margin", 5 + (gm - cfg.min_margin_pct) / 5, "low" if not fin.get("based_on_real_offer") else "medium",
            f"Gross margin {gm}% vs your minimum {cfg.min_margin_pct}% (gross margin is not profit).", [],
            ["Verified unit + shipping cost"], ["Supplier quote", "Price test"])
    put("return_risk", 3 if "sizing" in flags else 5 if "fragile" in flags else 7, "low",
        "Rule-based: sizing and fragility raise returns.", [], ["Category return-rate data"], ["Sample durability test"])
    reg = rk.get("level", "medium")
    put("regulatory_risk", {"low": 8, "medium": 5, "high": 2}[reg], "medium" if rk.get("recall_count") is not None else "low",
        f"Risk level '{reg}'; {rk.get('recall_count', 0)} related CPSC recalls; flags: {', '.join(flags) or 'none'}.",
        [str(e.id) for e in evs if e.kind == "risk_signal"], ["Legal review for flagged items"], ["Compliance documents from supplier"])
    put("logistics_risk", 4 if ({"battery", "liquids", "oversized"} & set(flags)) else 6 if "fragile" in flags else 8, "low",
        "Rule-based: batteries, liquids, bulk and fragility.", [], ["Packed size/weight"], ["Supplier packaging specs"])
    put("ad_content_potential", 7 if problem and problem.level != ProblemLevel.mentioned else 5, "low",
        "A visible, everyday problem is easier to demonstrate in a short video (heuristic).", [], ["Creative test CTR"],
        ["Hook test results"], method="heuristic")
    put("ease_of_validation", 7 if (max_cpa or 0) * 3 <= cfg.ad_budget_test_usd else 4, "medium",
        f"A test needs ~3× max CPA (${(max_cpa or 0) * 3:.0f}) vs your test budget ${cfg.ad_budget_test_usd:.0f}.", [], [], [])
    if wiki.get("yoy_change") is not None:
        put("growth_potential", 5 + max(-3, min(3, wiki["yoy_change"] * 6)), "low",
            f"Topic attention YoY {wiki['yoy_change']:+.0%}.", ev_ids({"demand_signal"}), ["Longer trend series"], [])
    else:
        put("growth_potential", None, "none", "No trend series.", missing=["Trend data"])

    # persist evaluations (upsert per dimension)
    existing = {e.dimension: e for e in cand.evaluations}
    meanings = {d: m for d, _, m in DIMENSIONS}
    for dim, r in results.items():
        ev = existing.get(dim) or ProductEvaluation(organization_id=cand.organization_id, candidate_id=cand.id, dimension=dim)
        ev.score, ev.confidence, ev.rationale = r["score"], r["confidence"], r["rationale"]
        ev.meaning, ev.evidence_ids, ev.missing_info, ev.change_factors, ev.method = meanings[dim], r["evidence_ids"], r["missing_info"], r["change_factors"], r["method"]
        if dim not in existing:
            ctx.db.add(ev)
    weights = {d: w for d, w, _ in DIMENSIONS}
    scored = {d: r["score"] for d, r in results.items() if r["score"] is not None}
    coverage = sum(weights[d] for d in scored) / TOTAL_WEIGHT
    # Evidence-adjusted score: unscored dimensions count as 0, so missing evidence lowers the score visibly.
    adjusted = sum(weights[d] * s for d, s in scored.items()) / TOTAL_WEIGHT
    raw = sum(weights[d] * s for d, s in scored.items()) / max(1e-9, sum(weights[d] for d in scored))
    cand.overall_score = round(adjusted, 2)
    cand.evidence_coverage = round(coverage, 2)
    low_conf = sum(1 for r in results.values() if r["confidence"] in ("low", "none"))
    cand.confidence = "high" if coverage >= 0.85 and low_conf <= 4 else "medium" if coverage >= 0.6 else "low"
    cand.missing_info = sorted({m for r in results.values() for m in r["missing_info"]} | set(fin.get("pending_verification", [])))[:30]
    # ---- status (never VALIDATED/SCALABLE here: those require real experiment results)
    fatal = (cand.critique or {}).get("fatal")
    if cand.status == CandidateStatus.REJECTED:
        pass
    elif fatal:
        cand.status = CandidateStatus.REJECTED
        cand.status_reason = "Rejected by critic: " + "; ".join(r["reason"] for r in cand.critique["reasons"] if r["severity"] == "fatal")[:900]
    elif coverage >= 0.6 and raw >= 5.5 and problem and problem.level != ProblemLevel.mentioned:
        cand.status = CandidateStatus.PROMISING
        cand.status_reason = (f"Score {raw:.1f}/10 on {len(scored)} of {len(DIMENSIONS)} dimensions (coverage {coverage:.0%}). "
                              "Promising on desk research only - not validated.")
    else:
        cand.status = CandidateStatus.INCONCLUSIVE
        cand.status_reason = (f"Insufficient evidence: coverage {coverage:.0%}, score on available data {raw:.1f}/10. "
                              f"Missing: {', '.join(cand.missing_info[:4])}.")
    return {"overall": cand.overall_score, "raw": round(raw, 2), "coverage": cand.evidence_coverage, "status": cand.status.value}


# ------------------------------------------------------------------- validation design
def design_experiment(ctx: AgentContext, cand: ProductCandidate) -> dict[str, Any]:
    fin = cand.finance_summary or {}
    max_cpa = float(fin.get("max_cpa") or 0)
    budget = ctx.config.ad_budget_test_usd
    if cand.status == CandidateStatus.REJECTED:
        exp = {}
    elif not fin.get("based_on_real_offer"):
        exp = {"type": "sample_order", "name": "Verify supplier and landed cost",
               "hypothesis": f"A supplier can deliver {cand.name} to the US within {ctx.config.max_delivery_days} days at ≤ ${ctx.config.max_supplier_cost:.0f}.",
               "success_criteria": [{"metric": "profit", "op": ">", "value": 0}],
               "steps": ["Request quotes from 3 suppliers", "Order 1-2 samples", "Measure delivery time, quality, packed size/weight",
                         "Re-run the profit calculator with verified costs"],
               "estimated_cost_usd": round(min(60, ctx.config.max_supplier_cost * 2 + 20), 2)}
    elif (cand.demand_summary or {}).get("signals", {}).get("evidence_by_stage", {}).get("intention", 0) == 0:
        exp = {"type": "landing_page", "name": "Landing page + waitlist intent test",
               "hypothesis": f"Visitors with this problem will join a waitlist for {cand.name} at ${fin.get('price')}.",
               "success_criteria": [{"metric": "signups", "op": ">=", "value": 15}, {"metric": "cvr", "op": ">=", "value": 0.05}],
               "failure_criteria": [{"metric": "cvr", "op": "<", "value": 0.02}],
               "min_sample": {"clicks": 300}, "estimated_cost_usd": round(min(budget, 150), 2)}
    else:
        spend = round(min(budget, max(100.0, 3 * max_cpa)), 2)
        exp = {"type": "small_ad_test", "name": "Small paid test with 3 creative angles",
               "hypothesis": f"Cold traffic buys {cand.name} at ${fin.get('price')} with CPA ≤ ${max_cpa * 0.8:.2f}.",
               "success_criteria": [{"metric": "ctr", "op": ">=", "value": 0.01}, {"metric": "cpa", "op": "<=", "value": round(max_cpa * 0.8, 2)}],
               "failure_criteria": [{"metric": "ctr", "op": "<", "value": 0.006}, {"metric": "cpa", "op": ">", "value": round(max_cpa, 2)}],
               "min_sample": {"clicks": 300, "spend": spend}, "estimated_cost_usd": spend}
    if exp:
        exp["requires_user_approval"] = True
        exp["note"] = "Recommendation only. Nothing is launched or paid without your explicit approval."
    cand.next_experiment = exp
    return {"type": exp.get("type")}


def ensure_researching(cand: ProductCandidate) -> None:
    if cand.status == CandidateStatus.DISCOVERED:
        cand.status = CandidateStatus.RESEARCHING


__all__ = ["demand", "competition", "suppliers", "risk", "financial", "devils_advocate", "score", "design_experiment",
           "ensure_researching", "candidate_evidence", "DIMENSIONS", "ResearchSource"]
