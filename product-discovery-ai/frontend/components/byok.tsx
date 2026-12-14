"use client";
import Link from "next/link";
import { useApi } from "@/lib/hooks";
import { Note } from "@/components/ui";

const READY = new Set(["connected", "configured_untested"]);
const LABEL: Record<string, string> = {
  anthropic: "Claude (AI analysis and ad concepts)",
  higgsfield: "Higgsfield (AI video)",
};

/** Bring-your-own-key: paid services only run with the organisation's own API keys.
 *  Shows which of them still need to be connected. Renders nothing when all are ready. */
export function ConnectYourKeys({ only, compact }: { only?: string[]; compact?: boolean }) {
  const { data } = useApi<any[]>("/integrations");
  if (!data) return null;
  const missing = data.filter((i) => i.paid && !i.planned && !READY.has(i.status) && (!only || only.includes(i.provider)));
  if (missing.length === 0) return null;
  return (
    <Note>
      {compact ? "Not connected: " : "Connect your own API keys to use paid services (you pay the provider directly; nothing is billed through this app). Missing: "}
      {missing.map((m) => LABEL[m.provider] || m.title).join(", ")}. <Link className="underline" href="/integrations">Open Integrations</Link>
      {!compact && " — research still runs without them, using free sources and transparent rules."}
    </Note>
  );
}
