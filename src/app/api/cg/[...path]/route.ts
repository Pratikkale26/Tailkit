import type { NextRequest } from "next/server";
import { cgFetch, parseUpstreamError, routeTtl } from "@/lib/cg-server";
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
    const data = await cgFetch(path, query, ttl);
    return Response.json(data, {
      headers: { "cache-control": `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 5}` },
    });
  } catch (e) {
    const up = parseUpstreamError(e);
    if (up) {
      // Never forward upstream bodies verbatim; they can echo request details.
      const status = up.status === 404 ? 404 : up.status === 429 ? 429 : up.status === 400 ? 400 : 502;
      return Response.json({ error: "Upstream error", status: up.status }, { status });
    }
    console.error("cg proxy", e);
    return Response.json({ error: "Proxy failure" }, { status: 500 });
  }
}
