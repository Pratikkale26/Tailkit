"use client";

import { forwardRef, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { AlertTriangle, ArrowUpRight, Check, ChevronDown, Code2, Copy, Inbox, Link2, Loader2, RotateCw, X as XIcon } from "lucide-react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = "secondary", size = "md", loading, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg border-2 font-semibold whitespace-nowrap transition-[transform,box-shadow,background-color] duration-100 disabled:cursor-not-allowed disabled:opacity-50",
        variant !== "ghost" &&
          "border-edge shadow-hard-sm enabled:hover:-translate-x-px enabled:hover:-translate-y-px enabled:hover:shadow-hard enabled:active:translate-x-0.5 enabled:active:translate-y-0.5 enabled:active:shadow-none",
        size === "sm" && "h-8 px-3 text-[13px]",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-5 text-[15px]",
        variant === "primary" && "bg-brand text-brand-ink",
        variant === "secondary" && "bg-surface text-ink",
        variant === "ghost" && "border-transparent text-ink-2 hover:bg-sunken hover:text-ink",
        variant === "danger" && "bg-danger text-white",
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function Field({ label, hint, error, children, className }: { label?: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex flex-col gap-1.5", className)}>
      {label && <span className="eyebrow text-ink-2">{label}</span>}
      {children}
      {error ? <span className="text-[13px] text-danger">{error}</span> : hint ? <span className="text-[12px] text-ink-3">{hint}</span> : null}
    </label>
  );
}

const inputCls =
  "field h-11 w-full px-3 text-sm text-ink placeholder:text-ink-3 outline-none transition-shadow focus:shadow-[3px_3px_0_0_var(--brand)] aria-[invalid=true]:border-danger";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { mono?: boolean }>(function Input({ className, mono, ...rest }, ref) {
  return <input ref={ref} className={cx(inputCls, mono && "num", className)} spellCheck={false} autoComplete="off" {...rest} />;
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select className={cx(inputCls, "appearance-none pr-9", className)} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
    </div>
  );
}

export function Panel({ title, action, children, className, pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx("card overflow-hidden", className)}>
      {(title || action) && (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b-2 border-edge bg-sunken px-4 py-2">
          <h3 className="eyebrow text-ink">{title}</h3>
          {action}
        </header>
      )}
      <div className={pad ? "p-4" : undefined}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" | "warn" }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="eyebrow text-[10.5px] text-ink-3">{label}</span>
      <span className={cx("headline truncate text-2xl", tone === "good" && "text-accent", tone === "bad" && "text-danger", tone === "warn" && "text-warn")}>{value}</span>
      {sub && <span className="num text-[12px] text-ink-3">{sub}</span>}
    </div>
  );
}

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "good" | "bad" | "warn"; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "eyebrow inline-flex items-center gap-1 rounded-md border-[1.5px] px-1.5 py-0.5 text-[10.5px] whitespace-nowrap",
        tone === "neutral" && "border-line-strong bg-sunken text-ink-2",
        tone === "good" && "border-accent bg-accent-soft text-accent",
        tone === "bad" && "border-danger bg-danger-soft text-danger",
        tone === "warn" && "border-warn bg-warn-soft text-warn",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pt-1 pb-2">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            "shrink-0 rounded-lg border-2 px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-colors sm:px-3.5 sm:text-sm",
            value === t.id ? "border-edge bg-ink text-paper shadow-hard-sm" : "border-transparent text-ink-2 hover:border-edge hover:text-ink",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, size = "md" }: { options: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; size?: "sm" | "md" }) {
  return (
    <div className={cx("inline-flex gap-0.5 rounded-lg border-2 border-edge bg-surface p-0.5", size === "sm" ? "h-8" : "h-10")}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cx(
            "rounded-md px-3 font-semibold whitespace-nowrap transition-colors",
            size === "sm" ? "text-[12px]" : "text-[13px]",
            value === o.id ? "bg-ink text-paper" : "text-ink-2 hover:bg-sunken hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx("relative mt-0.5 h-6 w-11 shrink-0 rounded-full border-2 border-edge transition-colors", checked ? "bg-brand" : "bg-sunken")}
      >
        <span className={cx("absolute top-0.5 size-4 rounded-full border-2 border-edge bg-surface transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </button>
      <label htmlFor={id} className="cursor-pointer text-sm whitespace-nowrap">
        <span className="text-ink">{label}</span>
        {hint && <span className="block text-[12px] text-ink-3">{hint}</span>}
      </label>
    </div>
  );
}

export function Checkbox({ checked, indeterminate, onChange, disabled, label }: { checked: boolean; indeterminate?: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      className="size-4 cursor-pointer accent-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40"
      checked={checked}
      disabled={disabled}
      ref={(el) => {
        if (el) el.indeterminate = !!indeterminate;
      }}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded bg-sunken", className)} />;
}

export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-busy>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

export function ErrorState({ title = "Something went wrong", message, onRetry }: { title?: string; message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border-2 border-danger bg-danger-soft p-4">
      <div className="flex items-center gap-2 font-medium text-danger">
        <AlertTriangle className="size-4" aria-hidden /> {title}
      </div>
      {message && <p className="text-sm text-ink-2">{message}</p>}
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          <RotateCw className="size-3.5" aria-hidden /> Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, message, action }: { title: string; message?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-line-strong px-6 py-10 text-center">
      <span className="mb-1 flex size-11 items-center justify-center rounded-lg border-2 border-edge bg-surface shadow-hard-sm">
        <Inbox className="size-5 text-ink" aria-hidden />
      </span>
      <p className="headline text-lg">{title}</p>
      {message && <p className="max-w-md text-sm text-ink-3">{message}</p>}
      {action}
    </div>
  );
}

export function Notice({ tone = "neutral", children }: { tone?: "neutral" | "warn" | "bad" | "good"; children: ReactNode }) {
  return (
    <div
      className={cx(
        "rounded-lg border-2 px-3.5 py-2.5 text-[13px] leading-relaxed",
        tone === "neutral" && "border-line-strong bg-sunken text-ink-2",
        tone === "warn" && "border-warn bg-warn-soft text-ink",
        tone === "bad" && "border-danger bg-danger-soft text-ink",
        tone === "good" && "border-accent bg-accent-soft text-ink",
      )}
    >
      {children}
    </div>
  );
}

/** Shows which Coingecko endpoints produced the numbers on screen. */
export function ShowData({ sources, raw }: { sources: string[]; raw?: unknown }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border-2 border-dashed border-line-strong">
      <button onClick={() => setOpen(!open)} className="eyebrow flex w-full items-center gap-2 px-4 py-3 text-ink-2 hover:text-ink" aria-expanded={open}>
        <Code2 className="size-4" aria-hidden /> Show the data
        <ChevronDown className={cx("ml-auto size-4 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t-2 border-dashed border-line-strong px-4 py-3">
          <ul className="flex flex-col gap-1">
            {sources.map((s) => (
              <li key={s} className="num text-[12px] break-all text-ink-2">
                GET {s}
              </li>
            ))}
          </ul>
          {raw !== undefined && <pre className="num max-h-80 overflow-auto rounded bg-sunken p-3 text-[11px] text-ink-2">{JSON.stringify(raw, null, 2)}</pre>}
        </div>
      )}
    </div>
  );
}

/** The one-sentence answer that opens every result. */
export function Answer({ children, tone }: { children: ReactNode; tone?: "good" | "bad" | "warn" }) {
  return (
    <div className="flex gap-3.5">
      <span
        aria-hidden
        className={cx("w-1.5 shrink-0 rounded-full", tone === "good" ? "bg-accent" : tone === "bad" ? "bg-danger" : tone === "warn" ? "bg-warn" : "bg-brand")}
      />
      <p
        className={cx(
          "headline text-[22px] leading-[1.15] text-balance sm:text-[28px]",
          tone === "good" && "text-accent",
          tone === "bad" && "text-danger",
          tone === "warn" && "text-warn",
        )}
      >
        {children}
      </p>
    </div>
  );
}

export function Sparkline({ values, className, height = 40 }: { values: number[]; className?: string; height?: number }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const w = 200;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${max === min ? height / 2 : height - ((v - min) / (max - min)) * (height - 4) - 2}`).join(" ");
  const up = values[values.length - 1] >= values[0];
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className={cx("w-full", className)} style={{ height }} aria-hidden>
      <polyline points={pts} fill="none" stroke={up ? "var(--accent)" : "var(--danger)"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        } catch {}
      }}
      className={cx("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] text-ink-3 hover:bg-sunken hover:text-ink", className)}
      aria-label={label}
    >
      {done ? <Check className="size-3.5 text-accent" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
      {done ? "Copied" : label}
    </button>
  );
}

export function ShareButton() {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      onClick={async () => {
        const url = window.location.href;
        try {
          if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ url });
          else {
            await navigator.clipboard.writeText(url);
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          }
        } catch {}
      }}
    >
      {done ? <Check className="size-4 text-accent" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
      {done ? "Link copied" : "Share result"}
    </Button>
  );
}

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cx("inline-flex items-center gap-1 text-ink-2 underline decoration-line-strong underline-offset-2 hover:text-ink", className)}>
      {children}
      <ArrowUpRight className="size-3" aria-hidden />
    </a>
  );
}

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal aria-label={typeof title === "string" ? title : undefined}>
      <div className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div
        className={cx("relative flex max-h-[92dvh] w-full flex-col rounded-t-xl border-2 border-edge bg-surface shadow-hard-lg sm:rounded-xl", wide ? "sm:max-w-2xl" : "sm:max-w-lg")}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <header className="flex items-center justify-between gap-3 border-b-2 border-edge px-5 py-3.5">
          <h2 className="headline text-lg">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-sunken hover:text-ink">
            <XIcon className="size-4" />
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t-2 border-edge px-5 py-3.5">{footer}</footer>}
      </div>
    </div>
  );
}
