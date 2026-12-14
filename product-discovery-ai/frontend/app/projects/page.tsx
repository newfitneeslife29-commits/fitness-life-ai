"use client";
import Link from "next/link";
import { useApi } from "@/lib/hooks";
import { dt, usd } from "@/lib/api";
import { Badge, Card, Empty, ErrorBox, Loading, PageTitle, Progress, Table } from "@/components/ui";

export default function History() {
  const projects = useApi<any[]>("/projects");
  const jobs = useApi<any[]>("/jobs?limit=200", { interval: 5000, poll: (d) => d.some((j) => ["RUNNING", "QUEUED"].includes(j.status)) });
  if (projects.loading || jobs.loading) return <Loading />;
  const names = Object.fromEntries((projects.data || []).map((p) => [p.id, p.name]));
  return (
    <>
      <PageTitle sub="Every research run, its status, spend and result."
        actions={<Link href="/research/new" className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white">＋ New research</Link>}>
        Research history
      </PageTitle>
      <ErrorBox error={projects.error || jobs.error} />
      <Card>
        {!jobs.data?.length ? <Empty>No research jobs yet.</Empty> : (
          <Table head={["Project", "Status", "Progress", "Candidates", "Spend", "Requests", "Created"]}>
            {jobs.data.map((j) => (
              <tr key={j.id} className="hover:bg-subtle">
                <td className="px-2 py-2"><Link className="text-accent" href={`/jobs/${j.id}`}>{names[j.project_id] || "—"}</Link></td>
                <td className="px-2 py-2"><Badge>{j.status}</Badge></td>
                <td className="w-40 px-2 py-2"><Progress value={j.progress} /><span className="text-xs text-muted">{j.phase}</span></td>
                <td className="px-2 py-2">{j.summary?.counts?.candidates ?? "—"}</td>
                <td className="px-2 py-2">{usd(j.spent_usd, 3)} / {usd(j.budget_usd)}</td>
                <td className="px-2 py-2">{j.requests_made} / {j.max_requests}</td>
                <td className="px-2 py-2 text-xs text-muted">{dt(j.created_at)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
