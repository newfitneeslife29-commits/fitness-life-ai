"use client";
import { useState } from "react";
import { useApi } from "@/lib/hooks";
import { del, dt, post, put } from "@/lib/api";
import { Badge, Button, Card, ErrorBox, Loading, Note, PageTitle, inputCls } from "@/components/ui";

export default function Integrations() {
  const { data, error, loading, reload } = useApi<any[]>("/integrations");
  const [vals, setVals] = useState<Record<string, Record<string, string>>>({});
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  if (loading) return <Loading />;
  const run = async (fn: () => Promise<unknown>) => { setErr(null); try { await fn(); await reload(); } catch (e) { setErr((e as Error).message); } };
  return (
    <>
      <PageTitle sub="Credentials are encrypted on the server and never sent back to the browser. A connection shows 'connected' only after a successful test.">Integrations</PageTitle>
      <ErrorBox error={err || error} />
      <div className="mb-4 rounded-lg border border-line bg-panel p-3 text-sm text-muted">
        <b className="text-fg">Bring your own keys.</b> Paid services (Claude, Higgsfield) run only with the API keys your organization connects here,
        so usage is billed to your own provider account. Spending is still capped by your budgets in Settings, and nothing paid runs without your approval.
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {data?.map((i) => (
          <Card key={i.provider} title={<span className="normal-case">{i.title}</span>} actions={<Badge>{i.status}</Badge>}>
            <p className="mb-2 text-sm text-muted">{i.purpose} {i.paid && <b className="text-amber-600">· paid service</b>}</p>
            <p className="mb-2 text-xs text-muted">
              {i.credential_source ? `Credentials: ${i.credential_source}${i.credential_hint ? ` (${i.credential_hint})` : ""}` : "No credentials"}
              {i.last_checked_at && ` · last test ${dt(i.last_checked_at)}`} · <a className="text-accent" href={i.docs} target="_blank" rel="noreferrer">docs</a>
            </p>
            {i.last_error && <p className="mb-2 text-xs text-rose-600">{i.last_error}</p>}
            {i.planned ? <Note>Planned: the official API requires an approved developer app. Results can be entered manually meanwhile.</Note> : (
              <>
                <div className="space-y-1">
                  {i.fields.map((f: string) => (
                    <input key={f} className={inputCls} type="password" autoComplete="off" placeholder={f} value={vals[i.provider]?.[f] || ""}
                      onChange={(e) => setVals({ ...vals, [i.provider]: { ...vals[i.provider], [f]: e.target.value } })} />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button disabled={!Object.values(vals[i.provider] || {}).some(Boolean)} onClick={() => run(async () => { await put(`/integrations/${i.provider}`, { credentials: vals[i.provider] }); setVals({ ...vals, [i.provider]: {} }); })}>Save</Button>
                  <Button variant="secondary" onClick={() => run(async () => { const r = await post(`/integrations/${i.provider}/test`); setMsg({ ...msg, [i.provider]: `${r.ok ? "✓" : "✗"} ${r.message}` }); })}>Test connection</Button>
                  {i.credential_source === "organization" && <Button variant="ghost" onClick={() => confirm("Remove these credentials?") && run(() => del(`/integrations/${i.provider}`))}>Remove</Button>}
                </div>
                {msg[i.provider] && <p className="mt-2 text-xs">{msg[i.provider]}</p>}
              </>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
