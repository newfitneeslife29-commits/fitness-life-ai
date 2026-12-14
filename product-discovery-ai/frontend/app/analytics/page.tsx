"use client";
import { useState } from "react";
import { useApi } from "@/lib/hooks";
import { pct, usd } from "@/lib/api";
import { Badge, Card, Empty, ErrorBox, Loading, Note, PageTitle, Table, inputCls } from "@/components/ui";

export default function Analytics() {
  const [group, setGroup] = useState("concept");
  const { data, error, loading } = useApi<any>(`/analytics?group_by=${group}`);
  const integ = useApi<any[]>("/integrations");
  const ads = integ.data?.filter((i) => ["meta_ads", "tiktok_ads", "google_ads"].includes(i.provider)) || [];
  return (
    <>
      <PageTitle sub="Results from real campaigns (entered manually or imported). Labels require statistically meaningful samples.">Ad analytics</PageTitle>
      <ErrorBox error={error} />
      {ads.length > 0 && <div className="mb-4"><Note>Ad platform connections ({ads.map((a) => a.title).join(", ")}) are <b>{ads[0].status}</b>: results are entered manually on the Experiments page. The platform never edits campaigns or budgets.</Note></div>}
      <div className="mb-4 flex gap-2">
        <select className={`${inputCls} w-48`} value={group} onChange={(e) => setGroup(e.target.value)}>
          {["concept", "channel", "audience", "candidate", "day"].map((g) => <option key={g} value={g}>Group by {g}</option>)}
        </select>
      </div>
      {loading ? <Loading /> : !data?.rows?.length ? <Empty>No campaign data yet.</Empty> : (
        <>
          {data.totals && (
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-6">
              {[["Spend", usd(data.totals.spend)], ["Revenue", usd(data.totals.revenue)], ["Purchases", data.totals.purchases], ["CTR", pct(data.totals.ctr, 2)], ["CPA", usd(data.totals.cpa)], ["ROAS", data.totals.roas?.toFixed?.(2) ?? "—"]].map(([l, v]) => (
                <Card key={String(l)}><div className="text-xs uppercase text-muted">{l}</div><div className="text-xl font-bold">{v}</div></Card>
              ))}
            </div>
          )}
          <Card>
            <Table head={["Group", "Impr.", "Clicks", "CTR", "CPC", "Purchases", "CVR", "CPA", "ROAS", "Profit", "Evidence label"]}>
              {data.rows.map((r: any) => (
                <tr key={r.key}>
                  <td className="px-2 py-2">{r.name}</td><td className="px-2 py-2">{r.impressions}</td><td className="px-2 py-2">{r.clicks}</td>
                  <td className="px-2 py-2">{pct(r.ctr, 2)}</td><td className="px-2 py-2">{usd(r.cpc)}</td><td className="px-2 py-2">{r.purchases}</td>
                  <td className="px-2 py-2">{pct(r.cvr, 2)}</td><td className="px-2 py-2">{usd(r.cpa)}</td><td className="px-2 py-2">{r.roas?.toFixed?.(2) ?? "—"}</td>
                  <td className="px-2 py-2">{usd(r.profit)}</td>
                  <td className="px-2 py-2">{r.evidence_label ? <span title={r.evidence_label.why}><Badge>{r.evidence_label.label}</Badge></span> : "—"}</td>
                </tr>
              ))}
            </Table>
            <p className="mt-2 text-xs text-muted">{data.note}</p>
          </Card>
        </>
      )}
    </>
  );
}
