import { ImageResponse } from "next/og";
import { C, OgLogo, ogOptions } from "@/components/og/card";
import { clientIp, rateLimit, tooMany } from "@/lib/rate-limit";
import { SITE_URL } from "@/lib/site";

// A share image for Solana Wrapped. It only draws the numbers in its query string (worked out in
// the browser), so it never calls Coingecko or the chain. Every value is clamped and trimmed.

const text = (v: string | null, max: number) => (v ?? "").replace(/[^\p{L}\p{N}\p{P}\p{Zs}$+%·]/gu, "").slice(0, max);
const int = (v: string | null) => Math.max(0, Math.min(1e9, Math.floor(Number(v) || 0)));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DANGER = "#c2261d";
const fmt = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : n.toLocaleString("en-US"));

export async function GET(req: Request) {
  const wait = rateLimit(`card:${clientIp(req)}`, 60);
  if (wait) return tooMany(wait);
  const url = new URL(req.url);
  // The site's own domain for "get yours at", never a localhost address on a shared image.
  const site = [new URL(SITE_URL).host, url.host].find((h) => !/^(localhost|127\.|0\.0\.0\.0)/.test(h));
  const q = url.searchParams;
  const year = Math.min(2100, Math.max(2020, int(q.get("y")) || new Date().getUTCFullYear()));
  const title = text(q.get("t"), 28) || "My Solana year";
  const line = text(q.get("l"), 90);
  const wallet = text(q.get("w"), 13);
  const busiest = q.get("m") != null && q.get("m") !== "" ? int(q.get("m")) % 12 : null;
  const streak = int(q.get("s"));
  const top = text(q.get("top"), 10);
  const months = (q.get("mo") ?? "").split(",").slice(0, 12).map(int);
  while (months.length < 12) months.push(0);
  const peak = Math.max(1, ...months);
  const stats: { k: string; v: string; tone?: string }[] = [
    { k: "Transfers", v: fmt(int(q.get("tx"))) },
    { k: "Active days", v: fmt(int(q.get("d"))) },
    { k: "Tokens touched", v: fmt(int(q.get("tk"))) },
    { k: "Scams dodged", v: fmt(int(q.get("sc"))), tone: int(q.get("sc")) ? DANGER : undefined },
  ];
  const chips = [top && `Top token · ${top}`, busiest != null && `Busiest · ${MONTHS[busiest]}`, streak > 1 && `Streak · ${streak} days`].filter(Boolean) as string[];

  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: C.paper, padding: 36, fontFamily: "Geist" }}>
      <div style={{ flex: 1, display: "flex", background: C.white, border: `4px solid ${C.ink}`, borderRadius: 28, boxShadow: `12px 12px 0 0 ${C.ink}`, overflow: "hidden" }}>
        {/* Left: who you were this year */}
        <div style={{ width: 560, display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.brand, borderRight: `4px solid ${C.ink}`, padding: "34px 40px 30px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <OgLogo size={44} inverted />
              <span style={{ fontSize: 30, fontWeight: 600, color: C.ink, letterSpacing: -1, textTransform: "uppercase" }}>Tailkit</span>
            </div>
            <span style={{ fontSize: 18, fontWeight: 600, color: C.brand, background: C.ink, borderRadius: 8, padding: "6px 12px", letterSpacing: 2, textTransform: "uppercase" }}>
              Wrapped {year}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <span style={{ fontSize: 22, fontWeight: 600, color: C.ink, letterSpacing: 3, textTransform: "uppercase" }}>My Solana year</span>
            <span style={{ fontSize: title.length > 14 ? 54 : 70, fontWeight: 600, color: C.ink, letterSpacing: -2.5, lineHeight: 0.95, textTransform: "uppercase" }}>{title}</span>
            <span style={{ fontSize: 25, color: C.ink, lineHeight: 1.3 }}>{line}</span>
          </div>
          {/* Transfers per month: the busiest month is drawn in white */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 70 }}>
              {months.map((n, i) => (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: Math.max(4, Math.round((n / peak) * 70)),
                    background: i === busiest ? C.white : C.ink,
                    border: `2px solid ${C.ink}`,
                    borderRadius: 4,
                    opacity: n ? 1 : 0.25,
                  }}
                />
              ))}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {MONTHS.map((m, i) => (
                <span key={m} style={{ flex: 1, textAlign: "center", fontSize: 13, fontWeight: 600, color: C.ink, opacity: i === busiest ? 1 : 0.6 }}>
                  {m[0]}
                </span>
              ))}
            </div>
          </div>
        </div>
        {/* Right: the numbers */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "34px 38px 28px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", rowGap: 22 }}>
            {stats.map((s) => (
              <div key={s.k} style={{ width: "50%", display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 16, fontWeight: 600, color: C.ink2, letterSpacing: 2, textTransform: "uppercase" }}>{s.k}</span>
                <span style={{ fontSize: 60, fontWeight: 600, color: s.tone ?? C.ink, letterSpacing: -2.5, lineHeight: 1.05 }}>{s.v}</span>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {chips.map((c) => (
              <span key={c} style={{ fontSize: 19, fontWeight: 600, color: C.ink, border: `3px solid ${C.ink}`, borderRadius: 10, padding: "6px 12px", background: C.paper }}>
                {c}
              </span>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `3px solid ${C.ink}`, paddingTop: 14, fontSize: 17, fontWeight: 600, color: C.ink, whiteSpace: "nowrap" }}>
            {/* Addresses are case-sensitive, so the wallet is never uppercased. */}
            <span>{wallet || (site ? `Get yours at ${site}` : "Made with Tailkit")}</span>
            <span>Data: Coingecko API</span>
          </div>
        </div>
      </div>
    </div>,
    { ...(await ogOptions()), headers: { "cache-control": "public, max-age=86400, immutable" } },
  );
}

