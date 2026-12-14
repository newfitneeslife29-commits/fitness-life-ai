"use client";
import { useState } from "react";
import { useApi } from "@/lib/hooks";
import { del, dt, patch, post } from "@/lib/api";
import { Badge, Button, Card, ErrorBox, Field, Note, Table, inputCls } from "./ui";

export function Members({ role }: { role: string }) {
  const admin = ["owner", "admin"].includes(role);
  const members = useApi<any[]>("/members");
  const invites = useApi<any[]>(admin ? "/invitations" : null);
  const [f, setF] = useState({ email: "", role: "member" });
  const [link, setLink] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try { await fn(); await members.reload(); if (admin) await invites.reload(); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <Card title="Team members" className="lg:col-span-2">
      <ErrorBox error={err || members.error} />
      <Table head={["Member", "Role", "Joined", ""]}>
        {members.data?.map((m) => (
          <tr key={m.user_id}>
            <td className="px-2 py-1.5">{m.name} <span className="text-xs text-muted">{m.email}{m.you ? " (you)" : ""}</span></td>
            <td className="px-2 py-1.5">
              {admin && m.role !== "owner" && !m.you ? (
                <select className={`${inputCls} w-28`} value={m.role} onChange={(e) => run(() => patch(`/members/${m.user_id}`, { role: e.target.value }))}>
                  {["admin", "member", "viewer"].map((r) => <option key={r}>{r}</option>)}
                </select>
              ) : <Badge>{m.role}</Badge>}
            </td>
            <td className="px-2 py-1.5 text-xs text-muted">{dt(m.joined_at)}</td>
            <td className="px-2 py-1.5">{admin && m.role !== "owner" && !m.you && (
              <Button variant="ghost" onClick={() => confirm(`Remove ${m.email} from the organization?`) && run(() => del(`/members/${m.user_id}`))}>Remove</Button>)}</td>
          </tr>
        ))}
      </Table>
      {admin && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Invite someone</h3>
            <Field label="Email"><input className={inputCls} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Role" hint="viewer: read only · member: research and tests · admin: also integrations and members">
              <select className={inputCls} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{["member", "viewer", "admin"].map((r) => <option key={r}>{r}</option>)}</select>
            </Field>
            <Button disabled={!f.email} onClick={() => run(async () => { const r = await post("/invitations", f); setLink(r.invite_link); setF({ ...f, email: "" }); })}>Create invitation link</Button>
            {link && <Note>Share this link with the person (valid 7 days, single use, shown only once). No email is sent automatically:<br /><code className="break-all text-xs">{link}</code></Note>}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Invitations</h3>
            {invites.data?.length ? (
              <ul className="space-y-1 text-sm">{invites.data.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2">
                  <span>{i.email} · {i.role} <Badge tone={i.status === "accepted" ? "completed" : i.status === "pending" ? undefined : "failed"}>{i.status}</Badge></span>
                  {i.status === "pending" && <Button variant="ghost" onClick={() => run(() => del(`/invitations/${i.id}`))}>Revoke</Button>}
                </li>))}</ul>
            ) : <p className="text-sm text-muted">No invitations.</p>}
          </div>
        </div>
      )}
    </Card>
  );
}
