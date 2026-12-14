"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { post } from "@/lib/api";
import { Button, ErrorBox, Field, inputCls } from "@/components/ui";

function RegisterForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const invite = sp.get("invite");
  const [f, setF] = useState({ email: sp.get("email") || "", password: "", name: "", organization_name: "" });
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    try {
      await post("/auth/register", invite ? { ...f, invite_token: invite } : f);
      router.push("/");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <form className="w-full max-w-sm space-y-4 rounded-xl border border-line bg-panel p-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h1 className="text-xl font-bold">{invite ? "Join your team" : "Create account"}</h1>
      <ErrorBox error={error} />
      <Field label="Name"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      {!invite && <Field label="Organization"><input className={inputCls} value={f.organization_name} onChange={(e) => setF({ ...f, organization_name: e.target.value })} /></Field>}
      <Field label="Email"><input className={inputCls} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
      <Field label="Password" hint="At least 10 characters, letters and numbers.">
        <input className={inputCls} type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
      </Field>
      <Button type="submit">Create account</Button>
      <p className="text-sm text-muted">Already registered? <Link className="text-accent" href="/login">Sign in</Link></p>
    </form>
  );
}

export default function RegisterPage() {
  return <Suspense><RegisterForm /></Suspense>;
}
