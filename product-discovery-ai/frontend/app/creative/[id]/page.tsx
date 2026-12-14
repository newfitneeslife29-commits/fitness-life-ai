"use client";
import { use, useState } from "react";
import { useApi } from "@/lib/hooks";
import { del, dt, patch, post, put, usd } from "@/lib/api";
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Note, PageTitle, inputCls } from "@/components/ui";

const PENDING = ["queued", "in_progress"];

export default function CreativeProject({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const p = useApi<any>(`/creative/projects/${id}`, { interval: 8000, poll: (d) => d.assets?.some((a: any) => PENDING.includes(a.status)) });
  const angles = useApi<Record<string, string>>("/creative/angles");
  const models = useApi<any>("/creative/video/models");
  const [gen, setGen] = useState({ count: 10, angles: [] as string[], audiences: "", use_llm: true });
  const [facts, setFacts] = useState<string | null>(null);
  const [video, setVideo] = useState<Record<string, { image_url: string; duration: number }>>({});
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  if (p.loading) return <Loading />;
  if (!p.data) return <ErrorBox error={p.error} />;
  const run = async (fn: () => Promise<unknown>) => { setErr(null); try { await fn(); await p.reload(); } catch (e) { setErr((e as Error).message); } };
  const concepts = p.data.concepts.filter((c: any) => !filter || c.angle === filter);

  return (
    <>
      <PageTitle sub={<>Product: {p.data.candidate?.name}. All concepts are hypotheses until real ad data exists.</>}
        actions={<a className="rounded-lg border border-line px-3 py-1.5 text-sm" href={`/api/creative/projects/${id}/export`}>Export CSV</a>}>
        {p.data.name}
      </PageTitle>
      <ErrorBox error={err} />
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card title="Generate concepts">
          <div className="grid grid-cols-2 gap-2">
            <Field label="How many"><input className={inputCls} type="number" min={1} max={40} value={gen.count} onChange={(e) => setGen({ ...gen, count: Number(e.target.value) })} /></Field>
            <Field label="Audiences (comma separated)"><input className={inputCls} value={gen.audiences} onChange={(e) => setGen({ ...gen, audiences: e.target.value })} /></Field>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {Object.entries(angles.data || {}).map(([k, v]) => (
              <button key={k} title={v} onClick={() => setGen({ ...gen, angles: gen.angles.includes(k) ? gen.angles.filter((x) => x !== k) : [...gen.angles, k] })}
                className={`rounded-full border px-2 py-0.5 text-xs ${gen.angles.includes(k) ? "border-accent bg-accent/10 text-accent" : "border-line"}`}>{k.replaceAll("_", " ")}</button>
            ))}
          </div>
          <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={gen.use_llm} onChange={(e) => setGen({ ...gen, use_llm: e.target.checked })} /> Use Claude if connected (otherwise labelled templates)</label>
          <div className="mt-2"><Button onClick={() => run(() => post(`/creative/projects/${id}/concepts`, { ...gen, audiences: gen.audiences.split(",").map((s) => s.trim()).filter(Boolean) }))}>Generate</Button></div>
        </Card>
        <Card title="Verified product facts" actions={<Button variant="ghost" onClick={() => setFacts(JSON.stringify(p.data.product_facts || {}, null, 2))}>Edit</Button>}>
          <p className="mb-2 text-xs text-muted">Only claims listed under "substantiated_claims" may appear in ads. Add real product image URLs for video generation.</p>
          {facts === null ? <pre className="text-xs">{JSON.stringify(p.data.product_facts || {}, null, 2)}</pre> : (<>
            <textarea className={`${inputCls} font-mono`} rows={8} value={facts} onChange={(e) => setFacts(e.target.value)} />
            <div className="mt-2"><Button onClick={() => run(async () => { await put(`/creative/projects/${id}/facts`, JSON.parse(facts)); setFacts(null); })}>Save facts</Button></div>
          </>)}
        </Card>
      </div>

      <Card title={`Videos (${p.data.assets.length})`} className="mb-4">
        {!p.data.assets.length ? <Empty>No videos. Request one from a concept below: you will see the cost estimate before anything is generated.</Empty> : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {p.data.assets.map((a: any) => (
              <div key={a.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="mb-2 flex items-center justify-between"><Badge tone={a.status === "completed" ? "completed" : ["failed", "nsfw", "canceled"].includes(a.status) ? "failed" : undefined}>{a.status}</Badge><span className="text-xs text-muted">{dt(a.created_at)}</span></div>
                {a.status === "completed" && (a.has_file || a.output_url) && <video className="mb-2 w-full rounded" controls src={a.has_file ? `/api/creative/videos/${a.id}/download` : a.output_url} />}
                <div className="text-xs text-muted">{a.model} · est. {usd(a.estimated_cost_usd)}</div>
                {a.error && <div className="text-xs text-rose-600">{a.error}</div>}
                <div className="mt-2 flex flex-wrap gap-1">
                  {a.status === "awaiting_approval" && <Button onClick={() => confirm(`Generate this video? Estimated cost ${usd(a.estimated_cost_usd)} will be charged to your Higgsfield account.`) && run(() => post(`/creative/videos/${a.id}/approve`))}>Approve & generate ({usd(a.estimated_cost_usd)})</Button>}
                  {PENDING.includes(a.status) && <Button variant="secondary" onClick={() => run(() => post(`/creative/videos/${a.id}/refresh`))}>Refresh</Button>}
                  {["awaiting_approval", "queued"].includes(a.status) && <Button variant="ghost" onClick={() => run(() => post(`/creative/videos/${a.id}/cancel`))}>Cancel</Button>}
                  {["completed", "failed"].includes(a.status) && <Button variant="ghost" onClick={() => run(() => post(`/creative/videos/${a.id}/regenerate`))}>New variant</Button>}
                  <Button variant="ghost" onClick={() => run(() => patch(`/creative/videos/${a.id}`, { favorite: !a.favorite }))}>{a.favorite ? "★" : "☆"}</Button>
                  {a.has_file && <a className="px-2 py-1.5 text-xs text-accent" href={`/api/creative/videos/${a.id}/download`}>Download</a>}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title={`Concepts (${p.data.concepts.length})`} actions={
        <select className={`${inputCls} w-48`} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All angles</option>{Object.keys(angles.data || {}).map((k) => <option key={k} value={k}>{k}</option>)}
        </select>}>
        {!concepts.length ? <Empty>No concepts yet.</Empty> : (
          <div className="grid gap-3 lg:grid-cols-2">
            {concepts.map((c: any) => (
              <div key={c.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="mb-1 flex flex-wrap items-center gap-1"><Badge>{c.angle}</Badge><Badge tone={c.status === "approved" ? "completed" : undefined}>{c.status}</Badge><span className="text-xs text-muted">{c.generated_by} · {c.prediction_label} · v{c.version}</span></div>
                <h3 className="font-semibold">{c.title}</h3>
                <p className="mt-1"><b>Hook:</b> {c.hook}</p>
                <p className="text-xs text-muted">Audience: {c.audience} · {c.value_proposition}</p>
                <details className="mt-1"><summary className="cursor-pointer text-xs text-accent">Scripts & visual prompt</summary>
                  <pre className="mt-1 text-xs">{c.script_short}</pre><pre className="mt-1 text-xs">{c.script_long}</pre><pre className="mt-1 text-xs text-muted">{c.visual_prompt}</pre></details>
                {c.compliance_flags?.length > 0 && <div className="mt-2"><Note><b>Compliance:</b> {c.compliance_flags.map((f: any) => `${f.issue} ("${f.match}")`).join("; ")}</Note></div>}
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button variant="secondary" disabled={c.compliance_flags?.length > 0} onClick={() => run(() => patch(`/creative/concepts/${c.id}`, { status: "approved" }))}>Approve</Button>
                  <Button variant="ghost" onClick={() => run(() => patch(`/creative/concepts/${c.id}`, { favorite: !c.favorite }))}>{c.favorite ? "★" : "☆"}</Button>
                  <Button variant="ghost" onClick={() => run(() => del(`/creative/concepts/${c.id}`))}>Delete</Button>
                </div>
                {models.data?.configured && (
                  <div className="mt-2 flex flex-wrap items-end gap-1 border-t border-line pt-2">
                    <input className={`${inputCls} flex-1`} placeholder="https:// real product image URL" value={video[c.id]?.image_url || ""} onChange={(e) => setVideo({ ...video, [c.id]: { duration: video[c.id]?.duration ?? 6, image_url: e.target.value } })} />
                    <select className={`${inputCls} w-20`} value={video[c.id]?.duration || 6} onChange={(e) => setVideo({ ...video, [c.id]: { image_url: video[c.id]?.image_url ?? "", duration: Number(e.target.value) } })}><option>6</option><option>10</option></select>
                    <Button variant="secondary" disabled={!video[c.id]?.image_url} onClick={() => run(() => post(`/creative/projects/${id}/videos`, { concept_id: c.id, ...video[c.id] }))}>Get video estimate</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
