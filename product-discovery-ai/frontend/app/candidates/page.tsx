"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useApi } from "@/lib/hooks";
import { Badge, Card, Empty, ErrorBox, Loading, PageTitle, Score, Table, inputCls } from "@/components/ui";

const STATUSES = ["", "PROMISING", "INCONCLUSIVE", "RESEARCHING", "DISCOVERED", "VALIDATED", "SCALABLE", "REJECTED"];

function List() {
  const sp = useSearchParams();
  const router = useRouter();
  const status = sp.get("status") || "";
  const [q, setQ] = useState("");
  const [fav, setFav] = useState(false);
  const qs = new URLSearchParams({ ...(status ? { status } : {}), ...(q ? { q } : {}), ...(fav ? { favorite: "true" } : {}) }).toString();
  const { data, error, loading } = useApi<any[]>(`/candidates?${qs}`);
  return (
    <>
      <PageTitle sub="All evaluated products across research jobs. Scores penalise missing evidence.">Products</PageTitle>
      <div className="mb-4 flex flex-wrap gap-2">
        <select className={`${inputCls} w-48`} value={status} onChange={(e) => router.push(`/candidates${e.target.value ? `?status=${e.target.value}` : ""}`)}>
          {STATUSES.map((s) => <option key={s} value={s}>{s || "All statuses"}</option>)}
        </select>
        <input className={`${inputCls} w-64`} placeholder="Search name…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={fav} onChange={(e) => setFav(e.target.checked)} /> Favorites</label>
      </div>
      <ErrorBox error={error} />
      <Card>
        {loading ? <Loading /> : !data?.length ? <Empty>No products match.</Empty> : (
          <Table head={["Product", "Status", "Score", "Coverage", "Confidence", "Competition", "Reason"]}>
            {data.map((c) => (
              <tr key={c.id} className="align-top hover:bg-subtle">
                <td className="px-2 py-2"><Link className="font-medium text-accent" href={`/candidates/${c.id}`}>{c.favorite ? "★ " : ""}{c.name}</Link><div className="text-xs text-muted">{c.category}</div></td>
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
    </>
  );
}

export default function Page() {
  return <Suspense><List /></Suspense>;
}
