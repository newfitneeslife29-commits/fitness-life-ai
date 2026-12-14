"use client";
import Link from "next/link";
import { use, useState } from "react";
import { useApi } from "@/lib/hooks";
import { dt, post, usd } from "@/lib/api";
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Note, PageTitle, Progress, Score, Table, inputCls } from "@/components/ui";

const ACTIVE = ["RUNNING", "QUEUED"];

export default function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [tab, setTab] = useState<"results" | "activity" | "problems" | "sources">("results");
  const [err, setErr] = useState<string | null>(null);
  const rep = useApi<any>(`/jobs/${id}/report`, { interval: 4000, poll: (d) => ACTIVE.includes(d.job.status) });
  const cands = useApi<any[]>(`/candidates?job_id=${id}`, { interval: 6000, poll: () => ACTIVE.includes(rep.data?.job.status) });
  const act = useApi<any>(tab === "activity" ? `/jobs/${id}/activity` : null, { interval: 4000, poll: () => ACTIVE.includes(rep.data?.job.status) });
  const probs = useApi<any[]>(tab === "problems" ? `/jobs/${id}/problems` : null);
  const srcs = useApi<any>(tab === "sources" ? `/jobs/${id}/sources?limit=200` : null);
  const [extra, setExtra] = useState({ add_usd: 1, add_requests: 200, add_minutes: 15 });
  const [compare, setCompare] = useState<string[]>([]);

  if (rep.loading) return <Loading />;
  if (!rep.data) return <ErrorBox error={rep.error} />;
  const { job, report } = rep.data;
  const action = async (a: string, body?: unknown) => {
    setErr(null);
    try { await post(`/jobs/${id}/${a}`, body); await rep.reload(); } catch (e) { setErr((e as Error).message); }
  };

  return (
    <>
      <PageTitle sub={<>Started {dt(job.started_at || job.created_at)} · depth {job.config.depth} · market {job.config.market}</>}
        actions={
          <div className="flex flex-wrap gap-2">
            {ACTIVE.includes(job.status) && <Button variant="secondary" onClick={() => action("pause")}>Pause</Button>}
            {["PAUSED", "WAITING_FOR_CREDENTIALS", "FAILED"].includes(job.status) && <Button onClick={() => action("resume")}>Resume</Button>}
            {!["COMPLETED", "CANCELLED"].includes(job.status) && <Button variant="danger" onClick={() => confirm("Cancel this job?") && action("cancel")}>Cancel</Button>}
            {compare.length >= 2 && <Link className="rounded-lg border border-line px-3 py-1.5 text-sm" href={`/compare?ids=${compare.join(",")}`}>Compare {compare.length}</Link>}
          </div>
        }>
        Research job <Badge>{job.status}</Badge>
      </PageTitle>
      <ErrorBox error={err || rep.error} />

      <div className="mb-4 grid gap-3 md:grid-cols-4">
        <Card className="md:col-span-2"><div className="mb-2 flex justify-between text-sm"><span>{job.phase}</span><span>{Math.round(job.progress * 100)}%</span></div><Progress value={job.progress} />
          {job.status_reason && <p className="mt-2 text-sm text-muted">{job.status_reason}</p>}
          {job.error && <p className="mt-2 text-sm text-rose-600">{job.error}</p>}
        </Card>
        <Card><div className="text-xs uppercase text-muted">Spend</div><div className="text-xl font-bold">{usd(job.spent_usd, 3)} <span className="text-sm font-normal text-muted">/ {usd(job.budget_usd)}</span></div></Card>
        <Card><div className="text-xs uppercase text-muted">API requests</div><div className="text-xl font-bold">{job.requests_made} <span className="text-sm font-normal text-muted">/ {job.max_requests}</span></div></Card>
      </div>

      {job.status === "WAITING_FOR_APPROVAL" && (
        <Card title="Approval needed" className="mb-4 border-amber-500/50">
          <p className="mb-3 text-sm">The job stopped before exceeding a limit. Approving raises the limits for this job only (recorded in the audit log).</p>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Add budget ($)"><input className={inputCls} type="number" value={extra.add_usd} onChange={(e) => setExtra({ ...extra, add_usd: Number(e.target.value) })} /></Field>
            <Field label="Add requests"><input className={inputCls} type="number" value={extra.add_requests} onChange={(e) => setExtra({ ...extra, add_requests: Number(e.target.value) })} /></Field>
            <Field label="Add minutes"><input className={inputCls} type="number" value={extra.add_minutes} onChange={(e) => setExtra({ ...extra, add_minutes: Number(e.target.value) })} /></Field>
          </div>
          <div className="mt-3"><Button onClick={() => action("approve-budget", extra)}>Approve and continue</Button></div>
        </Card>
      )}

      <div className="mb-4 flex gap-1 border-b border-line">
        {(["results", "activity", "problems", "sources"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm capitalize ${tab === t ? "border-b-2 border-accent font-medium" : "text-muted"}`}>{t}</button>
        ))}
      </div>

      {tab === "results" && (
        <div className="space-y-4">
          {report && (
            <Card title="Executive summary">
              <p className="mb-3">{report.executive_summary}</p>
              <div className="grid gap-2 text-sm md:grid-cols-4">
                <div>Documents: <b>{report.counts?.documents}</b></div>
                <div>Evidence items: <b>{report.counts?.evidence}</b></div>
                <div>Candidates: <b>{report.counts?.candidates}</b></div>
                <div>Incomplete tasks: <b>{report.counts?.incomplete_tasks}</b></div>
              </div>
              {report.counts?.problems_by_level && (
                <p className="mt-2 text-sm text-muted">Problems by level: {Object.entries(report.counts.problems_by_level).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
              )}
              {report.limitations?.length > 0 && (
                <div className="mt-3"><Note><b>Limitations:</b><ul className="ml-4 list-disc">{report.limitations.map((l: string, i: number) => <li key={i}>{l}</li>)}</ul></Note></div>
              )}
            </Card>
          )}
          <Card title="Candidates">
            {!cands.data?.length ? <Empty>{ACTIVE.includes(job.status) ? "Candidates appear here as agents find them…" : "No candidates were generated. See the activity and limitations."}</Empty> : (
              <Table head={["", "Product", "Status", "Score", "Coverage", "Confidence", "Competition", "Why"]}>
                {cands.data.map((c) => (
                  <tr key={c.id} className="align-top hover:bg-subtle">
                    <td className="px-2 py-2"><input type="checkbox" checked={compare.includes(c.id)} onChange={(e) => setCompare(e.target.checked ? [...compare, c.id].slice(0, 6) : compare.filter((x) => x !== c.id))} /></td>
                    <td className="px-2 py-2"><Link className="font-medium text-accent" href={`/candidates/${c.id}`}>{c.name}</Link><div className="text-xs text-muted">{c.category} · {c.origin}</div></td>
                    <td className="px-2 py-2"><Badge>{c.status}</Badge></td>
                    <td className="px-2 py-2"><Score value={c.overall_score} /></td>
                    <td className="px-2 py-2">{Math.round(c.evidence_coverage * 100)}%</td>
                    <td className="px-2 py-2">{c.confidence}</td>
                    <td className="px-2 py-2">{c.competition_level.replaceAll("_", " ")}</td>
                    <td className="max-w-md px-2 py-2 text-xs text-muted">{c.status_reason}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          {report?.sources_used && (
            <Card title="Sources">
              <div className="text-sm">Used: {Object.entries(report.sources_used).map(([k, v]) => `${k} (${v})`).join(", ") || "none"}</div>
              {report.sources_skipped?.length > 0 && <div className="mt-1 text-sm text-muted">Skipped: {report.sources_skipped.join("; ")}</div>}
              <div className="mt-1 text-xs text-muted">Not accessible legitimately: {report.sources_not_accessible?.join(", ")}</div>
            </Card>
          )}
        </div>
      )}

      {tab === "activity" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Agent tasks">
            {act.data?.tasks?.map((t: any, i: number) => (
              <div key={i} className="flex justify-between border-b border-line py-1 text-sm"><span>{t.agent}</span><span><Badge tone={t.status === "done" ? "completed" : t.status === "failed" ? "failed" : undefined}>{t.status}</Badge> × {t.count}</span></div>
            ))}
          </Card>
          <Card title="Live log" className="lg:col-span-2">
            <div className="max-h-[60vh] space-y-1 overflow-y-auto font-mono text-xs">
              {act.data?.activity?.map((a: any, i: number) => (
                <div key={i} className={a.level === "error" ? "text-rose-600" : a.level === "warning" ? "text-amber-600" : ""}>
                  <span className="text-muted">{a.t?.slice(11, 19)}</span> <b>{a.agent}</b> {a.msg}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === "problems" && (
        <Card title="Consumer problems found">
          {!probs.data?.length ? <Empty>No problems extracted yet.</Empty> : (
            <Table head={["Problem", "Level", "Mentions", "Sources", "Rationale"]}>
              {probs.data.map((p: any) => (
                <tr key={p.id} className="align-top"><td className="px-2 py-2">{p.statement}</td><td className="px-2 py-2"><Badge>{p.level}</Badge></td>
                  <td className="px-2 py-2">{p.mention_count}</td><td className="px-2 py-2">{p.distinct_sources}</td><td className="px-2 py-2 text-xs text-muted">{p.rationale}</td></tr>
              ))}
            </Table>
          )}
        </Card>
      )}

      {tab === "sources" && (
        <Card title="Documents collected (external, untrusted content)">
          {!srcs.data?.items?.length && !Array.isArray(srcs.data) ? <Empty>No documents.</Empty> : (
            <Table head={["Title", "Source", "Published"]}>
              {(srcs.data.items || srcs.data).map((s: any) => (
                <tr key={s.id}><td className="px-2 py-2"><a className="text-accent" href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title || s.url}</a></td>
                  <td className="px-2 py-2 text-xs">{s.source_type}</td><td className="px-2 py-2 text-xs text-muted">{dt(s.published_at)}</td></tr>
              ))}
            </Table>
          )}
        </Card>
      )}
    </>
  );
}
