"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { post } from "@/lib/api";
import { Button, ErrorBox, Field, inputCls } from "@/components/ui";

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    try {
      await post("/auth/login", { email, password });
      router.push(next.startsWith("/") && !next.startsWith("//") ? next : "/");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <form className="w-full max-w-sm space-y-4 rounded-xl border border-line bg-panel p-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h1 className="text-xl font-bold">Sign in</h1>
      <ErrorBox error={error} />
      <Field label="Email"><input className={inputCls} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
      <Field label="Password"><input className={inputCls} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
      <Button type="submit">Sign in</Button>
      <p className="text-sm text-muted">No account? <Link className="text-accent" href="/register">Create one</Link></p>
    </form>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
