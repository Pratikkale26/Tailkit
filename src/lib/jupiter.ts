import { VersionedTransaction } from "@solana/web3.js";
import { WSOL_MINT } from "./solana";

const JUP = "https://lite-api.jup.ag/swap/v1";

export type JupQuote = {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  priceImpactPct: string;
  routePlan: { swapInfo: { label?: string } }[];
  [k: string]: unknown;
};

export async function getQuote(inputMint: string, amountRaw: bigint | string, opts: { outputMint?: string; slippageBps?: number } = {}): Promise<JupQuote> {
  const qs = new URLSearchParams({
    inputMint,
    outputMint: opts.outputMint ?? WSOL_MINT,
    amount: String(amountRaw),
    slippageBps: String(opts.slippageBps ?? 300),
    restrictIntermediateTokens: "true",
  });
  let res = await fetch(`${JUP}/quote?${qs}`);
  // Back off and retry if Jupiter rate-limits us (shared IPs can hit it).
  for (let attempt = 1; res.status === 429 && attempt <= 3; attempt++) {
    await new Promise((r) => setTimeout(r, 800 * attempt));
    res = await fetch(`${JUP}/quote?${qs}`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) throw new Error(body.error ?? `No route found (${res.status})`);
  return body as JupQuote;
}

export async function getSwapTx(quote: JupQuote, user: string): Promise<{ tx: VersionedTransaction; lastValidBlockHeight: number }> {
  const res = await fetch(`${JUP}/swap`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey: user,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 200_000, priorityLevel: "medium" } },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.swapTransaction) throw new Error(body.error ?? `Couldn't build swap (${res.status})`);
  const bytes = Uint8Array.from(atob(body.swapTransaction), (c) => c.charCodeAt(0));
  return { tx: VersionedTransaction.deserialize(bytes), lastValidBlockHeight: body.lastValidBlockHeight };
}
