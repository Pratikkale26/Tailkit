import type { NextRequest } from "next/server";
import { cgFetch, proxyStatus, routeTtl } from "@/lib/cg-server";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";

// A Wallet X-Ray or Cleanup scan makes ~30 calls; this leaves room for several per minute.
const PER_MINUTE = 240;

export async function GET(req: NextRequest, ctx: RouteContext<"/api/cg/[...path]">) {
  const wait = rateLimit(`cg:${clientIp(req)}`, PER_MINUTE);
  if (wait) return tooMany(wait);
  const { path: parts } = await ctx.params;
  const path = parts.join("/");
  const ttl = routeTtl(path);
  if (ttl === null) return Response.json({ error: "Path not allowed" }, { status: 403 });

  // Sort params so equivalent requests share a cache entry; strip anything key-like.
  const params = [...req.nextUrl.searchParams.entries()]
    .filter(([k]) => !k.toLowerCase().includes("key"))
    .sort(([a], [b]) => a.localeCompare(b));
  const query = new URLSearchParams(params).toString();

  try {
    const r = await cgFetch(path, query, ttl);
    if (!r.ok) {
      if (r.status === 500) console.error("cg proxy: COINGECKO_API_KEY is not set");
      const status = r.status === 500 ? 500 : proxyStatus(r.status);
      return Response.json(
        { error: r.status === 500 ? "Proxy misconfigured" : "Upstream error", status: r.status },
        { status, headers: { "cache-control": "no-store", ...(status === 429 ? { "retry-after": "2" } : {}) } },
      );
    }
    return Response.json(r.data, {
      headers: { "cache-control": `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 5}` },
    });
  } catch (e) {
    console.error("cg proxy", e);
    return Response.json({ error: "Proxy failure" }, { status: 500 });
  }
}
