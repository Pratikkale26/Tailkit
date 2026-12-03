"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type Series = {
  id: string;
  label: string;
  points: { t: number; v: number }[];
  /** "primary" = accent solid; others are neutral inks told apart by dash pattern. */
  tone?: "primary" | "ink" | "muted" | "faint";
  dash?: string;
};

const STROKE: Record<NonNullable<Series["tone"]>, string> = {
  primary: "var(--accent)",
  ink: "var(--ink-2)",
  muted: "var(--ink-3)",
  faint: "var(--line-strong)",
};

type Props = {
  series: Series[];
  height?: number;
  format: (v: number) => string;
  reference?: { v: number; label: string };
  markers?: { t: number; label: string }[];
  ariaLabel: string;
  log?: boolean;
  /** Format x values (default: dates). */
  xFormat?: (x: number) => string;
};

function niceTicks(min: number, max: number, count = 4) {
  if (max === min) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(v);
  return out;
}

function logTicks(lo: number, hi: number) {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++)
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** e;
      if (v >= lo && v <= hi) out.push(v);
    }
  // Too many? keep powers of ten only.
  if (out.length <= 6) return out;
  const decades = out.filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9);
  return decades.length >= 2 ? decades : out;
}

const fmtDate = (t: number, span: number) =>
  new Date(t).toLocaleDateString("en-US", span > 400 * 86_400_000 ? { month: "short", year: "numeric" } : { month: "short", day: "numeric" });

