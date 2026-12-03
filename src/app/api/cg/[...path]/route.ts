import type { NextRequest } from "next/server";
import { cgFetch, routeTtl, UpstreamError } from "@/lib/cg-server";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/cg/[...path]">) {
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
    if (e instanceof UpstreamError) {
      return Response.json({ error: "Upstream error", status: e.status, detail: e.body }, { status: e.status === 429 ? 429 : 502 });
    }
    return Response.json({ error: "Proxy failure" }, { status: 500 });
  }
}
