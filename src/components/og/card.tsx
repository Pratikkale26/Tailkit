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

export const C = { paper: "#f3f1ea", ink: "#111110", ink2: "#3f3e39", brand: "#c4f135", white: "#ffffff" };

export function OgCard({ eyebrow, title, body }: { eyebrow: string; title: string; body: string }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", background: C.paper, padding: 48, fontFamily: "Geist" }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: C.white,
          border: `4px solid ${C.ink}`,
          borderRadius: 28,
          boxShadow: `12px 12px 0 0 ${C.ink}`,
          padding: "48px 56px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <OgLogo size={60} />
            <span style={{ fontSize: 40, fontWeight: 600, color: C.ink, letterSpacing: -1, textTransform: "uppercase" }}>Tailkit</span>
          </div>
          <span
            style={{ fontSize: 22, fontWeight: 600, color: C.ink, background: C.brand, border: `3px solid ${C.ink}`, borderRadius: 10, padding: "8px 16px", textTransform: "uppercase", letterSpacing: 2 }}
          >
            {eyebrow}
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <span style={{ fontSize: 70, fontWeight: 600, color: C.ink, letterSpacing: -2.5, lineHeight: 1, textTransform: "uppercase" }}>{title}</span>
          <span style={{ fontSize: 30, fontWeight: 400, color: C.ink2, lineHeight: 1.35, maxWidth: 960 }}>{body}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", borderTop: `3px solid ${C.ink}`, paddingTop: 22, fontSize: 24, fontWeight: 600, color: C.ink, textTransform: "uppercase", letterSpacing: 1 }}>
          <span>Free · no sign-up · no fees</span>
          <span>Powered by Coingecko API</span>
        </div>
      </div>
    </div>
  );
}

/** `inverted` draws the mark in lime on ink, for use on a lime background. */
export function OgLogo({ size, inverted = false }: { size: number; inverted?: boolean }) {
  const [bg, fg] = inverted ? [C.ink, C.brand] : [C.brand, C.ink];
  return (
    <svg width={size} height={size} viewBox="0 0 28 28">
      <rect x="1" y="1" width="26" height="26" rx="7" fill={bg} stroke={C.ink} strokeWidth="2" />
      <path d="M7 8c1.6 0 2.8 2.2 3.9 5.5s2.8 6.6 6.1 7.2c2.2.3 3.6.2 5.2.2" fill="none" stroke={fg} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="7" cy="8" r="1.9" fill={fg} />
    </svg>
  );
}
