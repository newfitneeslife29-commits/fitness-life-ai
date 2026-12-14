"""Discovery, Consumer Intelligence, Problem Research and Product Research agents."""
from __future__ import annotations

import uuid
from collections import Counter, defaultdict
from typing import Any

from pydantic import BaseModel, Field
from sqlalchemy import func, select

from ..models import JobStatus, ResearchTask, TaskStatus, Evidence, ProblemLevel, Problem, ProductCandidate, ResearchSource, SignalStage, Reliability, CandidateStatus
from ..services.text import detect_signals, keyphrases, normalize_key, product_mentions, similarity, tokens
from ..sources.base import SourceDoc
from ..sources.public import SE_SITES
from .base import AgentContext, StopJob

CATEGORY_TERMS: dict[str, list[str]] = {
    "home organization": ["clutter", "storage small apartment", "organize closet", "cables mess", "under bed storage", "drawer organize"],
    "kitchen": ["kitchen storage", "keep food fresh", "spills stove", "cutting board slipping", "pantry organize", "dish drying"],
    "cleaning": ["remove pet hair", "dust everywhere", "smell won't go away", "grout cleaning", "mold", "stains"],
    "pets": ["dog pulls leash", "cat litter smell", "pet hair furniture", "dog anxiety alone", "cat scratching furniture", "dog water bowl spill"],
    "car accessories": ["car organization", "phone mount car falls", "car seat gap", "car smell", "trunk organize", "windshield frost"],
    "fitness": ["home workout small space", "grip strength", "sore muscles recovery", "resistance band", "knee pain squats", "workout equipment storage"],
    "outdoor & camping": ["keep warm camping", "mosquitoes camping", "camping gear organize", "hiking blisters", "tent condensation", "water bottle"],
    "office & desk": ["desk cable management", "back pain office chair", "monitor height", "desk clutter", "wrist pain keyboard", "laptop overheating"],
    "travel": ["packing clothes wrinkle", "carry-on space", "neck pillow sleep plane", "luggage lost", "travel adapter", "toiletries leak"],
    "garden": ["watering plants vacation", "pests garden", "weeds", "seedlings leggy", "garden tools storage", "squirrels"],
    "bathroom": ["shower storage", "bathroom mold", "toothbrush holder", "small bathroom storage", "towel smell", "shower head pressure"],
    "sleep": ["noise can't sleep", "light sleeping", "neck pain pillow", "sleep hot", "partner snoring", "blackout"],
}
DEPTH_TERMS = {"quick": 2, "standard": 4, "deep": 6}


# ------------------------------------------------------------------- LLM schemas
class PlannedQuery(BaseModel):
    category: str
    query: str = Field(description="2-6 word search query phrased around a consumer problem, not a product name")


class QueryPlan(BaseModel):
    queries: list[PlannedQuery]


class ExtractedProblem(BaseModel):
    statement: str = Field(description="The consumer problem in one sentence")
    doc_ids: list[str] = Field(description="ids of the external documents that show this problem")
    signals: list[str] = Field(description="subset of: complaint, question, workaround, feature_request, willingness_to_pay, price_complaint")
    rationale: str


class ProblemList(BaseModel):
    problems: list[ExtractedProblem]


class ProductIdea(BaseModel):
    name: str = Field(description="Generic product type name, no brand")
    description: str
    solution_hypothesis: str = Field(description="How it solves the problem")
    differentiation: str = Field(description="How it could be better than existing alternatives, or 'unknown'")
    is_physical_dropshippable: bool
    regulated_or_excluded: bool = Field(description="True if medical, supplement, child safety, weapons, cosmetics, or other regulated")
    notes: str


class ProductIdeas(BaseModel):
    products: list[ProductIdea]


