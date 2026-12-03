// Per-IP sliding-window limiter. In-memory, so it's per server instance: enough to stop
// one client from draining the Coingecko/RPC quota, not a global guarantee.
type Window = { hits: number[] };
const buckets = new Map<string, Window>();
let lastSweep = 0;

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || req.headers.get("x-real-ip") || "local").trim();
}

/** Record `cost` hits for `key`; returns seconds to wait if over `limit` per `windowMs`, else 0. */
export function rateLimit(key: string, limit: number, windowMs = 60_000, cost = 1, now = Date.now()): number {
  if (now - lastSweep > windowMs) {
    for (const [k, w] of buckets) if (!w.hits.length || now - w.hits[w.hits.length - 1] > windowMs) buckets.delete(k);
    lastSweep = now;
  }
  const w = buckets.get(key) ?? { hits: [] };
  buckets.set(key, w);
  while (w.hits.length && now - w.hits[0] >= windowMs) w.hits.shift();
  if (w.hits.length + cost > limit) return Math.max(1, Math.ceil((w.hits[0] + windowMs - now) / 1000));
  for (let i = 0; i < cost; i++) w.hits.push(now);
  return 0;
}

export function tooMany(retryAfter: number) {
  return Response.json({ error: `Too many requests. Try again in ${retryAfter}s.` }, { status: 429, headers: { "retry-after": String(retryAfter) } });
}
