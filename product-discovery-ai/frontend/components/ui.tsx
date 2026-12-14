"use client";
import Link from "next/link";
import { ReactNode, useState } from "react";

export function Card({ title, children, actions, className = "" }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-panel p-4 shadow-sm ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageTitle({ children, sub, actions }: { children: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{children}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {actions}
    </div>
  );
}

const STATUS_COLORS: Record<string, string> = {
  COMPLETED: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  RUNNING: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  QUEUED: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
  PAUSED: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  WAITING_FOR_CREDENTIALS: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  WAITING_FOR_APPROVAL: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  FAILED: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  CANCELLED: "bg-slate-500/15 text-slate-500",
  DISCOVERED: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
  RESEARCHING: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  PROMISING: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  INCONCLUSIVE: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  VALIDATED: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  REJECTED: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  SCALABLE: "bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-400",
  connected: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  error: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  pending_credentials: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  configured_untested: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  works_without_credentials: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  planned: "bg-slate-500/15 text-slate-500",
  completed: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  failed: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  success: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  failure: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  inconclusive: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
};

export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  const key = tone ?? String(children);
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[key] || "bg-slate-500/15 text-slate-600 dark:text-slate-300"}`}>
      {String(children).replaceAll("_", " ")}
    </span>
  );
}

export function Button({
  children, onClick, variant = "primary", disabled, type = "button", title,
}: { children: ReactNode; onClick?: () => unknown | Promise<unknown>; variant?: "primary" | "secondary" | "danger" | "ghost"; disabled?: boolean; type?: "button" | "submit"; title?: string }) {
  const [busy, setBusy] = useState(false);
  const styles = {
    primary: "bg-accent text-white hover:opacity-90",
    secondary: "border border-line bg-panel hover:bg-subtle",
    danger: "bg-rose-600 text-white hover:bg-rose-700",
    ghost: "hover:bg-subtle",
  }[variant];
  return (
    <button
      type={type}
      title={title}
      disabled={disabled || busy}
      onClick={async () => {
        if (!onClick) return;
        setBusy(true);
        try {
          await onClick();
        } finally {
          setBusy(false);
        }
      }}
      className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${styles}`}
    >
      {busy ? "…" : children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls = "w-full rounded-lg border border-line bg-bg px-3 py-1.5 text-sm outline-none focus:border-accent";

export function ErrorBox({ error }: { error: string | null | undefined }) {
  if (!error) return null;
  return <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</div>;
}

export function Note({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">{children}</div>;
}

export function Loading() {
  return <div className="animate-pulse text-sm text-muted">Loading…</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-muted">{children}</div>;
}

export function Progress({ value }: { value: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
      <div className="h-full bg-accent transition-all" style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }} />
    </div>
  );
}

export function Score({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-muted" title="Not enough evidence to score">n/e</span>;
  const c = value >= 6.5 ? "text-emerald-600 dark:text-emerald-400" : value >= 4.5 ? "text-amber-600 dark:text-amber-400" : "text-rose-600 dark:text-rose-400";
  return <span className={`font-semibold tabular-nums ${c}`}>{value.toFixed(1)}</span>;
}

export function Stat({ label, value, href }: { label: string; value: ReactNode; href?: string }) {
  const body = (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="text-xs uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs uppercase text-muted">
          <tr>{head.map((h, i) => <th key={i} className="px-2 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}
