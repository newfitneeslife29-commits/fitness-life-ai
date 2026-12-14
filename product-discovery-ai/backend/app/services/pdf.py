"""PDF rendering of the opportunity report. Uses built-in fonts (no files to ship),
so text is folded to Latin-1; nothing is fetched from the network."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from fpdf import FPDF

_FOLD = {"—": "-", "–": "-", "≠": "!=", "≥": ">=", "≤": "<=", "×": "x", "→": "->", "…": "...", "“": '"', "”": '"',
         "‘": "'", "’": "'", "•": "-", "✓": "OK", "✗": "X", "€": "EUR"}


def _fmt(v: Any) -> str:
    if isinstance(v, list):
        return "; ".join(_fmt(x) for x in v) or "-"
    if isinstance(v, dict):
        for k in ("title", "name", "reason", "note"):
            if v.get(k):
                extra = v.get("date") or v.get("severity") or ""
                return f"{v[k]}{f' ({extra})' if extra else ''}"
        return json.dumps(v, ensure_ascii=False, default=str)
    if isinstance(v, bool):
        return "yes" if v else "no"
    return "-" if v is None else str(v)


def _t(v: Any) -> str:
    s = _fmt(v)
    for a, b in _FOLD.items():
        s = s.replace(a, b)
    return s.encode("latin-1", "replace").decode("latin-1")


class _Doc(FPDF):
    def header(self) -> None:
        self.set_font("Helvetica", "", 8)
        self.set_text_color(120)
        self.cell(0, 6, "Product Discovery AI - opportunity report", new_x="LMARGIN", new_y="NEXT")
        self.set_text_color(0)

    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("Helvetica", "", 8)
        self.set_text_color(120)
        self.cell(0, 6, f"Page {self.page_no()}", align="C")


def render_report(r: dict[str, Any]) -> bytes:
    pdf = _Doc(format="A4")
    pdf.set_auto_page_break(True, margin=15)
    pdf.add_page()
    w = pdf.epw

    def h1(text: str) -> None:
        pdf.set_font("Helvetica", "B", 16)
        pdf.multi_cell(w, 8, _t(text), new_x="LMARGIN", new_y="NEXT")

    def h2(text: str) -> None:
        pdf.ln(3)
        pdf.set_font("Helvetica", "B", 11)
        pdf.set_fill_color(238, 240, 245)
        pdf.cell(w, 7, _t(text), fill=True, new_x="LMARGIN", new_y="NEXT")
        pdf.ln(1)

    def p(text: Any, size: int = 9) -> None:
        pdf.set_font("Helvetica", "", size)
        pdf.multi_cell(w, 4.6, _t(text), new_x="LMARGIN", new_y="NEXT")

    def kv(pairs: list[tuple[str, Any]]) -> None:
        for k, v in pairs:
            pdf.set_font("Helvetica", "B", 9)
            pdf.cell(55, 5, _t(k))
            pdf.set_font("Helvetica", "", 9)
            pdf.multi_cell(w - 55, 5, _t(v), new_x="LMARGIN", new_y="NEXT")

    def bullets(items: list[Any] | None, empty: str = "None.") -> None:
        if not items:
            p(empty)
            return
        for it in items:
            p(f"- {it}")

    def obj(d: Any, empty: str) -> None:
        if not d:
            p(empty)
        elif isinstance(d, dict):
            kv([(k.replace("_", " "), v) for k, v in d.items() if v not in (None, [], {}, "")])
        else:
            p(d)

    h1(r["name"])
    p(f"Status: {r['status']}  |  evidence coverage {round((r.get('evidence_coverage') or 0) * 100)}%  |  confidence {r.get('confidence')}"
      f"  |  generated {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC")
    pdf.set_text_color(160, 80, 0)
    p(r.get("disclaimer", ""))
    pdf.set_text_color(0)

    h2("1. Executive summary"); p(r.get("executive_summary") or "-")
    h2("2. Consumer problem"); obj(r.get("problem_evidence"), "No consumer problem is linked to this product.")
    h2("3. Demand evidence"); obj(r.get("demand_evidence"), "No demand metric could be obtained. Unknown, not low.")
    h2("4. Competition"); obj(r.get("competition"), "Not evaluated.")
    h2("5. Differentiation"); p(r.get("differentiation") or "No concrete differentiation identified yet.")
    h2("6. Suppliers")
    if r.get("suppliers"):
        for o in r["suppliers"]:
            p(f"- {o.get('supplier') or o.get('title')} ({o.get('platform')}): unit ${o.get('unit_cost')}, shipping ${o.get('shipping_cost')}, "
              f"{o.get('shipping_days_min')}-{o.get('shipping_days_max')} days, {'verified' if o.get('verified') else 'UNVERIFIED'}")
    else:
        p("No supplier offers. Costs below use your maximum supplier cost as an upper bound.")
    h2("7. Costs and profitability (base scenario, assumptions)"); obj(r.get("costs_and_profit"), "Not calculated.")
    h2("8. Recommended price"); obj(r.get("recommended_price"), "No price suggestion yet.")
    h2("9. Risks"); obj(r.get("risks"), "Not evaluated.")
    h2("10. Devil's advocate")
    crit = r.get("devils_advocate") or {}
    bullets([f"[{x.get('severity')}] {x.get('reason')}" for x in crit.get("reasons", [])], "No objections recorded.")
    h2("11. Scores by dimension (n/e = not evaluable, counts as 0)")
    for e in r.get("scores") or []:
        sc = "n/e" if e.get("score") is None else f"{e['score']:.1f}"
        p(f"- {e['dimension'].replace('_', ' ')}: {sc} ({e.get('confidence')}) - {e.get('rationale')}")
    h2("12. Pending information"); bullets(r.get("pending_information"))
    h2("13. Next experiment"); obj(r.get("next_experiment"), "None proposed.")
    h2("14. Experiments passed"); p(str(r.get("experiments_passed", 0)))
    h2("15. Sources")
    bullets(r.get("sources"), "No external sources linked.")
    return bytes(pdf.output())