export function LineChart({ series, height = 280, format, reference, markers = [], ariaLabel, log = false, xFormat }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = { l: 64, r: 72, t: 12, b: 28 };
  const all = series.flatMap((s) => s.points);
  const geo = useMemo(() => {
    if (!all.length) return null;
    const t0 = Math.min(...all.map((p) => p.t));
    const t1 = Math.max(...all.map((p) => p.t));
    let lo = Math.min(...all.map((p) => p.v), reference?.v ?? Infinity);
    let hi = Math.max(...all.map((p) => p.v), reference?.v ?? -Infinity);
    if (lo === hi) {
      lo *= 0.9;
      hi = hi === 0 ? 1 : hi * 1.1;
    }
    const useLog = log && lo > 0;
    if (useLog) {
      lo = lo / 1.15;
      hi = hi * 1.15;
    } else {
      const span = hi - lo;
      lo = lo >= 0 ? Math.max(0, lo - span * 0.05) : lo - span * 0.05;
      hi = hi + span * 0.05;
    }
    const f = (v: number) => (useLog ? Math.log10(Math.max(v, 1e-12)) : v);
    const x = (t: number) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (width - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - (f(v) - f(lo)) / (f(hi) - f(lo))) * (height - pad.t - pad.b);
    return { t0, t1, lo, hi, x, y, useLog };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series, width, height, reference?.v, log]);

  if (!geo) return null;
  const { t0, t1, lo, hi, x, y, useLog } = geo;
  const yTicks = useLog ? logTicks(lo, hi) : niceTicks(lo, hi, 4);
  const xTicks = Array.from({ length: width < 480 ? 3 : 5 }, (_, i) => t0 + ((t1 - t0) * i) / (width < 480 ? 2 : 4));
  const primary = series[0];
  const hoverT = hover == null ? null : t0 + ((hover - pad.l) / (width - pad.l - pad.r)) * (t1 - t0);
  const nearest = (s: Series, t: number) => s.points.reduce((best, p) => (Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best), s.points[0]);
  const snapT = hoverT == null || !primary?.points.length ? null : nearest(primary, hoverT).t;

  // End labels, nudged apart so they never overlap.
  const ends = series
    .filter((s) => s.points.length)
    .map((s) => ({ s, yy: y(s.points[s.points.length - 1].v) }))
    .sort((a, b) => a.yy - b.yy);
  for (let i = 1; i < ends.length; i++) if (ends[i].yy - ends[i - 1].yy < 14) ends[i].yy = ends[i - 1].yy + 14;
  // Then pull back up from the bottom edge if they spilled over.
  const floor = height - pad.b - 4;
  for (let i = ends.length - 1; i >= 0; i--) {
    const limit = i === ends.length - 1 ? floor : ends[i + 1].yy - 14;
    if (ends[i].yy > limit) ends[i].yy = limit;
  }

  return (
    <div ref={wrap} className="relative w-full select-none">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={ariaLabel}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = e.clientX - r.left;
          setHover(px >= pad.l && px <= width - pad.r ? px : null);
        }}
        onPointerLeave={() => setHover(null)}
        className="block touch-pan-y"
      >
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={width - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
            <text x={pad.l - 8} y={y(v)} dy="0.32em" textAnchor="end" className="num fill-[var(--ink-3)] text-[11px]">
              {format(v)}
            </text>
          </g>
        ))}
        {xTicks.map((t, i) => (
          <text key={t} x={x(t)} y={height - 8} textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"} className="fill-[var(--ink-3)] text-[11px]">
            {xFormat ? xFormat(t) : fmtDate(t, t1 - t0)}
          </text>
        ))}
        {reference && (
          <g>
            <line x1={pad.l} x2={width - pad.r} y1={y(reference.v)} y2={y(reference.v)} stroke="var(--ink-3)" strokeWidth={1} strokeDasharray="2 3" />
          </g>
        )}
        {[...series].reverse().map((s) => (
          <polyline
            key={s.id}
            points={s.points.map((p) => `${x(p.t)},${y(p.v)}`).join(" ")}
            fill="none"
            stroke={STROKE[s.tone ?? "primary"]}
            strokeWidth={s.tone === "primary" || !s.tone ? 2 : 1.5}
            strokeDasharray={s.dash}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {reference && (
          <text x={pad.l + 4} y={y(reference.v) - 5} className="fill-[var(--ink-3)] text-[11px]" stroke="var(--surface)" strokeWidth={4} paintOrder="stroke">
            {reference.label}
          </text>
        )}
        {markers.map((m) => {
          const p = primary && nearest(primary, m.t);
          if (!p) return null;
          return (
            <g key={m.label}>
              <circle cx={x(p.t)} cy={y(p.v)} r={4} fill="var(--surface)" stroke="var(--ink)" strokeWidth={1.5} />
              <text x={x(p.t)} y={y(p.v) - 9} textAnchor="middle" className="fill-[var(--ink-2)] text-[11px] font-medium" stroke="var(--surface)" strokeWidth={4} paintOrder="stroke">
                {m.label}
              </text>
            </g>
          );
        })}
        {ends.map(({ s, yy }) => (
          <text key={s.id} x={width - pad.r + 8} y={yy} dy="0.32em" className="fill-[var(--ink-2)] text-[11px] font-medium">
            {s.label}
          </text>
        ))}
        {snapT != null && (
          <g pointerEvents="none">
            <line x1={x(snapT)} x2={x(snapT)} y1={pad.t} y2={height - pad.b} stroke="var(--ink-3)" strokeWidth={1} />
            {series.map((s) => {
              const p = s.points.length ? nearest(s, snapT) : null;
              return p ? <circle key={s.id} cx={x(p.t)} cy={y(p.v)} r={4} fill={STROKE[s.tone ?? "primary"]} stroke="var(--surface)" strokeWidth={2} /> : null;
            })}
          </g>
        )}
      </svg>
      {snapT != null && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-40 rounded-md border border-line-strong bg-surface px-3 py-2 text-[12px]"
          style={x(snapT) > width / 2 ? { right: width - x(snapT) + 12 } : { left: x(snapT) + 12 }}
        >
          <p className="mb-1 font-medium">{xFormat ? xFormat(snapT) : new Date(snapT).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}</p>
          {series.map((s) => {
            const p = s.points.length ? nearest(s, snapT) : null;
            return (
              p && (
                <p key={s.id} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5 text-ink-2">
                    <svg width="14" height="4" aria-hidden>
                      <line x1="0" x2="14" y1="2" y2="2" stroke={STROKE[s.tone ?? "primary"]} strokeWidth="2" strokeDasharray={s.dash} />
                    </svg>
                    {s.label}
                  </span>
                  <span className="num">{format(p.v)}</span>
                </p>
              )
            );
          })}
        </div>
      )}
      {series.length > 1 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-16 text-[12px] text-ink-2">
          {series.map((s) => (
            <li key={s.id} className="flex items-center gap-1.5">
              <svg width="18" height="4" aria-hidden>
                <line x1="0" x2="18" y1="2" y2="2" stroke={STROKE[s.tone ?? "primary"]} strokeWidth="2" strokeDasharray={s.dash} />
              </svg>
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
