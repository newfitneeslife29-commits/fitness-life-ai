"""Rule base for regulatory, logistics and return risk (US-first).
Each rule is documented so a person can check it; none is legal advice."""
from __future__ import annotations

import re

RULES: list[dict] = [
    {"id": "children", "pattern": r"\b(baby|babies|infant|toddler|kid|kids|child|children|toy|toys|nursery)\b", "type": "regulatory", "severity": "high",
     "note": "Children's products: CPSIA requires third-party testing and a Children's Product Certificate; tracking labels; lead/phthalate limits."},
    {"id": "battery", "pattern": r"\b(battery|batteries|rechargeable|lithium|li-ion|power bank|usb[- ]c? rechargeable|cordless)\b", "type": "logistics", "severity": "medium",
     "note": "Lithium batteries: UN38.3 test summary, air-shipping restrictions (slower, costlier), fire-risk returns."},
    {"id": "electrical", "pattern": r"\b(plug[- ]in|heater|heated|electric|charger|wall adapter|lamp|led strip|110v|120v)\b", "type": "regulatory", "severity": "medium",
     "note": "Mains/electronic products: UL/ETL listing expected by platforms and insurers; FCC Part 15 for electronics."},
    {"id": "food_contact", "pattern": r"\b(cup|mug|bottle|tumbler|container|lunch ?box|cutting board|utensil|spatula|food|baking|straw|kitchen)\b", "type": "regulatory", "severity": "medium",
     "note": "Food-contact materials must meet FDA 21 CFR rules; 'BPA-free' claims need evidence; California Prop 65 warnings may apply."},
    {"id": "medical_claims", "pattern": r"\b(posture|pain|relief|therapy|therapeutic|brace|orthopedic|massage|sleep apnea|snoring|blood|heal|healing|anxiety|acne|migraine)\b", "type": "regulatory", "severity": "high",
     "note": "Health claims can make a product an FDA medical device and are restricted in ads (Meta/TikTok). Avoid treatment claims; verify device classification."},
    {"id": "cosmetics", "pattern": r"\b(cosmetic|skin ?care|serum|cream|whitening|hair growth|lotion|makeup)\b", "type": "regulatory", "severity": "high",
     "note": "Cosmetics: FDA MoCRA facility registration/listing and safety substantiation; ingredient labelling."},
    {"id": "pet_ingestible", "pattern": r"\b(pet food|treats?|chew supplement|calming chew)\b", "type": "regulatory", "severity": "high",
     "note": "Pet food/treats are FDA-regulated (FSMA) and state feed laws apply."},
    {"id": "fragile", "pattern": r"\b(glass|ceramic|porcelain|mirror|crystal)\b", "type": "logistics", "severity": "medium",
     "note": "Fragile: breakage in long-haul shipping raises refund rate; needs better packaging."},
    {"id": "liquids", "pattern": r"\b(liquid|gel|spray|aerosol|oil|perfume)\b", "type": "logistics", "severity": "medium",
     "note": "Liquids/aerosols: carrier restrictions, leaks; often cannot ship by air from China."},
    {"id": "sizing", "pattern": r"\b(shoe|shoes|boot|boots|apparel|shirt|dress|pants|jacket|leggings|bra|insole|socks|gloves|size)\b", "type": "returns", "severity": "high",
     "note": "Sized products have high return rates (wrong size) and returns from the US to China are uneconomic."},
    {"id": "oversized", "pattern": r"\b(furniture|chair|desk|mattress|treadmill|bench|rack|tent|kayak)\b", "type": "logistics", "severity": "medium",
     "note": "Bulky/heavy items: dimensional-weight shipping can erase the margin; verify packed size."},
    {"id": "magnets", "pattern": r"\b(magnet|magnetic balls?)\b", "type": "regulatory", "severity": "medium",
     "note": "Small high-powered magnets are subject to the CPSC magnet safety standard (16 CFR 1262)."},
    {"id": "blades", "pattern": r"\b(knife|knives|blade|razor|machete)\b", "type": "advertising", "severity": "medium",
     "note": "Weapons/blades: ad platforms restrict or ban promotion; some states restrict sales."},
    {"id": "ip", "pattern": r"\b(dupe|replica|inspired by|compatible with (apple|dyson|stanley)|airpods|stanley cup)\b", "type": "legal", "severity": "high",
     "note": "Trademark/design risk: avoid look-alikes of branded products."},
]
_COMPILED = [(re.compile(r["pattern"], re.I), r) for r in RULES]
SEV = {"low": 1, "medium": 2, "high": 3}


def evaluate(text: str) -> list[dict]:
    return [{k: r[k] for k in ("id", "type", "severity", "note")} for rx, r in _COMPILED if rx.search(text)]


def overall(flags: list[dict], recall_count: int = 0, fda_hits: int = 0) -> str:
    level = max((SEV[f["severity"]] for f in flags), default=1)
    if recall_count >= 3 or fda_hits > 0:
        level = max(level, 3)
    elif recall_count > 0:
        level = max(level, 2)
    return {1: "low", 2: "medium", 3: "high"}[level]
