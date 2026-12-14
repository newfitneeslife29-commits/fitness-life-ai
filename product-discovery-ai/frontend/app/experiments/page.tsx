"use client";
import { useState } from "react";
import { useApi } from "@/lib/hooks";
import { post, usd } from "@/lib/api";
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Note, PageTitle, Table, inputCls } from "@/components/ui";

const TYPES = ["small_ad_test", "creative_test", "landing_page", "waitlist", "survey", "price_test", "interviews", "sample_order", "quality_check", "purchase_intent"];
const METRICS = ["ctr", "cpc", "cpm", "cvr", "cpa", "roas", "purchases", "add_to_cart_rate", "signups", "survey_intent_pct", "profit"];
type Crit = { metric: string; op: string; value: number };

function CritEditor({ label, list, set }: { label: string; list: Crit[]; set: (l: Crit[]) => void }) {
  return (
    <div>
      <div className="mb-1 text-sm font-medium">{label}</div>
      {list.map((c, i) => (
        <div key={i} className="mb-1 flex gap-1">
          <select className={inputCls} value={c.metric} onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, metric: e.target.value } : x)))}>{METRICS.map((m) => <option key={m}>{m}</option>)}</select>
          <select className={`${inputCls} w-20`} value={c.op} onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, op: e.target.value } : x)))}>{[">=", "<=", ">", "<"].map((o) => <option key={o}>{o}</option>)}</select>
          <input className={`${inputCls} w-24`} type="number" step="any" value={c.value} onChange={(e) => set(list.map((x, j) => (j === i ? { ...x, value: Number(e.target.value) } : x)))} />
          <button className="px-2 text-muted" onClick={() => set(list.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button className="text-xs text-accent" onClick={() => set([...list, { metric: "cpa", op: "<=", value: 20 }])}>+ add criterion</button>
    </div>
  );
}

