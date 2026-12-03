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
        "inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" && "h-8 px-3 text-[13px]",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-5 text-[15px]",
        variant === "primary" && "bg-accent text-accent-ink hover:brightness-110",
        variant === "secondary" && "border border-line-strong bg-surface text-ink hover:bg-sunken",
        variant === "ghost" && "text-ink-2 hover:bg-sunken hover:text-ink",
        variant === "danger" && "bg-danger text-white hover:brightness-110",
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
      {label && <span className="text-[13px] font-medium text-ink-2">{label}</span>}
      {children}
      {error ? <span className="text-[13px] text-danger">{error}</span> : hint ? <span className="text-[12px] text-ink-3">{hint}</span> : null}
    </label>
  );
}

const inputCls =
  "h-10 w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-3 outline-none transition-colors focus:border-accent aria-[invalid=true]:border-danger";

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
    <section className={cx("rounded-lg border border-line bg-surface", className)}>
      {(title || action) && (
        <header className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <h3 className="text-[13px] font-semibold tracking-wide text-ink-2 uppercase">{title}</h3>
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
      <span className="text-[12px] text-ink-3">{label}</span>
      <span className={cx("num truncate text-xl font-semibold", tone === "good" && "text-accent", tone === "bad" && "text-danger", tone === "warn" && "text-warn")}>{value}</span>
      {sub && <span className="num text-[12px] text-ink-3">{sub}</span>}
    </div>
  );
}

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "good" | "bad" | "warn"; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase",
        tone === "neutral" && "bg-sunken text-ink-2",
        tone === "good" && "bg-accent-soft text-accent",
        tone === "bad" && "bg-danger-soft text-danger",
        tone === "warn" && "bg-warn-soft text-warn",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="no-scrollbar flex overflow-x-auto border-b border-line sm:gap-1">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            "-mb-px shrink-0 border-b-2 px-2.5 py-2 text-[13px] font-medium whitespace-nowrap transition-colors sm:px-3 sm:text-sm",
            value === t.id ? "border-ink text-ink" : "border-transparent text-ink-3 hover:text-ink",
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
    <div className={cx("inline-flex rounded-md border border-line-strong bg-sunken p-0.5", size === "sm" ? "h-8" : "h-10")}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cx(
            "rounded-[5px] px-3 font-medium whitespace-nowrap transition-colors",
            size === "sm" ? "text-[12px]" : "text-[13px]",
            value === o.id ? "bg-surface text-ink shadow-[0_0_0_1px_var(--line-strong)]" : "text-ink-3 hover:text-ink",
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
        className={cx("relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-accent" : "bg-line-strong")}
      >
        <span className={cx("absolute top-0.5 size-4 rounded-full bg-white transition-all", checked ? "left-[18px]" : "left-0.5")} />
      </button>
      <label htmlFor={id} className="cursor-pointer text-sm">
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
      className="size-4 cursor-pointer accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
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
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-danger/30 bg-danger-soft p-4">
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
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-line-strong px-6 py-10 text-center">
      <Inbox className="size-6 text-ink-3" aria-hidden />
      <p className="font-medium">{title}</p>
      {message && <p className="max-w-md text-sm text-ink-3">{message}</p>}
      {action}
    </div>
  );
}

export function Notice({ tone = "neutral", children }: { tone?: "neutral" | "warn" | "bad" | "good"; children: ReactNode }) {
  return (
    <div
      className={cx(
        "rounded-md border px-3 py-2 text-[13px] leading-relaxed",
        tone === "neutral" && "border-line bg-sunken text-ink-2",
        tone === "warn" && "border-warn/30 bg-warn-soft text-ink",
        tone === "bad" && "border-danger/30 bg-danger-soft text-ink",
        tone === "good" && "border-accent/30 bg-accent-soft text-ink",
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
    <div className="rounded-lg border border-line">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-4 py-2.5 text-[13px] font-medium text-ink-2 hover:text-ink" aria-expanded={open}>
        <Code2 className="size-4" aria-hidden /> Show the data
        <ChevronDown className={cx("ml-auto size-4 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-line px-4 py-3">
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
    <p
      className={cx(
        "text-xl leading-snug font-semibold text-balance sm:text-2xl",
        tone === "good" && "text-accent",
        tone === "bad" && "text-danger",
        tone === "warn" && "text-warn",
      )}
    >
      {children}
    </p>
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
      <div className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div
        className={cx("relative flex max-h-[92dvh] w-full flex-col rounded-t-xl border border-line bg-surface sm:rounded-lg", wide ? "sm:max-w-2xl" : "sm:max-w-lg")}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded p-1 text-ink-3 hover:bg-sunken hover:text-ink">
            <XIcon className="size-4" />
          </button>
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3.5">{footer}</footer>}
      </div>
    </div>
  );
}
