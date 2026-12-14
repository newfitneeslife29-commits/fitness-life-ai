"use client";
import Link from "next/link";
import { useApi } from "@/lib/hooks";
import { dt, usd } from "@/lib/api";
import { ConnectYourKeys } from "@/components/byok";
import { Badge, Card, Empty, ErrorBox, Loading, PageTitle, Progress, Score, Stat, Table } from "@/components/ui";

export default function Dashboard() {
  const { data, error, loading } = useApi<any>("/dashboard", { interval: 5000, poll: (d) => (d.jobs?.RUNNING || 0) + (d.jobs?.QUEUED || 0) > 0 });
  if (loading) return <Loading />;
  if (error || !data) return <ErrorBox error={error} />;
  const c = data.candidates || {};
  return (
    <>
      <PageTitle sub="Opportunities are hypotheses until a real market test validates them."
        actions={<Link href="/research/new" className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white">＋ New research</Link>}>
        Dashboard
      </PageTitle>
      <div className="mb-4"><ConnectYourKeys /></div>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        <Stat label="Running jobs" value={(data.jobs.RUNNING || 0) + (data.jobs.QUEUED || 0)} href="/projects" />
        <Stat label="Promising" value={c.PROMISING || 0} href="/candidates?status=PROMISING" />
        <Stat label="Inconclusive" value={c.INCONCLUSIVE || 0} href="/candidates?status=INCONCLUSIVE" />
        <Stat label="Validated" value={(c.VALIDATED || 0) + (c.SCALABLE || 0)} href="/candidates?status=VALIDATED" />
        <Stat label="Rejected" value={c.REJECTED || 0} href="/candidates?status=REJECTED" />
        <Stat label="Spend (30 d)" value={usd(data.usage?.total_cost_usd)} href="/usage" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Top opportunities">
          {data.top.length === 0 ? <Empty>No promising candidates yet. Negative results are valid results: review rejected and inconclusive products.</Empty> : (
            <Table head={["Product", "Status", "Score", "Evidence coverage"]}>
              {data.top.map((t: any) => (
                <tr key={t.id}>
                  <td className="px-2 py-2"><Link className="text-accent" href={`/candidates/${t.id}`}>{t.name}</Link></td>
                  <td className="px-2 py-2"><Badge>{t.status}</Badge></td>
                  <td className="px-2 py-2"><Score value={t.score} /></td>
                  <td className="px-2 py-2">{Math.round((t.coverage || 0) * 100)}%</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card title="Recent research jobs">
          {data.recent_jobs.length === 0 ? <Empty>No research yet. <Link className="text-accent" href="/research/new">Start one</Link>.</Empty> : (
            <ul className="space-y-3">
              {data.recent_jobs.map((j: any) => (
                <li key={j.id}>
                  <Link href={`/jobs/${j.id}`} className="block rounded-lg p-2 hover:bg-subtle">
                    <div className="mb-1 flex items-center justify-between text-sm"><Badge>{j.status}</Badge><span className="text-xs text-muted">{dt(j.created_at)}</span></div>
                    <Progress value={j.progress} />
                    <div className="mt-1 text-xs text-muted">{j.phase}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
