import { ImageResponse } from "next/og";
import { C, OgLogo, ogOptions } from "@/components/og/card";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";

// A share image for Solana Wrapped. It only draws the numbers in its query string (worked out in
// the browser), so it never calls Coingecko or the chain. Every value is clamped and trimmed.

const text = (v: string | null, max: number) => (v ?? "").replace(/[^\p{L}\p{N}\p{P}\p{Zs}$+%·]/gu, "").slice(0, max);
const int = (v: string | null) => Math.max(0, Math.min(1e9, Math.floor(Number(v) || 0)));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export async function GET(req: Request) {
  const wait = rateLimit(`card:${clientIp(req)}`, 60);
  if (wait) return tooMany(wait);
  const q = new URL(req.url).searchParams;
  const year = Math.min(2100, Math.max(2020, int(q.get("y")) || new Date().getUTCFullYear()));
  const title = text(q.get("t"), 28) || "My Solana year";
  const line = text(q.get("l"), 90);
  const wallet = text(q.get("w"), 13);
  const month = q.get("m") != null && q.get("m") !== "" ? MONTHS[int(q.get("m")) % 12] : "—";
  const stats: [string, string][] = [
    ["Transfers", int(q.get("tx")).toLocaleString("en-US")],
    ["Active days", int(q.get("d")).toLocaleString("en-US")],
    ["Longest streak", `${int(q.get("s"))} ${int(q.get("s")) === 1 ? "day" : "days"}`],
    ["Tokens touched", int(q.get("tk")).toLocaleString("en-US")],
    ["Busiest month", month],
    ["Top token", text(q.get("top"), 10) || "—"],
  ];

  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: C.paper, padding: 40, fontFamily: "Geist" }}>
      <div style={{ flex: 1, display: "flex", background: C.white, border: `4px solid ${C.ink}`, borderRadius: 28, boxShadow: `12px 12px 0 0 ${C.ink}`, overflow: "hidden" }}>
        <div style={{ width: 560, display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.brand, borderRight: `4px solid ${C.ink}`, padding: "40px 44px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <OgLogo size={48} />
            <span style={{ fontSize: 32, fontWeight: 600, color: C.ink, letterSpacing: -1, textTransform: "uppercase" }}>Tailkit</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <span style={{ fontSize: 24, fontWeight: 600, color: C.ink, letterSpacing: 3, textTransform: "uppercase" }}>My Solana {year}</span>
            <span style={{ fontSize: 66, fontWeight: 600, color: C.ink, letterSpacing: -2.5, lineHeight: 1, textTransform: "uppercase" }}>{title}</span>
            <span style={{ fontSize: 26, color: C.ink, lineHeight: 1.3 }}>{line}</span>
          </div>
          <span style={{ fontSize: 20, fontWeight: 600, color: C.ink, letterSpacing: 1 }}>{wallet}</span>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "36px 40px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", rowGap: 26 }}>
            {stats.map(([k, v]) => (
              <div key={k} style={{ width: "50%", display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 17, fontWeight: 600, color: C.ink2, letterSpacing: 2, textTransform: "uppercase" }}>{k}</span>
                <span style={{ fontSize: 44, fontWeight: 600, color: C.ink, letterSpacing: -1.5 }}>{v}</span>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", borderTop: `3px solid ${C.ink}`, paddingTop: 16, fontSize: 18, fontWeight: 600, color: C.ink, textTransform: "uppercase", letterSpacing: 1 }}>
            <span>Solana Wrapped</span>
            <span>Data: Coingecko API</span>
          </div>
        </div>
      </div>
    </div>,
    { ...(await ogOptions()), headers: { "cache-control": "public, max-age=86400, immutable" } },
  );
}