export default function Experiments() {
  const exps = useApi<any[]>("/experiments");
  const cands = useApi<any[]>("/candidates?limit=500");
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({ candidate_id: "", type: "small_ad_test", name: "", hypothesis: "", budget_usd: 150, min_clicks: 300, min_spend: 100 });
  const [succ, setSucc] = useState<Crit[]>([{ metric: "purchases", op: ">=", value: 3 }, { metric: "cpa", op: "<=", value: 25 }]);
  const [fail, setFail] = useState<Crit[]>([{ metric: "ctr", op: "<", value: 0.008 }]);
  const [m, setM] = useState<any>({ experiment_id: "", channel: "meta", day: new Date().toISOString().slice(0, 10), impressions: 0, clicks: 0, add_to_carts: 0, purchases: 0, spend: 0, revenue: 0, cogs: 0, audience: "" });
  const [evals, setEvals] = useState<Record<string, any>>({});
  const [imp, setImp] = useState({ experiment_id: "", channel: "meta", csv: "" });
  const [impMsg, setImpMsg] = useState<string | null>(null);
  if (exps.loading) return <Loading />;
  const names = Object.fromEntries((cands.data || []).map((c) => [c.id, c.name]));
  const run = async (fn: () => Promise<unknown>) => { setErr(null); try { await fn(); await exps.reload(); } catch (e) { setErr((e as Error).message); } };

  return (
    <>
      <PageTitle sub="Success and failure criteria are fixed before the test starts. The platform never launches ads or spends money: you run the test and enter (or import) the results.">Validation experiments</PageTitle>
      <ErrorBox error={err || exps.error} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Experiments">
            {!exps.data?.length ? <Empty>No experiments yet.</Empty> : (
              <Table head={["Experiment", "Product", "Status", "Result", ""]}>
                {exps.data.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className="px-2 py-2"><b>{e.name}</b><div className="text-xs text-muted">{e.type} · budget {usd(e.budget_usd)}</div>
                      <div className="text-xs text-muted">✓ {e.success_criteria.map((c: Crit) => `${c.metric} ${c.op} ${c.value}`).join(", ") || "—"} · ✗ {e.failure_criteria.map((c: Crit) => `${c.metric} ${c.op} ${c.value}`).join(", ") || "—"}</div>
                      {evals[e.id] && <div className="mt-1 text-xs"><Badge>{evals[e.id].result}</Badge> {evals[e.id].why}</div>}</td>
                    <td className="px-2 py-2 text-xs">{names[e.candidate_id] || "—"}</td>
                    <td className="px-2 py-2"><Badge>{e.status}</Badge></td>
                    <td className="px-2 py-2"><Badge>{e.result}</Badge></td>
                    <td className="space-y-1 px-2 py-2">
                      {e.status === "draft" && <Button onClick={() => run(() => post(`/experiments/${e.id}/approve`))}>Approve criteria</Button>}
                      {e.status === "running" && <>
                        <Button variant="secondary" onClick={() => run(async () => { const r = await post(`/experiments/${e.id}/evaluate`); setEvals({ ...evals, [e.id]: r.evaluation }); })}>Evaluate</Button>
                        <Button variant="secondary" onClick={() => confirm("Close the experiment with the current data? The product status will follow the result.") && run(async () => { const r = await post(`/experiments/${e.id}/evaluate?close=true`); setEvals({ ...evals, [e.id]: r.evaluation }); })}>Close</Button>
                      </>}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <Card title="Enter campaign results (manual import)">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Field label="Experiment"><select className={inputCls} value={m.experiment_id} onChange={(e) => setM({ ...m, experiment_id: e.target.value })}><option value="">Select…</option>{exps.data?.filter((e) => e.status === "running").map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
              <Field label="Channel"><select className={inputCls} value={m.channel} onChange={(e) => setM({ ...m, channel: e.target.value })}>{["meta", "tiktok", "google", "other"].map((c) => <option key={c}>{c}</option>)}</select></Field>
              <Field label="Day"><input className={inputCls} type="date" value={m.day} onChange={(e) => setM({ ...m, day: e.target.value })} /></Field>
              <Field label="Audience"><input className={inputCls} value={m.audience} onChange={(e) => setM({ ...m, audience: e.target.value })} /></Field>
              {["impressions", "clicks", "add_to_carts", "purchases", "spend", "revenue", "cogs"].map((k) => (
                <Field key={k} label={k.replaceAll("_", " ")}><input className={inputCls} type="number" step="any" value={m[k]} onChange={(e) => setM({ ...m, [k]: Number(e.target.value) })} /></Field>
              ))}
            </div>
            <div className="mt-2"><Button disabled={!m.experiment_id} onClick={() => run(async () => {
              const e = exps.data!.find((x) => x.id === m.experiment_id)!;
              await post("/metrics", { ...m, candidate_id: e.candidate_id });
            })}>Save results</Button></div>
          </Card>
          <Card title="Import a CSV export (Meta, TikTok, Google Ads)">
            <p className="mb-2 text-xs text-muted">Daily breakdown export. Recognised columns include Reporting starts/Day/Date, Impressions, Link clicks/Clicks, Purchases/Conversions, Amount spent/Cost, conversion value, Ad set name. Nothing is saved if any row is invalid.</p>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Experiment"><select className={inputCls} value={imp.experiment_id} onChange={(e) => setImp({ ...imp, experiment_id: e.target.value })}><option value="">Select…</option>{exps.data?.filter((e) => e.status === "running").map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>
              <Field label="Channel"><select className={inputCls} value={imp.channel} onChange={(e) => setImp({ ...imp, channel: e.target.value })}>{["meta", "tiktok", "google", "other"].map((c) => <option key={c}>{c}</option>)}</select></Field>
            </div>
            <input className="my-2 block text-sm" type="file" accept=".csv,text/csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setImp({ ...imp, csv: await f.text() }); }} />
            {impMsg && <p className="mb-2 text-sm text-emerald-600">{impMsg}</p>}
            <Button disabled={!imp.experiment_id || !imp.csv} onClick={() => run(async () => {
              setImpMsg(null);
              const e = exps.data!.find((x) => x.id === imp.experiment_id)!;
              const r = await post("/metrics/import", { ...imp, candidate_id: e.candidate_id });
              setImpMsg(`Imported ${r.imported} rows.`);
            })}>Import</Button>
          </Card>
        </div>
        <Card title="Design a new experiment">
          <div className="space-y-2">
            <Field label="Product"><select className={inputCls} value={f.candidate_id} onChange={(e) => setF({ ...f, candidate_id: e.target.value })}><option value="">Select…</option>{cands.data?.filter((c) => c.status !== "REJECTED").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Type"><select className={inputCls} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
            <Field label="Name"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Hypothesis"><textarea className={inputCls} rows={2} value={f.hypothesis} onChange={(e) => setF({ ...f, hypothesis: e.target.value })} /></Field>
            <CritEditor label="Success criteria (all must be met)" list={succ} set={setSucc} />
            <CritEditor label="Failure criteria (any one fails)" list={fail} set={setFail} />
            <div className="grid grid-cols-3 gap-2">
              <Field label="Budget ($)"><input className={inputCls} type="number" value={f.budget_usd} onChange={(e) => setF({ ...f, budget_usd: Number(e.target.value) })} /></Field>
              <Field label="Min clicks"><input className={inputCls} type="number" value={f.min_clicks} onChange={(e) => setF({ ...f, min_clicks: Number(e.target.value) })} /></Field>
              <Field label="Min spend"><input className={inputCls} type="number" value={f.min_spend} onChange={(e) => setF({ ...f, min_spend: Number(e.target.value) })} /></Field>
            </div>
            <Note>Below the minimum sample a test is always "inconclusive".</Note>
            <Button disabled={!f.candidate_id || !f.name} onClick={() => run(() => post("/experiments", {
              candidate_id: f.candidate_id, type: f.type, name: f.name, hypothesis: f.hypothesis, budget_usd: f.budget_usd,
              success_criteria: succ, failure_criteria: fail, min_sample: { clicks: f.min_clicks, spend: f.min_spend },
            }))}>Create draft</Button>
          </div>
        </Card>
      </div>
    </>
  );
}
