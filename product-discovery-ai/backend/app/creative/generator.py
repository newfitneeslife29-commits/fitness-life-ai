"""Ad concept and script generation.

Two engines:
- "llm": Claude writes concepts from the verified product facts and the real
  problem evidence (structured output, injection-guarded).
- "template": deterministic angle templates. Clearly labelled; used when no
  LLM is configured or the user turns it off.
Every concept passes the compliance checker; flags are stored and shown.
All concepts are HYPOTHESES (prediction_label) until real ad data exists.
"""
from __future__ import annotations

import re
from typing import Any

from pydantic import BaseModel, Field

ANGLES: dict[str, str] = {
    "problem_solution": "Show the everyday problem, then the product solving it.",
    "demonstration": "Pure product demo: setup and use in under 10 seconds.",
    "ugc_style": "Creator-style selfie video. Must be performed by a real user/creator and disclosed as an ad; no invented results.",
    "storytelling": "Mini story of a moment the problem ruined, resolved with the product.",
    "honest_comparison": "Fair side-by-side with the usual workaround (not a named competitor), only verifiable differences.",
    "educational": "Teach a useful tip about the problem; product appears as one practical option.",
    "emotional": "Focus on the feeling of relief/calm/pride once the problem is gone.",
    "curiosity": "Open with an unusual visual or question that makes people watch.",
    "everyday_use": "Day-in-the-life showing the product in routine use.",
    "product_focus": "Macro shots of materials, details and how it works.",
    "audience_specific": "Speak to one specific audience segment and their context.",
    "value_proposition_test": "Isolate one value proposition (price, durability, simplicity, design) to test which one wins.",
}

BANNED = [
    (r"\b(cure[sd]?|treat(s|ment)?|heal(s|ing)?|diagnos\w+|prevent(s)? (disease|illness))\b", "Medical/treatment claim"),
    (r"\b(fda[- ]approved|clinically (proven|tested)|doctor[- ]recommended|dermatologist[- ]approved)\b", "Unsubstantiated authority claim"),
    (r"\b(guarantee[sd]?|100% (effective|results)|instant results|works for everyone)\b", "Absolute/guaranteed result"),
    (r"\b(#1|number one|best[- ]selling|best in the world)\b", "Unverifiable superlative"),
    (r"\b(lose \d+ ?(lbs|pounds|kg)|before (and|&) after)\b", "Before/after or weight-loss result"),
    (r"\b(\d{2,3}(,\d{3})*\+? (happy )?(customers|reviews|sold))\b", "Unverified social proof number"),
    (r"\b(only \d+ left|sale ends (tonight|today)|last chance)\b", "Fake scarcity/urgency"),
    (r"\"[^\"]{10,}\" ?[-–—] ?[A-Z][a-z]+ [A-Z]\.?", "Possible fabricated testimonial attribution"),
]
_BANNED = [(re.compile(p, re.I), why) for p, why in BANNED]


def compliance_flags(text: str, facts: dict[str, Any]) -> list[dict[str, str]]:
    allowed = " ".join(str(x) for x in facts.get("substantiated_claims", [])).lower()
    flags = []
    for rx, why in _BANNED:
        for m in rx.finditer(text):
            if m.group(0).lower() in allowed:
                continue  # the user supplied proof for this exact claim
            flags.append({"match": m.group(0)[:80], "issue": why})
    return flags[:10]


class LLMConcept(BaseModel):
    angle: str
    title: str
    hook: str = Field(description="First 1-3 seconds, spoken or on-screen text")
    audience: str
    value_proposition: str
    script_short: str = Field(description="15-20 s script with shot list")
    script_long: str = Field(description="30-45 s script with shot list")
    visual_prompt: str = Field(description="Prompt for an image-to-video model, describing camera, setting and motion; the product must look exactly like the reference image")


class LLMConcepts(BaseModel):
    concepts: list[LLMConcept]


def _facts_text(facts: dict[str, Any]) -> str:
    lines = []
    for k in ("benefits", "specs", "substantiated_claims", "materials", "price", "offer"):
        v = facts.get(k)
        if v:
            lines.append(f"{k}: {v if isinstance(v, str) else '; '.join(map(str, v))}")
    return "\n".join(lines) or "no verified facts provided"


