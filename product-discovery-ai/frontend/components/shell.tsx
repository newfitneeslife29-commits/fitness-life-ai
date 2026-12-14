"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { api, post } from "@/lib/api";

const NAV: { href: string; label: string; icon: string }[] = [
  { href: "/", label: "Dashboard", icon: "◧" },
  { href: "/research/new", label: "New research", icon: "＋" },
  { href: "/projects", label: "Research history", icon: "☰" },
  { href: "/candidates", label: "Products", icon: "◆" },
  { href: "/compare", label: "Compare", icon: "⇄" },
  { href: "/creative", label: "Creative Studio", icon: "✦" },
  { href: "/experiments", label: "Experiments", icon: "⚗" },
  { href: "/analytics", label: "Ad analytics", icon: "▤" },
  { href: "/integrations", label: "Integrations", icon: "⚙" },
  { href: "/usage", label: "Usage & costs", icon: "$" },
  { href: "/settings", label: "Settings & security", icon: "⚿" },
];

const PUBLIC = ["/login", "/register"];

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<{ email: string; organization_name: string; role: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const isPublic = PUBLIC.some((p) => path.startsWith(p));

  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  useEffect(() => {
    if (!isPublic) api("/auth/me").then(setMe).catch(() => undefined);
  }, [isPublic]);
  useEffect(() => setOpen(false), [path]);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
  };

  if (isPublic) return <main className="flex min-h-screen items-center justify-center p-4">{children}</main>;

  return (
    <div className="flex min-h-screen">
      <aside className={`fixed inset-y-0 left-0 z-30 w-60 transform border-r border-line bg-panel p-3 transition md:static md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="mb-4 px-2 pt-1">
          <div className="text-lg font-bold">Product Discovery <span className="text-accent">AI</span></div>
          <div className="truncate text-xs text-muted">{me ? `${me.organization_name} · ${me.role}` : ""}</div>
        </div>
        <nav className="space-y-0.5">
          {NAV.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${active ? "bg-accent/10 font-medium text-accent" : "hover:bg-subtle"}`}>
                <span className="w-4 text-center">{n.icon}</span>{n.label}
              </Link>
            );
          })}
        </nav>
        <div className="absolute bottom-3 left-3 right-3 space-y-1 text-sm">
          <button onClick={toggleTheme} className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-subtle">{dark ? "☀ Light mode" : "☾ Dark mode"}</button>
          {me && (
            <button className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-subtle"
              onClick={async () => { await post("/auth/logout").catch(() => undefined); router.push("/login"); }}>
              ⎋ Sign out <span className="block truncate text-xs text-muted">{me.email}</span>
            </button>
          )}
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-20 bg-black/40 md:hidden" onClick={() => setOpen(false)} />}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-panel/80 px-4 py-2 backdrop-blur md:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="rounded px-2 py-1 hover:bg-subtle">☰</button>
          <span className="font-semibold">Product Discovery AI</span>
        </header>
        <main className="mx-auto max-w-7xl p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
