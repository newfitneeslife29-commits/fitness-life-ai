"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, post } from "@/lib/api";
import { ConnectYourKeys } from "@/components/byok";
import { Button, Card, ErrorBox, Field, Note, PageTitle, inputCls } from "@/components/ui";

const CATEGORIES = ["home organization", "kitchen", "cleaning", "pets", "car accessories", "fitness", "outdoor & camping",
  "office & desk", "travel", "garden", "bathroom", "sleep"];

const list = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

export default function NewResearch() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [seeds, setSeeds] = useState("");
  const [cats, setCats] = useState<string[]>(["kitchen", "pets", "home organization"]);
  const [excluded, setExcluded] = useState("");
  const [cfg, setCfg] = useState({
    market: "US", target_price_min: 20, target_price_max: 80, max_supplier_cost: 20, min_margin_pct: 60, ad_budget_test_usd: 300,
    max_delivery_days: 15, max_risk: "medium", acceptable_competition: "moderate", num_candidates: 25, depth: "standard",
    budget_usd: 2, max_minutes: 30, use_llm: true,
  });
  const [sources, setSources] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api("/sources").then(setSources).catch(() => undefined); }, []);

  const num = (k: keyof typeof cfg) => (
    <input className={inputCls} type="number" value={cfg[k] as number} onChange={(e) => setCfg({ ...cfg, [k]: Number(e.target.value) })} />
  );
  const sel = (k: keyof typeof cfg, opts: string[]) => (
    <select className={inputCls} value={cfg[k] as string} onChange={(e) => setCfg({ ...cfg, [k]: e.target.value })}>
      {opts.map((o) => <option key={o}>{o}</option>)}
    </select>
  );

  const start = async () => {
    setError(null);
    try {
      const config = { ...cfg, seed_topics: list(seeds), categories: cats, excluded_categories: list(excluded) };
      const p = await post("/projects", { name: name || `Research ${new Date().toLocaleDateString()}`, config });
      const j = await post(`/projects/${p.id}/jobs`);
      router.push(`/jobs/${j.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <>
      <PageTitle sub="The system searches real consumer conversations for recurring problems, then evaluates products that could solve them.">New research</PageTitle>
      <ErrorBox error={error} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="What to research">
            <div className="space-y-3">
              <Field label="Project name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Kitchen problems Q1" /></Field>
              <Field label="Seed problems / niches / product ideas (optional)" hint="One per line. Leave empty to explore the selected categories.">
                <textarea className={inputCls} rows={3} value={seeds} onChange={(e) => setSeeds(e.target.value)} placeholder={"pet hair on furniture\ncable organizer"} />
              </Field>
              <div>
                <div className="mb-1 text-sm font-medium">Allowed categories</div>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((c) => (
                    <button key={c} type="button" onClick={() => setCats(cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c])}
                      className={`rounded-full border px-3 py-1 text-xs ${cats.includes(c) ? "border-accent bg-accent/10 text-accent" : "border-line"}`}>{c}</button>
                  ))}
                </div>
              </div>
              <Field label="Excluded categories / keywords" hint="Regulated categories (supplements, medical devices, infant sleep, weapons…) are always excluded.">
                <input className={inputCls} value={excluded} onChange={(e) => setExcluded(e.target.value)} placeholder="jewelry, clothing" />
              </Field>
            </div>
          </Card>
          <Card title="Commercial constraints">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <Field label="Market">{sel("market", ["US", "CA", "GB", "DE", "AU"])}</Field>
              <Field label="Min sale price ($)">{num("target_price_min")}</Field>
              <Field label="Max sale price ($)">{num("target_price_max")}</Field>
              <Field label="Max supplier cost ($)">{num("max_supplier_cost")}</Field>
              <Field label="Min gross margin (%)">{num("min_margin_pct")}</Field>
              <Field label="Initial ad test budget ($)">{num("ad_budget_test_usd")}</Field>
              <Field label="Max delivery days">{num("max_delivery_days")}</Field>
              <Field label="Max risk">{sel("max_risk", ["low", "medium", "high"])}</Field>
              <Field label="Acceptable competition">{sel("acceptable_competition", ["low", "moderate", "high"])}</Field>
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Depth & limits">
            <div className="space-y-3">
              <Field label="Depth" hint="quick ≈ 2–5 min · standard ≈ 5–15 min · deep ≈ 15–45 min">{sel("depth", ["quick", "standard", "deep"])}</Field>
              <Field label="Candidates to evaluate">{num("num_candidates")}</Field>
              <Field label="Max paid-API spend for this job ($)" hint="Hard cap. The job pauses for your approval if it would exceed it.">{num("budget_usd")}</Field>
              <Field label="Time limit (minutes)">{num("max_minutes")}</Field>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={cfg.use_llm} onChange={(e) => setCfg({ ...cfg, use_llm: e.target.checked })} />
                Use AI analysis (Claude) if connected
              </label>
              {cfg.use_llm && <ConnectYourKeys only={["anthropic"]} compact />}
            </div>
          </Card>
          {sources && (
            <Card title="Sources">
              <ul className="space-y-1 text-xs">
                {sources.sources?.map((s: any) => (
                  <li key={s.name} className="flex justify-between gap-2"><span>{s.title}</span><span className={s.configured ? "text-emerald-600" : "text-muted"}>{s.configured ? "available" : "needs credentials"}</span></li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">Not accessible legitimately: {sources.not_accessible?.map((x: any) => x.name).join(", ")}.</p>
            </Card>
          )}
          <Note>Research reads public, official APIs only. Nothing is purchased and no ads are launched.</Note>
          <Button onClick={start}>Start research</Button>
        </div>
      </div>
    </>
  );
}