def template_concepts(product: str, problem: str, facts: dict[str, Any], count: int, angles: list[str], audiences: list[str]) -> list[dict[str, Any]]:
    benefits = facts.get("benefits") or ["makes this easier"]
    audiences = audiences or ["people dealing with this problem every day"]
    angle_list = [a for a in (angles or list(ANGLES)) if a in ANGLES] or list(ANGLES)
    hooks = {
        "problem_solution": f"Still dealing with this? ({problem[:70]})",
        "demonstration": f"Watch how {product.lower()} works in 5 seconds.",
        "ugc_style": f"I tried a {product.lower()} for this exact problem - here's what happened.",
        "storytelling": f"This happened to me again this morning...",
        "honest_comparison": f"The usual workaround vs. a {product.lower()}: what's actually different.",
        "educational": f"One tip nobody told me about {problem[:50].lower()}.",
        "emotional": "That moment when it finally just works.",
        "curiosity": f"Why is everyone putting one of these here?",
        "everyday_use": f"A normal day with {product.lower()}.",
        "product_focus": f"Look closer: how {product.lower()} is made.",
        "audience_specific": "If you're {aud}, this one's for you.",
        "value_proposition_test": f"The {{vp}} {product.lower()}.",
    }
    vps = ["simple", "durable", "space-saving", "affordable", "well-designed"]
    out = []
    for i in range(count):
        angle = angle_list[i % len(angle_list)]
        aud = audiences[i % len(audiences)]
        vp = vps[i % len(vps)]
        benefit = benefits[i % len(benefits)]
        hook = hooks[angle].replace("{aud}", aud).replace("{vp}", vp.capitalize())
        short = (f"[0-2s] HOOK: {hook}\n[2-6s] Show the problem: {problem[:120]}\n[6-12s] Product in use - {benefit}.\n"
                 f"[12-16s] Close-up of the real product.\n[16-18s] CTA: 'See how it works' + link.")
        long = (f"[0-3s] HOOK: {hook}\n[3-10s] Context: who has this problem ({aud}) and why it's annoying.\n"
                f"[10-20s] Demo of {product} - only verified features: {_facts_text(facts)[:200]}\n"
                f"[20-30s] Second use case / detail shot.\n[30-38s] What it doesn't do (honesty builds trust).\n[38-45s] CTA.")
        out.append({
            "angle": angle, "title": f"{angle.replace('_', ' ').title()} #{i // len(angle_list) + 1}", "hook": hook, "audience": aud,
            "value_proposition": vp if angle == "value_proposition_test" else benefit, "script_short": short, "script_long": long,
            "visual_prompt": (f"Realistic handheld smartphone footage, natural daylight, {aud} using the product shown in the reference image "
                              f"exactly as it is, {benefit}; no text overlays, no logos, hands with natural anatomy."),
        })
    return out


def generate(llm, product: str, problem: str, evidence: list[str], facts: dict[str, Any], count: int, angles: list[str],
             audiences: list[str], use_llm: bool) -> tuple[list[dict[str, Any]], str]:
    if use_llm and llm is not None and llm.available():
        res = llm.structured(
            operation="creative.concepts", schema=LLMConcepts, max_tokens=12000, category="llm",
            instruction=(
                f"Write {count} DIFFERENT ad concepts for '{product}', solving: {problem}.\n"
                f"Angles to cover (spread across them): {', '.join(angles or list(ANGLES))}.\n"
                f"Audiences: {', '.join(audiences) or 'infer from the evidence'}.\nVerified product facts (use ONLY these as claims):\n"
                f"{_facts_text(facts)}\nRules: no medical or guaranteed claims, no invented testimonials, reviews, numbers or "
                "before/after results, no fake scarcity, no competitor brand names. UGC scripts must be performable by a real "
                "customer or disclosed creator. Hooks must differ substantially from each other."
            ),
            docs=[(str(i), t) for i, t in enumerate(evidence[:8])],
        )
        if res and res.concepts:
            return [c.model_dump() for c in res.concepts[:count]], "llm"
    return template_concepts(product, problem, facts, count, angles, audiences), "template"
