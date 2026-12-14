"use client";
import { useApi } from "@/lib/hooks";
import { dt, usd } from "@/lib/api";
import { Card, ErrorBox, Loading, PageTitle, Stat, Table } from "@/components/ui";

export default function Usage() {
  const { data, error, loading } = useApi<any>("/usage?days=30");
  if (loading) return <Loading />;
  if (!data) return <ErrorBox error={error} />;
  const max = Math.max(0.0001, ...data.by_day.map((d: any) => d.cost_usd));
  return (
    <>
      <PageTitle sub="Every paid call is checked against job, user and organization limits before it is made.">Usage & costs</PageTitle>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Last 30 days" value={usd(data.total_cost_usd, 3)} />
        <Stat label="Today" value={usd(data.today_cost_usd, 3)} />
        <Stat label="Daily org limit" value={usd(data.daily_limit_usd)} />
        <Stat label="Providers" value={data.by_provider.length} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Spend per day">
          <div className="flex h-40 items-end gap-1">
            {data.by_day.map((d: any) => (
              <div key={d.day} className="flex-1" title={`${d.day}: ${usd(d.cost_usd, 4)} · ${d.requests} requests`}>
                <div className="rounded-t bg-accent" style={{ height: `${Math.max(2, (d.cost_usd / max) * 150)}px` }} />
              </div>
            ))}
          </div>
        </Card>
        <Card title="By provider">
          <Table head={["Provider", "Category", "Requests", "Tokens in/out", "Cost"]}>
            {data.by_provider.map((r: any) => (
              <tr key={r.provider + r.category}><td className="px-2 py-1.5">{r.provider}</td><td className="px-2 py-1.5">{r.category}</td><td className="px-2 py-1.5">{r.requests}</td>
                <td className="px-2 py-1.5">{r.input_tokens}/{r.output_tokens}</td><td className="px-2 py-1.5">{usd(r.cost_usd, 4)}</td></tr>
            ))}
          </Table>
        </Card>
        <Card title="Recent entries" className="lg:col-span-2">
          <Table head={["When", "Provider", "Operation", "Requests", "Cost"]}>
            {data.recent.map((u: any, i: number) => (
              <tr key={i}><td className="px-2 py-1.5 text-xs">{dt(u.at)}</td><td className="px-2 py-1.5">{u.provider}{u.model ? ` · ${u.model}` : ""}</td><td className="px-2 py-1.5">{u.operation}</td>
                <td className="px-2 py-1.5">{u.requests}</td><td className="px-2 py-1.5">{usd(u.cost_usd, 4)}{u.cost_is_estimate && u.cost_usd ? " (est.)" : ""}</td></tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
