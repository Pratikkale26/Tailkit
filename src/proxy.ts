import { NextResponse, type NextRequest } from "next/server";
import { TOOLS } from "@/tools/registry";

const SLUGS = new Set(TOOLS.map((t) => t.slug));

// Unknown tool URLs get a real 404 status (with Cache Components the page itself streams, so it can't set one).
export function proxy(request: NextRequest) {
  const slug = request.nextUrl.pathname.split("/")[2];
  if (!SLUGS.has(slug)) return NextResponse.rewrite(new URL("/_unknown-tool", request.url));
  return NextResponse.next();
}

export const config = { matcher: "/tools/:slug" };