# ------------------------------------------------------------------- Discovery
def plan_queries(ctx: AgentContext) -> list[dict[str, str]]:
    cfg = ctx.config
    n = DEPTH_TERMS[cfg.depth]

    def heuristic() -> dict[str, Any]:
        plan: list[dict[str, str]] = []
        for seed in cfg.seed_topics:
            plan.append({"category": "_seed", "query": seed})
        for cat in cfg.categories:
            terms = CATEGORY_TERMS.get(cat.lower()) or [cat, f"{cat} problem", f"{cat} annoying", f"{cat} organize", f"{cat} broken", f"{cat} tips"]
            plan += [{"category": cat, "query": t} for t in terms[:n]]
        return {"queries": plan, "method": "templates"}

    def llm_plan() -> dict[str, Any]:
        base = heuristic()
        assert ctx.llm is not None
        res = ctx.llm.structured(
            operation="discovery.plan",
            schema=QueryPlan,
            max_tokens=4000,
            instruction=(
                f"Market: {cfg.market}. Categories: {', '.join(cfg.categories)}. Seed topics: {', '.join(cfg.seed_topics) or 'none'}.\n"
                f"Excluded: {', '.join(cfg.all_exclusions())}.\n"
                f"Propose {n} short search queries per category that would surface people describing everyday PROBLEMS, "
                "frustrations or workarounds (not product names, not 'best X'). Use the category names exactly."
            ),
        )
        if res is None:
            return base
        seen = {(q["category"], q["query"].lower()) for q in base["queries"]}
        extra = [q.model_dump() for q in res.queries if (q.category, q.query.lower()) not in seen and q.category in cfg.categories]
        return {"queries": base["queries"] + extra[: n * len(cfg.categories)], "method": "templates+llm"}

    out = ctx.run_task("discovery", "plan", llm_plan if ctx.llm else heuristic, {"categories": cfg.categories})
    queries = (out or {}).get("queries", [])
    ctx.log("discovery", f"{len(queries)} queries planned ({(out or {}).get('method')})")
    return queries


# ------------------------------------------------------------------- Consumer intelligence
STAGE_FOR_KIND = {
    "complaint": SignalStage.interest, "question": SignalStage.interest, "workaround": SignalStage.interest,
    "feature_request": SignalStage.intention, "willingness_to_pay": SignalStage.intention,
    "price_complaint": SignalStage.intention, "purchase_mention": SignalStage.purchase,
}


def store_docs(ctx: AgentContext, docs: list[SourceDoc], category: str, query: str) -> dict[str, int]:
    db, job = ctx.db, ctx.job
    hashes = [d.content_hash for d in docs]
    existing = set(db.scalars(select(ResearchSource.content_hash).where(ResearchSource.job_id == job.id, ResearchSource.content_hash.in_(hashes))))
    new = signals = 0
    for d in docs:
        if d.content_hash in existing or not d.url:
            continue
        existing.add(d.content_hash)
        kinds = detect_signals(f"{d.title} {d.text}")
        if d.source_type.startswith("stackexchange") and "question" not in kinds:
            kinds.append("question")  # an SE post is by definition someone asking how to solve something
        src = ResearchSource(
            organization_id=job.organization_id, job_id=job.id, source_type=d.source_type, url=d.url, title=d.title,
            excerpt=d.text[:1500], content_hash=d.content_hash, published_at=d.published_at,
            meta={**d.metrics, "category": category, "query": query, "signals": kinds},
        )
        db.add(src)
        db.flush()
        new += 1
        for k in kinds:
            signals += 1
            db.add(Evidence(
                organization_id=job.organization_id, job_id=job.id, source_id=src.id, kind=k,
                stage=STAGE_FOR_KIND.get(k, SignalStage.interest), excerpt=(d.title + " — " + d.text)[:600], url=d.url,
                metric_name="views" if d.metrics.get("views") else ("score" if "score" in d.metrics else None),
                metric_value=float(d.metrics.get("views") or d.metrics.get("score") or 0) or None,
                reliability=Reliability.verified, extracted_by="rules", observed_at=d.published_at,
            ))
    return {"fetched": len(docs), "new": new, "signals": signals}


