"""Deterministic text analysis used when no LLM is configured (and to pre-filter
before an LLM is called). Transparent rules, no hidden scoring."""
from __future__ import annotations

import html
import re
from collections import Counter

_TAG = re.compile(r"<[^>]+>")
_WS = re.compile(r"\s+")
_CODE = re.compile(r"<pre>.*?</pre>|<code>.*?</code>", re.S)


def clean_html(s: str | None, limit: int = 4000) -> str:
    if not s:
        return ""
    s = _CODE.sub(" ", s)
    s = html.unescape(_TAG.sub(" ", s))
    return _WS.sub(" ", s).strip()[:limit]


STOP = set(
    """a an the and or but if then so to of in on at for with from by about as is are was were be been being it its this that these
    those i me my we our you your he she they them their what which who whom how why when where can could would should will shall do does did
    doing have has had having not no yes any all some more most other such only own same than too very just also into over under again
    further once here there each few both up down out off get got make made way thing things use using used one two any anyone someone
    something keep keeps want need needs really much many like know best good better way ways tips tip help question questions im ive dont
    cant doesnt isnt wont amp quot gt lt etc via per vs vs. still even ever every may might must new old lot lots around without within""".split()
)

# Phrases that indicate a pain point / unmet need. Each maps to an evidence kind.
COMPLAINT_PATTERNS: list[tuple[str, str]] = [
    (r"\b(annoying|frustrat\w*|hate (it )?when|drives me (crazy|nuts)|sick of|tired of|fed up)\b", "complaint"),
    (r"\b(keeps? (falling|breaking|slipping|tangling|leaking|moving)|always (falls|breaks|slips|leaks|gets lost))\b", "complaint"),
    (r"\b(doesn'?t work|stopped working|broke after|fell apart|cheap(ly)? made|poor quality|waste of money)\b", "complaint"),
    (r"\b(how (do|can) i (stop|prevent|keep|get rid of|avoid|fix)|is there a way to)\b", "question"),
    (r"\b(is there (a|any) (product|tool|device|gadget|thing)|looking for (a|an) (product|tool|solution)|any recommendations?)\b", "feature_request"),
    (r"\b(i wish (there was|someone made|it had)|would pay for|would buy|shut up and take my money)\b", "willingness_to_pay"),
    (r"\b(too expensive|overpriced|can'?t afford|cheaper alternative)\b", "price_complaint"),
    (r"\b(diy|jury[- ]rigged|duct tape|zip ?ties?|makeshift|improvis\w+|hack(ed)? together)\b", "workaround"),
    (r"\b(bought|purchased|ordered|returned) (a|an|the|one|this|it)\b", "purchase_mention"),
]
_COMPILED = [(re.compile(p, re.I), k) for p, k in COMPLAINT_PATTERNS]

# Rough product-type nouns commonly sold as physical consumer goods.
PRODUCT_NOUNS = set(
    """organizer holder rack stand mount hook clip case cover bag pouch mat pad tray bin box container lid strap band
    brush cleaner filter sponge scraper peeler cutter slicer grater dispenser bottle mug cup tumbler jar
    pillow cushion blanket topper guard protector shield wrap sleeve liner insert divider shelf caddy basket
    lamp light flashlight lantern charger cable adapter hub timer thermometer scale sensor alarm lock
    harness leash collar feeder bowl toy bed crate gate brush comb trimmer
    tool kit knife scissors tape glue magnet stopper wedge bumper spray bottle nozzle hose sprinkler
    tent chair hammock cooler stove gloves socks insole brace roller ball band bands rope mirror
    hanger shoe shoes boot rack seat cushion steamer kettle press grinder
    remover opener sharpener fountain carrier mop broom squeegee vacuum fan humidifier diffuser purifier
    blender whisk spatula ladle strainer funnel organiser stand umbrella pump mask""".split()
)


def tokens(s: str) -> list[str]:
    return [t for t in re.findall(r"[a-z][a-z\-']{2,}", s.lower()) if t not in STOP]


def detect_signals(text: str) -> list[str]:
    return sorted({k for rx, k in _COMPILED if rx.search(text)})


def keyphrases(texts: list[str], top: int = 15) -> list[tuple[str, int]]:
    """Most frequent unigrams + bigrams across documents (document frequency)."""
    df: Counter[str] = Counter()
    for t in texts:
        toks = tokens(t)
        grams = set(toks) | {f"{a} {b}" for a, b in zip(toks, toks[1:])}
        df.update(grams)
    # prefer bigrams: give them a small boost when they are not rare
    scored = [(g, c + (0.5 if " " in g and c > 1 else 0)) for g, c in df.items() if c > 1]
    scored.sort(key=lambda x: -x[1])
    return [(g, int(c)) for g, c in scored[:top]]


def product_mentions(text: str) -> list[str]:
    """Return 'modifier noun' phrases where noun is a product type, e.g. 'cable organizer'."""
    toks = re.findall(r"[a-z][a-z\-]+", text.lower())
    out = []
    for i, t in enumerate(toks):
        base = t[:-1] if t.endswith("s") and t[:-1] in PRODUCT_NOUNS else t
        if base in PRODUCT_NOUNS:
            mod = toks[i - 1] if i > 0 and toks[i - 1] not in STOP and len(toks[i - 1]) > 2 else None
            out.append(f"{mod} {base}" if mod else base)
    return out


def normalize_key(s: str) -> str:
    toks = sorted(set(tokens(s)))
    return " ".join(toks)[:280] or s.lower().strip()[:280]


def similarity(a: str, b: str) -> float:
    ta, tb = set(tokens(a)), set(tokens(b))
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)
