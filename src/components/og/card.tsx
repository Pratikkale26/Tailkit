// Shared Open Graph card, rendered by next/og (Satori): inline styles, flex only.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const OG_SIZE = { width: 1200, height: 630 };

/** Geist (OFL, assets/OFL.txt) in two weights; Satori's built-in font only has Regular. */
export async function ogOptions() {
  const [regular, semibold] = await Promise.all(["Regular", "SemiBold"].map((w) => readFile(join(process.cwd(), `assets/Geist-${w}.ttf`))));
  return {
    ...OG_SIZE,
    fonts: [
      { name: "Geist", data: regular, weight: 400 as const, style: "normal" as const },
      { name: "Geist", data: semibold, weight: 600 as const, style: "normal" as const },
    ],
  };
}

const C = { paper: "#f7f6f2", ink: "#16150f", ink2: "#4a4840", ink3: "#85827a", line: "#e3e0d7", accent: "#0b7a4b" };

export function OgCard({ eyebrow, title, body }: { eyebrow: string; title: string; body: string }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.paper, padding: "72px 80px", fontFamily: "Geist" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <svg width="56" height="56" viewBox="0 0 24 24">
          <rect width="24" height="24" rx="5" fill={C.ink} />
          <path d="M5 6c1.5 0 2.5 2 3.5 5s2.5 6 5.5 6.5c2 .3 3.5.2 5 .2" fill="none" stroke={C.paper} strokeWidth="2" strokeLinecap="round" />
          <circle cx="5" cy="6" r="1.6" fill={C.accent} />
        </svg>
        <span style={{ fontSize: 40, fontWeight: 600, color: C.ink, letterSpacing: -1 }}>tailkit</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <span style={{ fontSize: 22, color: C.accent, textTransform: "uppercase", letterSpacing: 3, fontWeight: 600 }}>{eyebrow}</span>
        <span style={{ fontSize: 68, fontWeight: 600, color: C.ink, letterSpacing: -2, lineHeight: 1.05 }}>{title}</span>
        <span style={{ fontSize: 30, fontWeight: 400, color: C.ink2, lineHeight: 1.35, maxWidth: 980 }}>{body}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", borderTop: `2px solid ${C.line}`, paddingTop: 26, fontSize: 24, fontWeight: 400, color: C.ink3 }}>
        <span>Free · no sign-up · open source</span>
        <span>Powered by Coingecko API</span>
      </div>
    </div>
  );
}