def collect(ctx: AgentContext, queries: list[dict[str, str]]) -> None:
    allowed = set(ctx.config.sources) if ctx.config.sources else None
    se, hn, rd = ctx.sources.get("stackexchange"), ctx.sources.get("hackernews"), ctx.sources.get("reddit")
    per_page = {"quick": 10, "standard": 20, "deep": 40}[ctx.config.depth]
    total = len(queries)
    for i, q in enumerate(queries):
        cat, query = q["category"], q["query"]
        sites = SE_SITES.get(cat.lower(), SE_SITES["_default"]) if cat != "_seed" else ["lifehacks", "diy"]
        if se and (allowed is None or "stackexchange" in allowed):
            for site in sites[:2]:
                ctx.run_task("consumer_intel", f"se:{site}:{query}",
                             lambda site=site: store_docs(ctx, se.search(query, site, per_page), cat, query), {"site": site, "query": query})
        if hn and (allowed is None or "hackernews" in allowed) and (ctx.config.depth != "quick" or cat == "_seed"):
            ctx.run_task("consumer_intel", f"hn:{query}", lambda: store_docs(ctx, hn.search(query, per_page // 2), cat, query), {"query": query})
        if rd and rd.configured() and (allowed is None or "reddit" in allowed):
            ctx.run_task("consumer_intel", f"reddit:{query}", lambda: store_docs(ctx, rd.search(query, per_page), cat, query), {"query": query})
        ctx.set_phase("consumer_intel", 0.05 + 0.3 * (i + 1) / max(1, total))
    retry_failed(ctx, "consumer_intel", queries)
    n = ctx.db.scalar(select(func.count()).select_from(ResearchSource).where(ResearchSource.job_id == ctx.job.id))
    ctx.log("consumer_intel", f"{n} unique documents stored")
    if n == 0:
        failed = ctx.db.scalar(select(func.count()).select_from(ResearchTask).where(
            ResearchTask.job_id == ctx.job.id, ResearchTask.agent == "consumer_intel", ResearchTask.status.in_([TaskStatus.pending, TaskStatus.failed])))
        if failed:
            raise StopJob(JobStatus.PAUSED, f"No documents could be collected: {failed} source request(s) failed (rate limits/quotas). "
                          "Resume later or connect more sources (Reddit, Stack Exchange key).")


RETRY_WAIT_S = 20


def retry_failed(ctx: AgentContext, agent: str, queries: list[dict[str, str]], passes: int = 2) -> None:
    """Bounded second chance for tasks that failed transiently (max `passes`, each after a wait)."""
    import time

    for _ in range(passes):
        pending = list(ctx.db.scalars(select(ResearchTask).where(ResearchTask.job_id == ctx.job.id, ResearchTask.agent == agent,
                                                                 ResearchTask.status == TaskStatus.pending)))
        if not pending:
            return
        ctx.log(agent, f"retrying {len(pending)} failed request(s) in {RETRY_WAIT_S}s")
        time.sleep(RETRY_WAIT_S)
        collect_keys = {t.key for t in pending}
        se, hn, rd = ctx.sources.get("stackexchange"), ctx.sources.get("hackernews"), ctx.sources.get("reddit")
        for q in queries:
            cat, query = q["category"], q["query"]
            per_page = {"quick": 10, "standard": 20, "deep": 40}[ctx.config.depth]
            for key in [k for k in collect_keys if k.endswith(":" + query)]:
                kind = key.split(":")[0]
                if kind == "se" and se:
                    site = key.split(":")[1]
                    ctx.run_task(agent, key, lambda site=site, cat=cat, query=query: store_docs(ctx, se.search(query, site, per_page), cat, query))
                elif kind == "hn" and hn:
                    ctx.run_task(agent, key, lambda cat=cat, query=query: store_docs(ctx, hn.search(query, per_page // 2), cat, query))
                elif kind == "reddit" and rd:
                    ctx.run_task(agent, key, lambda cat=cat, query=query: store_docs(ctx, rd.search(query, per_page), cat, query))


# ------------------------------------------------------------------- Problem research
LEVEL_RANK = {l: i for i, l in enumerate(ProblemLevel)}
WTP_KINDS = {"willingness_to_pay", "price_complaint", "purchase_mention", "feature_request"}


def _engagement(src: ResearchSource) -> float:
    m = src.meta or {}
    return float(m.get("views") or 0) / 100 + float(m.get("score") or 0) + float(m.get("points") or 0) + 2 * float(m.get("comments") or 0)


def _grade(mentions: int, distinct: int, engagement: float, kinds: set[str]) -> ProblemLevel:
    level = ProblemLevel.mentioned
    if mentions >= 3 or distinct >= 2:
        level = ProblemLevel.recurring
        if engagement >= 50 or mentions >= 6:
            level = ProblemLevel.important
    if kinds & WTP_KINDS and level != ProblemLevel.mentioned:
        level = ProblemLevel.willing_to_pay
    return level


def extract_problems(ctx: AgentContext) -> None:
    db, job = ctx.db, ctx.job
    srcs = list(db.scalars(select(ResearchSource).where(ResearchSource.job_id == job.id)))
    by_cat: dict[str, list[ResearchSource]] = defaultdict(list)
    for s in srcs:
        if (s.meta or {}).get("signals"):
            by_cat[(s.meta or {}).get("category", "_seed")].append(s)

    for cat, items in by_cat.items():
        def work(cat: str = cat, items: list[ResearchSource] = items) -> dict[str, Any]:
            items = sorted(items, key=_engagement, reverse=True)
            clusters: list[list[ResearchSource]] = []
            if ctx.llm:
                top = items[:40]
                ids = {str(i): s for i, s in enumerate(top)}
                res = ctx.llm.structured(
                    operation="problems.extract", schema=ProblemList, max_tokens=6000,
                    instruction=(f"Category: {cat}. Group these consumer posts into distinct everyday problems that a physical product "
                                 "could plausibly address. Only include problems supported by at least one document; cite doc ids. "
                                 "Ignore posts that are not about a consumer problem."),
                    docs=[(i, f"{s.title}\n{s.excerpt[:900]}") for i, s in ids.items()],
                )
                if res:
                    for p in res.problems:
                        members = [ids[d] for d in p.doc_ids if d in ids]  # drop hallucinated ids
                        if members:
                            clusters.append(members)
                            members[0].meta = {**members[0].meta, "llm_statement": p.statement[:300], "llm_rationale": p.rationale[:600]}
            if not clusters:  # deterministic clustering by title similarity
                for s in items:
                    for c in clusters:
                        if similarity(s.title, c[0].title) >= 0.25:
                            c.append(s)
                            break
                    else:
                        clusters.append([s])
            created = 0
            for c in clusters:
                lead = c[0]
                statement = (lead.meta or {}).get("llm_statement") or lead.title
                key = normalize_key(statement)
                if not key or db.scalar(select(Problem.id).where(Problem.job_id == job.id, Problem.normalized_key == key)):
                    continue
                kinds = {k for s in c for k in (s.meta or {}).get("signals", [])}
                distinct = len({s.source_type for s in c})
                eng = sum(_engagement(s) for s in c)
                level = _grade(len(c), distinct, eng, kinds)
                prob = Problem(
                    organization_id=job.organization_id, job_id=job.id, normalized_key=key, statement=statement[:1000], category=cat,
                    level=level, mention_count=len(c), distinct_sources=distinct,
                    keywords=[k for k, _ in keyphrases([f"{s.title} {s.excerpt}" for s in c], 8)],
                    rationale=((lead.meta or {}).get("llm_rationale") or
                               f"{len(c)} posts across {distinct} source(s); signals: {', '.join(sorted(kinds)) or 'none'}; "
                               f"engagement index {eng:.0f}."),
                    extracted_by="llm" if (lead.meta or {}).get("llm_statement") else "rules",
                )
                db.add(prob)
                db.flush()
                for s in c:
                    db.query(Evidence).filter(Evidence.source_id == s.id).update({Evidence.problem_id: prob.id})
                created += 1
            return {"category": cat, "problems": created, "clusters": len(clusters)}

        ctx.run_task("problem_research", f"cat:{cat}", work, {"docs": len(items)})
    counts = Counter(p.level.value for p in db.scalars(select(Problem).where(Problem.job_id == job.id)))
    ctx.log("problem_research", f"problems by level: {dict(counts)}")


# ------------------------------------------------------------------- Product research
def _excluded(text: str, exclusions: list[str]) -> str | None:
    t = text.lower()
    for ex in exclusions:
        words = [w for w in ex.lower().replace("(", " ").replace(")", " ").split() if len(w) > 3]
        if words and all(w.rstrip("s") in t for w in words):
            return ex
    return None


def create_candidate(ctx: AgentContext, *, name: str, problem: Problem | None, description: str, hypothesis: str,
                     differentiation: str, origin: str, category: str) -> ProductCandidate | None:
    db, job = ctx.db, ctx.job
    key = normalize_key(name)
    if not key or db.scalar(select(ProductCandidate.id).where(ProductCandidate.job_id == job.id, ProductCandidate.normalized_key == key)):
        return None
    cand = ProductCandidate(
        organization_id=job.organization_id, job_id=job.id, problem_id=problem.id if problem else None, normalized_key=key,
        name=name[:300], description=description[:4000], category=category, solution_hypothesis=hypothesis[:4000],
        differentiation=differentiation[:4000] or "unknown", origin=origin, status=CandidateStatus.DISCOVERED,
    )
    hit = _excluded(f"{name} {description}", ctx.config.all_exclusions())
    if hit:
        cand.status = CandidateStatus.REJECTED
        cand.status_reason = f"Excluded category: {hit}"
    db.add(cand)
    db.flush()
    return cand


def generate_candidates(ctx: AgentContext) -> None:
    db, job, cfg = ctx.db, ctx.job, ctx.config
    problems = list(db.scalars(select(Problem).where(Problem.job_id == job.id)))
    problems.sort(key=lambda p: (LEVEL_RANK[p.level], p.mention_count, p.distinct_sources), reverse=True)
    # seed topics that already name a product become candidates directly
    def seeds() -> dict[str, Any]:
        made = 0
        for seed in cfg.seed_topics:
            if product_mentions(seed):
                if create_candidate(ctx, name=seed, problem=None, description=f"User-provided idea: {seed}",
                                    hypothesis="Provided by the user; to be tested against evidence.", differentiation="",
                                    origin="user", category="_seed"):
                    made += 1
        return {"created": made}

    ctx.run_task("product_research", "seeds", seeds)
    budget = cfg.num_candidates
    for p in problems:
        count = db.scalar(select(func.count()).select_from(ProductCandidate).where(
            ProductCandidate.job_id == job.id, ProductCandidate.status != CandidateStatus.REJECTED))
        if count >= budget:
            break
        if p.level == ProblemLevel.mentioned and cfg.depth != "deep":
            continue

        def work(p: Problem = p) -> dict[str, Any]:
            srcs = list(db.scalars(select(ResearchSource).join(Evidence, Evidence.source_id == ResearchSource.id)
                                   .where(Evidence.problem_id == p.id).distinct()))
            made: list[str] = []
            if ctx.llm:
                res = ctx.llm.structured(
                    operation="products.hypothesize", schema=ProductIdeas, max_tokens=4000,
                    instruction=(f"Problem ({p.category}): {p.statement}\nMarket: {cfg.market}. Target retail price "
                                 f"${cfg.target_price_min:.0f}-{cfg.target_price_max:.0f}; supplier cost under ${cfg.max_supplier_cost:.0f}.\n"
                                 "Suggest up to 3 generic physical products a small Shopify store could legitimately source from "
                                 "dropshipping suppliers to solve this problem. Mention what existing solutions people complain about "
                                 "in the documents, if any. Mark regulated or excluded items."),
                    docs=[(str(i), f"{s.title}\n{s.excerpt[:700]}") for i, s in enumerate(srcs[:12])],
                )
                for idea in (res.products if res else []):
                    if not idea.is_physical_dropshippable:
                        continue
                    c = create_candidate(ctx, name=idea.name, problem=p, description=idea.description, hypothesis=idea.solution_hypothesis,
                                         differentiation=idea.differentiation, origin="llm", category=p.category)
                    if c and idea.regulated_or_excluded and c.status != CandidateStatus.REJECTED:
                        c.status, c.status_reason = CandidateStatus.REJECTED, "Flagged as regulated/excluded by the product agent"
                    if c:
                        made.append(c.name)
            if not made:
                mentions = Counter(m for s in srcs for m in product_mentions(f"{s.title} {s.excerpt}"))
                mentions = Counter({k: v for k, v in mentions.items() if " " in k} or mentions)
                for phrase, n in mentions.most_common(2):
                    if n < 2:
                        break
                    c = create_candidate(
                        ctx, name=phrase.title(), problem=p,
                        description=f"Product type mentioned {n}× in posts about: {p.statement}",
                        hypothesis=f"People discussing '{p.statement}' mention '{phrase}' as a solution or as something that fails.",
                        differentiation="", origin="rules", category=p.category)
                    if c:
                        made.append(c.name)
            return {"problem": p.statement[:120], "candidates": made}

        ctx.run_task("product_research", f"problem:{p.id}", work)
    n = db.scalar(select(func.count()).select_from(ProductCandidate).where(ProductCandidate.job_id == job.id))
    ctx.log("product_research", f"{n} candidates created")


def candidate_terms(c: ProductCandidate) -> str:
    """Short search phrase for a candidate (2-4 meaningful words)."""
    toks = tokens(c.name)
    return " ".join(toks[:4]) or c.name


__all__ = ["plan_queries", "collect", "extract_problems", "generate_candidates", "candidate_terms", "uuid"]
