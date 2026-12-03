"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Search } from "lucide-react";
import { TOOLS, CATEGORIES } from "@/tools/registry";
import { ToolIcon } from "./ToolIcon";
import { isSolAddress, short } from "@/lib/cg";
import { cx } from "./ui";

type Item = { id: string; label: string; sub: string; icon: string; href: string };

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  const items = useMemo<Item[]>(() => {
    const query = q.trim();
    if (isSolAddress(query)) {
      const a = encodeURIComponent(query);
      return [
        { id: "x", label: `Check token ${short(query)}`, sub: "Token Safety Check", icon: "ShieldCheck", href: `/tools/token-check?token=${a}` },
        { id: "w", label: `X-Ray wallet ${short(query)}`, sub: "Wallet X-Ray", icon: "ScanSearch", href: `/tools/wallet-xray?wallet=${a}` },
        { id: "s", label: `Can I sell ${short(query)}?`, sub: "Exit liquidity", icon: "ArrowDownUp", href: `/tools/can-i-sell?token=${a}` },
        { id: "c", label: `Price of ${short(query)} in my currency`, sub: "Currency Converter", icon: "Repeat", href: `/tools/converter?token=${a}` },
      ];
    }
    const lq = query.toLowerCase();
    const label = (c: string) => CATEGORIES.find((x) => x.id === c)?.label ?? c;
    return TOOLS.filter(
      (t) => !lq || t.title.toLowerCase().includes(lq) || t.job.toLowerCase().includes(lq) || t.keywords.some((k) => k.includes(lq)) || t.category.includes(lq),
    ).map((t) => ({ id: t.slug, label: t.title, sub: `${label(t.category)} · ${t.job}`, icon: t.icon, href: `/tools/${t.slug}` }));
  }, [q]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (item?: Item) => {
    if (!item) return;
    onClose();
    router.push(item.href);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal aria-label="Search tools">
      <div className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-lg border border-line bg-surface">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-4 shrink-0 text-ink-3" aria-hidden />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, items.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") go(items[active]);
            }}
            placeholder="Search tools, or paste a token or wallet address"
            className="h-12 w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={items[active] ? `pi-${items[active].id}` : undefined}
            spellCheck={false}
          />
          <kbd className="num rounded border border-line px-1.5 text-[11px] text-ink-3">esc</kbd>
        </div>
        <ul ref={listRef} id="palette-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
          {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-3">No tools match “{q}”.</li>}
          {items.map((it, i) => (
            <li
              key={it.id}
              id={`pi-${it.id}`}
              data-idx={i}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => go(it)}
              className={cx("flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5", i === active && "bg-sunken")}
            >
              <ToolIcon name={it.icon} className="size-4 shrink-0 text-ink-2" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{it.label}</p>
                <p className="truncate text-[12px] text-ink-3">{it.sub}</p>
              </div>
              {i === active && <CornerDownLeft className="size-3.5 text-ink-3" aria-hidden />}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
