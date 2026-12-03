import { getQuote, isNoRoute } from "@/lib/jupiter";
import { mapLimit } from "@/lib/async";
import type { XrayData } from "./Tool";

export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const MAX_QUOTES = 40;

export type Exit = { ok: true; usd: number; loss: number } | { ok: false };

/** Live quotes to sell each holding (≥ $1) into USDC: what the wallet is really worth in cash. */
export async function quoteExits(d: XrayData): Promise<Map<string, Exit>> {
  const items = d.holdings
    .filter((h) => !h.native && h.mint !== USDC && h.balance > 0 && (h.valueUsd ?? 0) >= 1 && d.meta.get(h.mint)?.decimals != null)
    .slice(0, MAX_QUOTES);
  const res = await mapLimit(items, 4, (h) => {
    const dec = d.meta.get(h.mint)!.decimals;
    return getQuote(h.mint, BigInt(Math.floor(h.balance * 10 ** dec)), { outputMint: USDC, slippageBps: 100 });
  });
  const out = new Map<string, Exit>();
  res.forEach((r, i) => {
    const h = items[i];
    // A failed check proves nothing: only Jupiter's definitive "no route" means unsellable.
    if (r.status === "rejected") return isNoRoute(r.reason) ? out.set(h.mint, { ok: false }) : undefined;
    const usdOut = Number(r.value.outAmount) / 1e6;
    out.set(h.mint, { ok: true, usd: usdOut, loss: h.valueUsd ? 1 - usdOut / h.valueUsd : 0 });
  });
  return out;
}

