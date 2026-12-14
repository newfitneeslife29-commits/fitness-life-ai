"use client";
import { useEffect, useState } from "react";
import { useApi } from "@/lib/hooks";
import { del, dt, post, put } from "@/lib/api";
import { Button, Card, ErrorBox, Field, Loading, Note, PageTitle, Table, inputCls } from "@/components/ui";
import { Members } from "@/components/members";

export default function Settings() {
  const s = useApi<any>("/settings");
  const sessions = useApi<any[]>("/auth/sessions");
  const [audit, setAudit] = useState<any[] | null>(null);
  const [org, setOrg] = useState<any>(null);
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  useEffect(() => { if (s.data) setOrg(s.data); }, [s.data]);
  const admin = ["owner", "admin"].includes(s.data?.role);
  useEffect(() => { if (admin) import("@/lib/api").then(({ api }) => api<any[]>("/audit?limit=100").then(setAudit).catch(() => undefined)); }, [admin]);
  if (s.loading || !org) return <Loading />;
  const run = async (fn: () => Promise<unknown>, done: string) => { setErr(null); setOk(null); try { await fn(); setOk(done); await s.reload(); await sessions.reload(); } catch (e) { setErr((e as Error).message); } };
  return (
    <>
      <PageTitle sub={`Your role: ${s.data.role}`}>Settings & security</PageTitle>
      <ErrorBox error={err} />
      {ok && <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">{ok}</div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Organization">
          <div className="space-y-2">
            <Field label="Name"><input className={inputCls} disabled={!admin} value={org.name} onChange={(e) => setOrg({ ...org, name: e.target.value })} /></Field>
            <Field label="Daily spend limit for paid APIs ($)" hint="Hard cap across all jobs and video generation."><input className={inputCls} disabled={!admin} type="number" value={org.daily_budget_usd} onChange={(e) => setOrg({ ...org, daily_budget_usd: Number(e.target.value) })} /></Field>
            <Field label="Data retention (days)" hint="Research documents older than this can be purged."><input className={inputCls} disabled={!admin} type="number" value={org.data_retention_days} onChange={(e) => setOrg({ ...org, data_retention_days: Number(e.target.value) })} /></Field>
            {admin && <div className="flex gap-2">
              <Button onClick={() => run(() => put("/settings", { name: org.name, daily_budget_usd: org.daily_budget_usd, data_retention_days: org.data_retention_days }), "Saved")}>Save</Button>
              {s.data.role === "owner" && <Button variant="secondary" onClick={() => confirm("Delete research data older than the retention period?") && run(() => post("/maintenance/retention"), "Retention applied")}>Apply retention now</Button>}
            </div>}
          </div>
        </Card>
        <Card title="Change password">
          <div className="space-y-2">
            <Field label="Current password"><input className={inputCls} type="password" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></Field>
            <Field label="New password" hint="At least 10 characters with letters and numbers. Other sessions are signed out."><input className={inputCls} type="password" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></Field>
            <Button onClick={() => run(async () => { await post("/auth/change-password", pw); setPw({ current_password: "", new_password: "" }); }, "Password changed")}>Change password</Button>
          </div>
        </Card>
        <Members role={s.data.role} />
        <Card title="Active sessions" className="lg:col-span-2">
          <Table head={["Created", "Expires", "IP", "Device", ""]}>
            {sessions.data?.map((x: any) => (
              <tr key={x.id}><td className="px-2 py-1.5 text-xs">{dt(x.created_at)}</td><td className="px-2 py-1.5 text-xs">{dt(x.expires_at)}</td><td className="px-2 py-1.5 text-xs">{x.ip}</td>
                <td className="max-w-xs truncate px-2 py-1.5 text-xs">{x.user_agent}{x.current ? " (this session)" : ""}</td>
                <td className="px-2 py-1.5">{!x.current && <Button variant="ghost" onClick={() => run(() => del(`/auth/sessions/${x.id}`), "Session revoked")}>Revoke</Button>}</td></tr>
            ))}
          </Table>
        </Card>
        {admin && (
          <Card title="Audit log (latest 100)" className="lg:col-span-2">
            {!audit ? <Loading /> : (
              <Table head={["When", "Action", "Entity", "Details"]}>
                {audit.map((a, i) => <tr key={i}><td className="px-2 py-1.5 text-xs">{dt(a.at)}</td><td className="px-2 py-1.5 text-xs">{a.action}</td><td className="px-2 py-1.5 text-xs">{a.entity_type} {a.entity_id?.slice(0, 8)}</td><td className="px-2 py-1.5 text-xs text-muted">{a.details ? JSON.stringify(a.details).slice(0, 160) : ""}</td></tr>)}
              </Table>
            )}
          </Card>
        )}
        <div className="lg:col-span-2"><Note>Security: sessions use HttpOnly cookies; API keys are stored encrypted server-side and never displayed. External content (posts, reviews) is treated as untrusted data and cannot change system rules.</Note></div>
      </div>
    </>
  );
}
