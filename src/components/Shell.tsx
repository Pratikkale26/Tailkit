"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { LayoutGrid, Menu, Monitor, Moon, Search, Sun, X } from "lucide-react";
import { CATEGORIES, TOOLS } from "@/tools/registry";
import { ToolTile } from "./ToolIcon";
import { WalletButton } from "./WalletButton";
import { CommandPalette } from "./CommandPalette";
import { Attribution } from "./Attribution";
import { cx } from "./ui";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="Tailkit home">
      <svg viewBox="0 0 28 28" className="size-7" aria-hidden>
        <rect x="1" y="1" width="26" height="26" rx="7" fill="var(--brand)" stroke="var(--edge)" strokeWidth="2" />
        <path d="M7 8c1.6 0 2.8 2.2 3.9 5.5s2.8 6.6 6.1 7.2c2.2.3 3.6.2 5.2.2" fill="none" stroke="#111110" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="7" cy="8" r="1.9" fill="#111110" />
      </svg>
      <span className="headline text-[19px] tracking-tight uppercase">Tailkit</span>
    </Link>
  );
}

type Theme = "system" | "light" | "dark";

function applyTheme(t: Theme) {
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

const THEME_EVENT = "tailkit-theme";
function readTheme(): Theme {
  try {
    return (localStorage.getItem("theme") as Theme) || "system";
  } catch {
    return "system";
  }
}
function subscribeTheme(cb: () => void) {
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const onSystem = () => {
    if (readTheme() === "system") applyTheme("system");
    cb();
  };
  window.addEventListener(THEME_EVENT, cb);
  mq.addEventListener("change", onSystem);
  return () => {
    window.removeEventListener(THEME_EVENT, cb);
    mq.removeEventListener("change", onSystem);
  };
}

function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "system" as Theme);
  const set = (t: Theme) => {
    try {
      localStorage.setItem("theme", t);
    } catch {}
    applyTheme(t);
    window.dispatchEvent(new Event(THEME_EVENT));
  };
  const opts: { id: Theme; icon: typeof Sun; label: string }[] = [
    { id: "light", icon: Sun, label: "Light theme" },
    { id: "system", icon: Monitor, label: "System theme" },
    { id: "dark", icon: Moon, label: "Dark theme" },
  ];
  return (
    <div className="inline-flex self-start rounded-lg border-2 border-edge bg-surface p-0.5" role="radiogroup" aria-label="Theme">
      {opts.map(({ id, icon: Icon, label }) => (
        <button
          key={id}
          role="radio"
          aria-checked={theme === id}
          aria-label={label}
          title={label}
          onClick={() => set(id)}
          className={cx("rounded-md p-1.5", theme === id ? "bg-ink text-paper" : "text-ink-3 hover:text-ink")}
        >
          <Icon className="size-3.5" aria-hidden />
        </button>
      ))}
    </div>
  );
}

function SearchButton({ onOpen, className }: { onOpen: () => void; className?: string }) {
  return (
    <button
      onClick={onOpen}
      className={cx("field flex h-10 w-full items-center gap-2 px-3 text-sm text-ink-3 shadow-hard-sm transition-[transform,box-shadow] hover:-translate-x-px hover:-translate-y-px hover:shadow-hard", className)}
    >
      <Search className="size-4 text-ink" aria-hidden />
      <span className="truncate">Search or paste address</span>
      <kbd className="num ml-auto rounded border-[1.5px] border-line-strong bg-sunken px-1.5 text-[11px] text-ink-2">⌘K</kbd>
    </button>
  );
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-5" aria-label="Tools">
      <Link
        href="/"
        onClick={onNavigate}
        className={cx(
          "flex items-center gap-2.5 rounded-lg border-2 px-2 py-1.5 text-sm font-semibold",
          pathname === "/" ? "border-edge bg-brand text-brand-ink shadow-hard-sm" : "border-transparent text-ink-2 hover:border-edge hover:text-ink",
        )}
      >
        <LayoutGrid className="size-4" strokeWidth={2} aria-hidden /> All tools
        <span className="num ml-auto text-[12px]">{TOOLS.length}</span>
      </Link>
      {CATEGORIES.map((c) => {
        const tools = TOOLS.filter((t) => t.category === c.id);
        return (
          <div key={c.id} className="flex flex-col gap-0.5">
            <p className="eyebrow px-2 pb-1.5 text-ink-3">{c.label}</p>
            {tools.map((t) => {
              const active = pathname === `/tools/${t.slug}`;
              return (
                <Link
                  key={t.slug}
                  href={`/tools/${t.slug}`}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "flex items-center gap-2.5 rounded-lg border-2 px-1.5 py-1 text-sm",
                    active ? "border-edge bg-surface font-semibold text-ink shadow-hard-sm" : "border-transparent text-ink-2 hover:border-edge hover:bg-surface hover:text-ink",
                  )}
                >
                  <ToolTile icon={t.icon} category={t.category} size="sm" />
                  <span className="truncate">{t.title}</span>
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-5 overflow-y-auto border-r-2 border-edge px-4 py-5 lg:flex">
        <Logo />
        <SearchButton onOpen={() => setPaletteOpen(true)} />
        <Nav />
        <div className="mt-auto flex flex-col gap-3 pt-4">
          <ThemeToggle />
          <Attribution />
        </div>
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col gap-5 overflow-y-auto border-r-2 border-edge bg-paper px-4 py-5">
            <div className="flex items-center justify-between">
              <Logo />
              <button onClick={() => setDrawer(false)} aria-label="Close menu" className="rounded p-1.5 text-ink-2 hover:bg-sunken">
                <X className="size-5" />
              </button>
            </div>
            <Nav onNavigate={() => setDrawer(false)} />
            <div className="mt-auto flex flex-col gap-3 pt-4">
              <ThemeToggle />
              <Attribution />
            </div>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b-2 border-edge bg-paper/90 px-4 backdrop-blur sm:px-6">
          <button onClick={() => setDrawer(true)} aria-label="Open menu" className="-ml-1 rounded p-1.5 text-ink-2 hover:bg-sunken lg:hidden">
            <Menu className="size-5" />
          </button>
          <div className="lg:hidden">
            <Logo />
          </div>
          <div className="eyebrow hidden items-center gap-4 text-ink-3 lg:flex">
            <span className="inline-flex items-center gap-1.5 rounded-md border-[1.5px] border-edge bg-surface px-2 py-1 text-ink">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden /> Solana mainnet
            </span>
            <span>
              <kbd className="num rounded border-[1.5px] border-line-strong bg-surface px-1 text-ink-2">⌘K</kbd> search
            </span>
            <span>Free · no sign-up</span>
          </div>
          <button onClick={() => setPaletteOpen(true)} aria-label="Search" className="ml-auto rounded p-1.5 text-ink-2 hover:bg-sunken lg:hidden">
            <Search className="size-5" />
          </button>
          <div className="flex items-center gap-2 lg:ml-auto">
            <a href="https://github.com/Pratikkale26/Tailkit" target="_blank" rel="noopener noreferrer" aria-label="Source on GitHub" className="hidden rounded p-1.5 text-ink-3 hover:text-ink sm:block">
              <svg viewBox="0 0 24 24" className="size-[18px]" fill="currentColor" aria-hidden><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>
            </a>
            <WalletButton />
          </div>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">{children}</main>
      </div>

      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}
