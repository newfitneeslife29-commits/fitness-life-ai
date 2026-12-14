"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useApi } from "@/lib/hooks";
import { Badge, Card, Empty, ErrorBox, Loading, PageTitle, Score } from "@/components/ui";

function Compare() {
  const ids = useSearchParams().get("ids") || "";
  const cmp = useApi<any[]>(ids ? `/candidates/compare?ids=${encodeURIComponent(ids)}` : null);
  if (!ids) return <><PageTitle>Compare products</PageTitle><Empty>Select 2–6 candidates on a research job page (checkboxes) to compare them side by side.</Empty></>;
  if (cmp.loading) return <Loading />;
  if (!cmp.data) return <ErrorBox error={cmp.error} />;
  const dims = Array.from(new Set(cmp.data.flatMap((c) => Object.keys(c.scores || {}))));
  return (
    <>
      <PageTitle sub="n/e = not evaluable with the available evidence (counts as 0 in the overall score).">Compare products</PageTitle>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line"><th className="p-2 text-left text-xs uppercase text-muted">Dimension</th>
              {cmp.data.map((c) => <th key={c.id} className="p-2 text-left"><Link className="text-accent" href={`/candidates/${c.id}`}>{c.name}</Link></th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              <tr><td className="p-2 text-muted">Status</td>{cmp.data.map((c) => <td key={c.id} className="p-2"><Badge>{c.status}</Badge></td>)}</tr>
              <tr><td className="p-2 text-muted">Overall</td>{cmp.data.map((c) => <td key={c.id} className="p-2"><Score value={c.overall_score} /></td>)}</tr>
              <tr><td className="p-2 text-muted">Evidence coverage</td>{cmp.data.map((c) => <td key={c.id} className="p-2">{Math.round(c.evidence_coverage * 100)}%</td>)}</tr>
              <tr><td className="p-2 text-muted">Competition</td>{cmp.data.map((c) => <td key={c.id} className="p-2">{c.competition_level}</td>)}</tr>
              <tr><td className="p-2 text-muted">Risk</td>{cmp.data.map((c) => <td key={c.id} className="p-2">{c.risk_level ?? "—"}</td>)}</tr>
              <tr><td className="p-2 text-muted">Finance verdict</td>{cmp.data.map((c) => <td key={c.id} className="p-2 text-xs">{c.finance?.verdict?.replaceAll("_", " ") ?? "—"}</td>)}</tr>
              {dims.map((d) => (
                <tr key={d}><td className="p-2 text-muted">{d.replaceAll("_", " ")}</td>{cmp.data!.map((c) => <td key={c.id} className="p-2"><Score value={c.scores?.[d]?.score} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

export default function Page() {
  return <Suspense><Compare /></Suspense>;
}
