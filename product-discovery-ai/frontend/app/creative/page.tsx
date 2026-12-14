"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useApi } from "@/lib/hooks";
import { dt, post } from "@/lib/api";
import { Button, Card, Empty, ErrorBox, Field, Loading, Note, PageTitle, Table, inputCls } from "@/components/ui";

function Studio() {
  const router = useRouter();
  const pre = useSearchParams().get("candidate") || "";
  const projects = useApi<any[]>("/creative/projects");
  const cands = useApi<any[]>("/candidates?limit=500");
  const models = useApi<any>("/creative/video/models");
  const [f, setF] = useState({ candidate_id: pre, name: "" });
  const [err, setErr] = useState<string | null>(null);
  const create = async () => {
    setErr(null);
    try {
      const p = await post("/creative/projects", { ...f, name: f.name || "Ad concepts" });
      router.push(`/creative/${p.id}`);
    } catch (e) { setErr((e as Error).message); }
  };
  if (projects.loading) return <Loading />;
  return (
    <>
      <PageTitle sub="Ad concepts, hooks and scripts grounded in the real problem evidence; video generation with explicit cost approval.">Creative Studio</PageTitle>
      <ErrorBox error={err || projects.error} />
      {models.data && !models.data.configured && <div className="mb-4"><Note>Video generation needs your own Higgsfield API key (you pay Higgsfield directly): connect it in <Link className="underline" href="/integrations">Integrations</Link>. Concepts and scripts work without it.</Note></div>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Creative projects" className="lg:col-span-2">
          {!projects.data?.length ? <Empty>No creative projects yet.</Empty> : (
            <Table head={["Name", "Created"]}>
              {projects.data.map((p) => <tr key={p.id}><td className="px-2 py-2"><Link className="text-accent" href={`/creative/${p.id}`}>{p.name}</Link></td><td className="px-2 py-2 text-xs text-muted">{dt(p.created_at)}</td></tr>)}
            </Table>
          )}
        </Card>
        <Card title="New project">
          <div className="space-y-2">
            <Field label="Product">
              <select className={inputCls} value={f.candidate_id} onChange={(e) => setF({ ...f, candidate_id: e.target.value })}>
                <option value="">Select…</option>
                {cands.data?.filter((c) => c.status !== "REJECTED").map((c) => <option key={c.id} value={c.id}>{c.name} ({c.status})</option>)}
              </select>
            </Field>
            <Field label="Project name"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Button onClick={create} disabled={!f.candidate_id}>Create</Button>
          </div>
        </Card>
      </div>
    </>
  );
}

export default function Page() {
  return <Suspense><Studio /></Suspense>;
}
