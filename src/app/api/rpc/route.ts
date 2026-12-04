// JSON-RPC relay so the RPC provider key stays on the server.
// Only the methods the tools need are allowed.
const ALLOWED = new Set([
  "getAccountInfo",
  "getAssetsByOwner",
  "getBalance",
  "getBlockHeight",
  "getFeeForMessage",
  "getLatestBlockhash",
  "getMinimumBalanceForRentExemption",
  "getMultipleAccounts",
  "getParsedAccountInfo",
  "getRecentPerformanceSamples",
  "getSignatureStatuses",
  "getSignaturesForAddress",
  "getSlot",
  "getTokenAccountBalance",
  "getTokenAccountsByOwner",
  "getTokenLargestAccounts",
  "getTokenSupply",
  "getTransaction",
  "getEpochInfo",
  "getVersion",
  "getGenesisHash",
  "isBlockhashValid",
  "sendTransaction",
  "simulateTransaction",
]);

import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";

// Each call in a batch counts. Payment polling is ~50/min; a big cleanup ~100.
const PER_MINUTE = 600;
const MAX_BODY = 256 * 1024;
const MAX_BATCH = 50;

type RpcReq = { jsonrpc?: string; id?: unknown; method?: string };

export async function POST(req: Request) {
  const upstream = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
  const text = await req.text();
  if (text.length > MAX_BODY) return Response.json({ error: "Request too large" }, { status: 413 });

  let body: RpcReq | RpcReq[];
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0 || calls.length > MAX_BATCH) return Response.json({ error: "Bad batch size" }, { status: 400 });
  const blocked = calls.find((c) => !c?.method || !ALLOWED.has(c.method));
  if (blocked) {
    return Response.json({ jsonrpc: "2.0", id: blocked?.id ?? null, error: { code: -32601, message: `Method not allowed: ${blocked?.method}` } }, { status: 403 });
  }
  const wait = rateLimit(`rpc:${clientIp(req)}`, PER_MINUTE, 60_000, calls.length);
  if (wait) return tooMany(wait);

  const res = await fetch(upstream, { method: "POST", headers: { "content-type": "application/json" }, body: text });
  return new Response(res.body, { status: res.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
