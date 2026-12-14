// Thin client for the FastAPI backend (same origin via Next rewrites).
// Auth is an HttpOnly cookie; writes carry the CSRF header the backend requires.

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function detail(body: unknown): string {
  if (!body || typeof body !== "object") return "Request failed";
  const d = (body as { detail?: unknown }).detail;
  if (typeof d === "string") return d;
  if (d && typeof d === "object" && "message" in d) {
    const o = d as { message: string; errors?: { row: number; error: string }[] };
    return o.message + (o.errors?.length ? " " + o.errors.map((e) => `Row ${e.row}: ${e.error}`).join("; ") : "");
  }
  if (Array.isArray(d))
    return d.map((e: { loc?: unknown[]; msg?: string }) => `${(e.loc || []).slice(1).join(".")}: ${e.msg}`).join("; ");
  return "Request failed";
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method || "GET";
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: {
      ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      ...(method !== "GET" ? { "x-requested-with": "pdai" } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (res.status === 401 && typeof window !== "undefined" && !location.pathname.startsWith("/login") && !location.pathname.startsWith("/register")) {
    location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
  }
  if (!res.ok) throw new ApiError(res.status, detail(data));
  return data as T;
}

export const post = <T = any>(path: string, body?: unknown) => api<T>(path, { method: "POST", body: body ?? {} });
export const put = <T = any>(path: string, body?: unknown) => api<T>(path, { method: "PUT", body: body ?? {} });
export const patch = <T = any>(path: string, body?: unknown) => api<T>(path, { method: "PATCH", body: body ?? {} });
export const del = <T = any>(path: string) => api<T>(path, { method: "DELETE" });

export const usd = (n: number | null | undefined, digits = 2) =>
  n === null || n === undefined || Number.isNaN(Number(n)) ? "—" : `${Number(n) < 0 ? "-" : ""}$${Math.abs(Number(n)).toFixed(digits)}`;
export const pct = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined ? "—" : `${(n * 100).toFixed(digits)}%`;
export const dt = (s: string | null | undefined) => (s ? new Date(s).toLocaleString() : "—");
