// Browser-side helper: every Coingecko call goes through our cached proxy, never directly.
export async function cg<T = unknown>(path: string, params?: Record<string, string | number | boolean | undefined>): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined) qs.set(k, String(v));
  const url = `/api/cg/${path}${qs.size ? `?${qs}` : ""}`;
  let res = await fetch(url);
  if (res.status === 429) {
    const wait = Math.min(10, Number(res.headers.get("retry-after")) || 2);
    await new Promise((r) => setTimeout(r, wait * 1000));
    res = await fetch(url);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error === "Upstream error" ? `Coingecko returned ${body.status}` : body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

export const SOL_MINT = "So11111111111111111111111111111111111111112";

export function isSolAddress(s: string) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());
}

export function num(v: unknown): number {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
}

export function usd(n: number, opts: { compact?: boolean } = {}) {
  if (!Number.isFinite(n)) return "—";
  if (opts.compact && Math.abs(n) >= 10_000)
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }).format(n);
  const digits = Math.abs(n) >= 1 ? 2 : Math.abs(n) >= 0.01 ? 4 : 8;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits }).format(n);
}

export function pct(n: number, digits = 1) {
  return `${n >= 0 ? "" : "−"}${Math.abs(n).toFixed(digits)}%`;
}

export function short(addr: string) {
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} days`;
}
