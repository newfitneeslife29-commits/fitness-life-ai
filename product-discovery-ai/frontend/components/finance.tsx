"use client";
import { useState } from "react";
import { post, usd } from "@/lib/api";
import { Button, Card, ErrorBox, Field, Note, Table, inputCls } from "./ui";

const FIELDS: [string, string, string?][] = [
  ["sale_price", "Sale price ($)"], ["shipping_charged", "Shipping charged to customer ($)"], ["unit_cost", "Supplier unit cost ($)"],
  ["shipping_cost", "Shipping to customer ($)"], ["fulfillment_cost", "Agent / 3PL fee per order ($)"], ["packaging_cost", "Packaging ($)"],
  ["duties_pct_of_cost", "Duties (fraction of cost)", "e.g. 0.25 = 25%. Verify HTS code and current US tariffs."],
  ["payment_fee_pct", "Payment fee (fraction)"], ["payment_fee_fixed", "Payment fee fixed ($)"], ["cpa", "CPA ($)", "Leave empty to derive from CPM/CTR/CVR"],
  ["cpm", "CPM ($)"], ["ctr", "CTR (fraction)"], ["cvr", "Conversion rate (fraction)"], ["return_rate", "Return rate (fraction)"],
  ["chargeback_rate", "Chargeback rate (fraction)"], ["shopify_monthly", "Shopify plan / month ($)"], ["apps_monthly", "Apps / month ($)"],
  ["creative_monthly", "Creatives / month ($)"], ["other_fixed_monthly", "Other fixed / month ($)"], ["orders_per_month", "Orders per month"],
];

export function FinanceCalculator({ candidateId, initial }: { candidateId: string; initial: Record<string, any> }) {
  const [inp, setInp] = useState<Record<string, any>>(() => {
    const o: Record<string, any> = {};
    for (const [k] of FIELDS) if (initial[k] !== undefined && initial[k] !== null) o[k] = initial[k];
    return o;
  });
  const [verified, setVerified] = useState({ unit_cost: false, shipping_cost: false, cpa: false });
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (save = false) => {
    setErr(null);
    try {
      const inputs = Object.fromEntries(Object.entries(inp).filter(([, v]) => v !== "" && v !== null && v !== undefined).map(([k, v]) => [k, Number(v)]));
      setRes(await post(`/candidates/${candidateId}/finance${save ? "?save=true" : ""}`, { inputs, verified, label: save ? "manual" : undefined }));
    } catch (e) { setErr((e as Error).message); }
  };
  const rows: [string, string][] = [["revenue_per_order", "Revenue / order"], ["cogs_per_order", "Landed cost (COGS)"], ["gross_margin", "Gross margin (not profit)"],
    ["contribution_before_ads", "Contribution before ads"], ["cpa_used", "Ad cost per purchase"], ["contribution_margin", "Contribution margin"],
    ["net_profit_per_order", "Net profit / order"], ["max_cpa", "Max CPA (break-even)"], ["breakeven_roas", "Break-even ROAS"]];
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Card title="Assumptions (edit any value)" className="lg:col-span-2">
        <ErrorBox error={err} />
        <div className="grid grid-cols-2 gap-2">
          {FIELDS.map(([k, label, hint]) => (
            <Field key={k} label={label} hint={hint}>
              <input className={inputCls} type="number" step="any" value={inp[k] ?? ""} onChange={(e) => setInp({ ...inp, [k]: e.target.value })} />
            </Field>
          ))}
        </div>
        <div className="mt-3 space-y-1 text-sm">
          {(Object.keys(verified) as (keyof typeof verified)[]).map((k) => (
            <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={verified[k]} onChange={(e) => setVerified({ ...verified, [k]: e.target.checked })} /> {k.replace("_", " ")} is verified (real quote / real ad data)</label>
          ))}
        </div>
        <div className="mt-3 flex gap-2"><Button onClick={() => run(false)}>Calculate</Button><Button variant="secondary" onClick={() => run(true)}>Calculate & save</Button></div>
      </Card>
      <div className="space-y-4 lg:col-span-3">
        {!res ? <Note>Press Calculate to see conservative / base / optimistic scenarios. Gross margin is never profit: advertising, fees, returns, chargebacks and fixed costs are included.</Note> : (
          <>
            <Card title={`Verdict: ${res.verdict.replaceAll("_", " ")}`}>
              <Table head={["", "Conservative", "Base", "Optimistic"]}>
                {rows.map(([k, label]) => (
                  <tr key={k}><td className="px-2 py-1.5 text-muted">{label}</td>
                    {["conservative", "base", "optimistic"].map((s) => {
                      const v = res.scenarios[s]?.[k];
                      const neg = typeof v === "number" && v < 0 && k.includes("profit");
                      return <td key={s} className={`px-2 py-1.5 tabular-nums ${neg ? "text-rose-600" : ""}`}>{k === "breakeven_roas" ? (v ? `${v}×` : "—") : usd(v)}</td>;
                    })}</tr>
                ))}
                <tr><td className="px-2 py-1.5 text-muted">Monthly net profit</td>{["conservative", "base", "optimistic"].map((s) => <td key={s} className="px-2 py-1.5 tabular-nums">{usd(res.scenarios[s]?.monthly?.net_profit)}</td>)}</tr>
              </Table>
              {res.price_suggestion && <p className="mt-2 text-xs text-muted">Suggested price range (estimate): {usd(res.price_suggestion.low)} – {usd(res.price_suggestion.high)} (base {usd(res.price_suggestion.base)})</p>}
            </Card>
            <Card title="Cost breakdown (base)">
              <div className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
                {Object.entries(res.scenarios.base.cost_breakdown).map(([k, v]) => <div key={k} className="flex justify-between gap-2"><span className="text-muted">{k.replaceAll("_", " ")}</span><span className="tabular-nums">{usd(v as number)}</span></div>)}
              </div>
            </Card>
            {res.pending_verification?.length > 0 && <Note><b>Pending verification:</b><ul className="ml-4 list-disc">{res.pending_verification.map((p: string) => <li key={p}>{p}</li>)}</ul></Note>}
          </>
        )}
      </div>
    </div>
  );
}
