import { cg } from "./cg";

export type Fiat = { code: string; name: string; perUsd: number };

type RatesResp = { rates: Record<string, { name: string; unit: string; value: number; type: string }> };

/** Fiat currencies with their rate per 1 USD (Coingecko exchange_rates is BTC-based; we rebase to USD). */
export async function getFiats(): Promise<Fiat[]> {
  const r = await cg<RatesResp>("exchange_rates");
  const usd = r.rates.usd?.value;
  if (!usd) throw new Error("No USD rate");
  return Object.entries(r.rates)
    .filter(([code, v]) => v.type === "fiat" && code !== "xdr" && code !== "vef")
    .map(([code, v]) => ({ code, name: v.name, perUsd: v.value / usd }))
    .sort((a, b) => (POPULAR.indexOf(a.code) + 1 || 99) - (POPULAR.indexOf(b.code) + 1 || 99) || a.name.localeCompare(b.name));
}

export const POPULAR = ["usd", "eur", "gbp", "inr", "cad", "aud", "ngn", "php", "brl", "jpy", "sgd", "aed", "myr", "idr", "try", "zar", "mxn", "krw", "vnd"];

export function money(n: number, code: string, opts: { compact?: boolean } = {}) {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const digits = abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code.toUpperCase(),
      notation: opts.compact && abs >= 100_000 ? "compact" : "standard",
      maximumFractionDigits: opts.compact && abs >= 100_000 ? 2 : digits,
    }).format(n);
  } catch {
    return `${n.toLocaleString("en-US", { maximumFractionDigits: digits })} ${code.toUpperCase()}`;
  }
}
