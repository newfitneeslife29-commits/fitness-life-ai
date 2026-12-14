"use client";
import Link from "next/link";
import { use, useState } from "react";
import { useApi } from "@/lib/hooks";
import { del, dt, patch, post, usd } from "@/lib/api";
import { FinanceCalculator } from "@/components/finance";
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Note, PageTitle, Score, Table, inputCls } from "@/components/ui";

const TABS = ["overview", "evidence", "suppliers", "profitability", "risk", "experiments", "decisions"] as const;

export default function CandidatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: c, error, loading, reload } = useApi<any>(`/candidates/${id}`);
  const [tab, setTab] = useState<(typeof TABS)[number]>("overview");
  const [err, setErr] = useState<string | null>(null);
  const [rationale, setRationale] = useState("");
  const [offer, setOffer] = useState<any>({ supplier_name: "", platform: "aliexpress", product_url: "", unit_cost: "", shipping_cost: "", shipping_days_min: "", shipping_days_max: "", moq: "", verified: false, risk_notes: "" });

  if (loading) return <Loading />;
  if (!c) return <ErrorBox error={error} />;
  const run = async (fn: () => Promise<unknown>) => { setErr(null); try { await fn(); await reload(); } catch (e) { setErr((e as Error).message); } };
  const decide = (decision: string) => run(() => post(`/candidates/${id}/decision`, { decision, rationale }));
  const addOffer = () => run(async () => {
    const body = Object.fromEntries(Object.entries(offer).filter(([, v]) => v !== "").map(([k, v]) => [k, ["unit_cost", "shipping_cost"].includes(k) ? Number(v) : ["shipping_days_min", "shipping_days_max", "moq"].includes(k) ? parseInt(String(v)) : v]));
    await post(`/candidates/${id}/offers`, body);
    setOffer({ ...offer, supplier_name: "", product_url: "", unit_cost: "", shipping_cost: "" });
  });
  const createExperiment = () => run(async () => {
    const ne = c.next_experiment || {};
    await post("/experiments", { candidate_id: id, type: ne.type || "small_ad_test", name: ne.name || `Test ${c.name}`, hypothesis: ne.hypothesis || "",
      success_criteria: ne.success_criteria || [], failure_criteria: ne.failure_criteria || [], min_sample: ne.min_sample || { clicks: 300, spend: 100 }, budget_usd: ne.estimated_cost_usd || 0 });
  });

  return (
    <>
      <PageTitle sub={<>{c.category} · origin: {c.origin} · <Link className="text-accent" href={`/jobs/${c.job_id}`}>research job</Link></>}
        actions={<div className="flex gap-2">
          <Button variant="ghost" onClick={() => run(() => patch(`/candidates/${id}`, { favorite: !c.favorite }))}>{c.favorite ? "★ Favorite" : "☆ Favorite"}</Button>
          <a className="rounded-lg border border-line px-3 py-1.5 text-sm" href={`/api/candidates/${id}/report.pdf`}>Report PDF</a>
          <a className="rounded-lg border border-line px-3 py-1.5 text-sm" href={`/api/candidates/${id}/report`} target="_blank" rel="noreferrer">JSON</a>
          <Link className="rounded-lg border border-line px-3 py-1.5 text-sm" href={`/creative?candidate=${id}`}>Creative Studio</Link>
        </div>}>
        {c.name} <Badge>{c.status}</Badge>
      </PageTitle>
      <ErrorBox error={err} />

      <div className="mb-4 grid gap-3 md:grid-cols-4">
        <Card><div className="text-xs uppercase text-muted">Overall score</div><div className="text-2xl"><Score value={c.overall_score} /> <span className="text-sm text-muted">/10</span></div></Card>
        <Card><div className="text-xs uppercase text-muted">Evidence coverage</div><div className="text-2xl font-bold">{Math.round(c.evidence_coverage * 100)}%</div><div className="text-xs text-muted">confidence: {c.confidence}</div></Card>
        <Card><div className="text-xs uppercase text-muted">Competition</div><div className="text-lg font-semibold">{c.competition_level.replaceAll("_", " ")}</div></Card>
        <Card><div className="text-xs uppercase text-muted">Finance (assumptions)</div><div className="text-sm font-semibold">{c.finance?.verdict?.replaceAll("_", " ") ?? "—"}</div>
          {c.finance && <div className="text-xs text-muted">net/order {usd(c.finance.net_profit_per_order)} · max CPA {usd(c.finance.max_cpa)}</div>}</Card>
      </div>
      <Note>{c.status_reason}</Note>

      <div className="my-4 flex flex-wrap gap-1 border-b border-line">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm capitalize ${tab === t ? "border-b-2 border-accent font-medium" : "text-muted"}`}>{t}</button>)}
      </div>

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {c.problem && (
              <Card title="Consumer problem">
                <p className="mb-1">{c.problem.statement}</p>
                <p className="text-sm text-muted"><Badge>{c.problem.level}</Badge> · {c.problem.mention_count} mentions · {c.problem.distinct_sources} sources — {c.problem.rationale}</p>
              </Card>
            )}
            <Card title="Solution hypothesis"><p className="text-sm">{c.solution_hypothesis || c.description || "—"}</p>{c.differentiation && <p className="mt-2 text-sm"><b>Differentiation:</b> {c.differentiation}</p>}</Card>
            <Card title="Score by dimension (n/e = not evaluable, counts as 0)">
              <Table head={["Dimension", "Score", "Confidence", "Rationale", "Missing"]}>
                {c.evaluations.map((e: any) => (
                  <tr key={e.dimension} className="align-top">
                    <td className="px-2 py-2" title={e.meaning}>{e.dimension.replaceAll("_", " ")}</td>
                    <td className="px-2 py-2"><Score value={e.score} /></td>
                    <td className="px-2 py-2 text-xs">{e.confidence}</td>
                    <td className="px-2 py-2 text-xs">{e.rationale}<div className="text-muted">method: {e.method}</div></td>
                    <td className="px-2 py-2 text-xs text-muted">{e.missing_info?.join("; ")}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          </div>
          <div className="space-y-4">
            <Card title="Next experiment">
              {c.next_experiment ? (<>
                <p className="font-medium">{c.next_experiment.name}</p>
                <p className="text-sm text-muted">{c.next_experiment.hypothesis}</p>
                {c.next_experiment.steps && <ol className="ml-4 mt-2 list-decimal text-sm">{c.next_experiment.steps.map((s: string) => <li key={s}>{s}</li>)}</ol>}
                <p className="mt-2 text-xs text-muted">{c.next_experiment.note}</p>
                <div className="mt-2"><Button variant="secondary" onClick={createExperiment}>Create as draft experiment</Button></div>
              </>) : <Empty>None</Empty>}
            </Card>
            <Card title="Missing information"><ul className="ml-4 list-disc text-sm">{c.missing_info?.map((m: string) => <li key={m}>{m}</li>)}</ul></Card>
            <Card title="Demand signals">
              {c.demand && Object.keys(c.demand).length ? <pre className="text-xs">{JSON.stringify(c.demand, null, 2)}</pre> : <p className="text-sm text-muted">No demand metric could be obtained (sources unavailable or rate-limited). This is unknown, not low.</p>}
            </Card>
          </div>
        </div>
      )}

      {tab === "evidence" && (
        <Card title={`Evidence (${c.evidence.length}) — external content, quoted as found`}>
          {!c.evidence.length ? <Empty>No evidence linked to this candidate.</Empty> : (
            <Table head={["Signal", "Stage", "Excerpt", "Metric", "Reliability"]}>
              {c.evidence.map((e: any) => (
                <tr key={e.id} className="align-top">
                  <td className="px-2 py-2 text-xs">{e.kind}</td><td className="px-2 py-2 text-xs">{e.stage}</td>
                  <td className="px-2 py-2 text-xs">{e.url ? <a className="text-accent" href={e.url} target="_blank" rel="noopener noreferrer nofollow">{e.excerpt}</a> : e.excerpt}</td>
                  <td className="px-2 py-2 text-xs">{e.metric_name ? `${e.metric_name}: ${e.metric_value}` : ""}</td>
                  <td className="px-2 py-2 text-xs">{e.reliability} · {e.extracted_by}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {tab === "suppliers" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Supplier offers" className="lg:col-span-2">
            {!c.offers.length ? <Empty>No supplier offers. Connect AliExpress / CJ in Integrations, or add a quote you obtained.</Empty> : (
              <Table head={["Supplier", "Unit", "Shipping", "Days", "MOQ", "Verified", ""]}>
                {c.offers.map((o: any) => (
                  <tr key={o.id}>
                    <td className="px-2 py-2">{o.product_url ? <a className="text-accent" href={o.product_url} target="_blank" rel="noopener noreferrer nofollow">{o.supplier || o.title}</a> : o.supplier}<div className="text-xs text-muted">{o.platform} · {o.source}</div></td>
                    <td className="px-2 py-2">{usd(o.unit_cost)}</td><td className="px-2 py-2">{usd(o.shipping_cost)}</td>
                    <td className="px-2 py-2">{o.shipping_days_min ?? "?"}–{o.shipping_days_max ?? "?"}</td><td className="px-2 py-2">{o.moq ?? "—"}</td>
                    <td className="px-2 py-2">{o.verified ? <Badge tone="completed">verified</Badge> : <Badge tone="inconclusive">unverified</Badge>}</td>
                    <td className="px-2 py-2"><Button variant="ghost" onClick={() => run(() => del(`/candidates/${id}/offers/${o.id}`))}>✕</Button></td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <Card title="Add an offer you obtained">
            <div className="space-y-2">
              <Field label="Supplier name"><input className={inputCls} value={offer.supplier_name} onChange={(e) => setOffer({ ...offer, supplier_name: e.target.value })} /></Field>
              <Field label="Platform"><select className={inputCls} value={offer.platform} onChange={(e) => setOffer({ ...offer, platform: e.target.value })}>{["aliexpress", "cjdropshipping", "alibaba", "1688", "us_warehouse", "manual"].map((p) => <option key={p}>{p}</option>)}</select></Field>
              <Field label="Product URL"><input className={inputCls} value={offer.product_url} onChange={(e) => setOffer({ ...offer, product_url: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Unit cost ($)"><input className={inputCls} type="number" value={offer.unit_cost} onChange={(e) => setOffer({ ...offer, unit_cost: e.target.value })} /></Field>
                <Field label="Shipping ($)"><input className={inputCls} type="number" value={offer.shipping_cost} onChange={(e) => setOffer({ ...offer, shipping_cost: e.target.value })} /></Field>
                <Field label="Days min"><input className={inputCls} type="number" value={offer.shipping_days_min} onChange={(e) => setOffer({ ...offer, shipping_days_min: e.target.value })} /></Field>
                <Field label="Days max"><input className={inputCls} type="number" value={offer.shipping_days_max} onChange={(e) => setOffer({ ...offer, shipping_days_max: e.target.value })} /></Field>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={offer.verified} onChange={(e) => setOffer({ ...offer, verified: e.target.checked })} /> I verified this (written quote / sample)</label>
              <Button onClick={addOffer} disabled={!offer.supplier_name || offer.unit_cost === ""}>Add offer</Button>
            </div>
          </Card>
        </div>
      )}

      {tab === "profitability" && <FinanceCalculator candidateId={id} initial={c.calculations?.[0]?.inputs || { sale_price: c.finance?.price, unit_cost: c.finance?.unit_cost }} />}

      {tab === "risk" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={`Devil's advocate (${c.critique?.method ?? "—"})`}>
            {c.critique?.fatal && <Note>A fatal objection was found.</Note>}
            <ul className="mt-2 space-y-2 text-sm">{c.critique?.reasons?.map((r: any, i: number) => <li key={i}><Badge tone={r.severity === "fatal" ? "failure" : r.severity === "major" ? "inconclusive" : undefined}>{r.severity}</Badge> {r.reason}</li>)}</ul>
          </Card>
          <Card title={`Risk: ${c.risk?.level ?? "—"}`}>
            <p className="mb-2 text-xs text-muted">{c.risk?.note}</p>
            <ul className="space-y-1 text-sm">{c.risk?.flags?.map((f: any) => <li key={f.id}><Badge tone={f.severity === "high" ? "failure" : "inconclusive"}>{f.severity}</Badge> {f.type}: {f.note || f.id}</li>)}</ul>
            {c.risk?.recalls?.length > 0 && (<><h3 className="mt-3 text-sm font-semibold">Related recalls (product family)</h3>
              <ul className="text-xs">{c.risk.recalls.map((r: any) => <li key={r.url}><a className="text-accent" href={r.url} target="_blank" rel="noopener noreferrer">{r.date} — {r.title}</a></li>)}</ul></>)}
          </Card>
          <Card title="Competition" className="lg:col-span-2"><pre className="text-xs">{JSON.stringify(c.competition, null, 2)}</pre></Card>
        </div>
      )}

      {tab === "experiments" && (
        <Card title="Experiments" actions={<Link className="text-sm text-accent" href="/experiments">Manage →</Link>}>
          {!c.experiments.length ? <Empty>No experiments yet. A product can only become VALIDATED through a market experiment that meets its pre-set criteria.</Empty> : (
            <Table head={["Name", "Type", "Status", "Result"]}>
              {c.experiments.map((x: any) => <tr key={x.id}><td className="px-2 py-2">{x.name}</td><td className="px-2 py-2">{x.type}</td><td className="px-2 py-2"><Badge>{x.status}</Badge></td><td className="px-2 py-2"><Badge>{x.result}</Badge></td></tr>)}
            </Table>
          )}
        </Card>
      )}

      {tab === "decisions" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Make a decision">
            <Field label="Rationale"><textarea className={inputCls} rows={3} value={rationale} onChange={(e) => setRationale(e.target.value)} /></Field>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button onClick={() => decide("test")}>Move to testing</Button>
              <Button variant="secondary" onClick={() => decide("hold")}>Hold (inconclusive)</Button>
              <Button variant="secondary" onClick={() => decide("reconsider")}>Reconsider</Button>
              <Button variant="danger" onClick={() => decide("reject")}>Reject</Button>
            </div>
            <p className="mt-2 text-xs text-muted">VALIDATED and SCALABLE can only be reached through experiment results with real data.</p>
          </Card>
          <Card title="History">
            {!c.decisions.length ? <Empty>No decisions yet.</Empty> : (
              <ul className="space-y-2 text-sm">{c.decisions.map((d: any, i: number) => <li key={i}><b>{d.decision}</b>: {d.from} → {d.to} <span className="text-xs text-muted">{dt(d.at)}</span><div className="text-xs text-muted">{d.rationale}</div></li>)}</ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
