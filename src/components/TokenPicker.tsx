"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { isSolAddress, short, usd } from "@/lib/cg";
import { getToken, searchTokens, WELL_KNOWN, type SearchHit } from "@/lib/onchain";
import { useDebounced, useFetch } from "@/lib/hooks";
import { cx } from "./ui";

/**
 * Pick a Solana token by pasting its mint address or searching by name/symbol.
 * Calls onSelect with the mint address.
 */
export function TokenPicker({
  value,
  onSelect,
  placeholder = "Token name, symbol or mint address",
  quickPicks = true,
  autoFocus,
}: {
  value?: string;
  onSelect: (address: string) => void;
  placeholder?: string;
  quickPicks?: boolean;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(!value || !isSolAddress(value));
  const showChip = !editing && !!value && isSolAddress(value);
  const picked = useFetch(showChip ? `tok:${value}` : null, () => getToken(value!));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const query = useDebounced(q.trim(), 300);
  const searching = open && query.length >= 2 && !isSolAddress(query);
  const { data: hits, loading, error } = useFetch<SearchHit[]>(searching ? `search:${query}` : null, () => searchTokens(query));

  const choose = (addr: string) => {
    setQ("");
    setOpen(false);
    setEditing(false);
    onSelect(addr);
  };

  const submit = () => {
    const t = q.trim();
    if (isSolAddress(t)) choose(t);
    else if (hits?.[active]) choose(hits[active].address);
  };

  return (
    <div className="flex flex-col gap-2">
      {showChip ? (
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label="Change token"
          className="flex h-11 w-full items-center gap-2.5 rounded-md border border-line-strong bg-surface px-2 text-left text-sm hover:border-ink-3"
        >
          <TokenAvatar src={picked.data?.image} symbol={picked.data?.symbol ?? "?"} size={28} />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium">{picked.data?.symbol ?? (picked.loading ? "Loading…" : "Unknown token")}</span>{" "}
            <span className="text-ink-3">{picked.data?.name}</span>
          </span>
          <span className="num hidden shrink-0 text-[12px] text-ink-3 sm:inline">{short(value!)}</span>
          <ChevronDown className="size-4 shrink-0 text-ink-3" aria-hidden />
        </button>
      ) : (
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <input
          ref={inputRef}
          value={q}
          autoFocus={autoFocus || (!!value && editing)}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() =>
            setTimeout(() => {
              setOpen(false);
              // Leaving the box empty keeps the previously chosen token.
              if (value && isSolAddress(value) && !inputRef.current?.value) setEditing(false);
            }, 150)
          }
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, (hits?.length ?? 1) - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Escape") setOpen(false);
          }}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text").trim();
            if (isSolAddress(t)) {
              e.preventDefault();
              choose(t);
            }
          }}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          className="num h-11 w-full rounded-md border border-line-strong bg-surface pr-10 pl-9 text-sm text-ink outline-none placeholder:font-sans placeholder:text-ink-3 focus:border-accent"
          role="combobox"
          aria-expanded={searching}
          aria-controls={listId}
          aria-autocomplete="list"
        />
        {q && (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => {
              setQ("");
              inputRef.current?.focus();
            }}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-ink-3 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        )}
        {searching && (
          <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-md border border-line bg-surface p-1">
            {loading && <li className="px-3 py-2.5 text-sm text-ink-3">Searching…</li>}
            {error && <li className="px-3 py-2.5 text-sm text-danger">Search failed: {error}</li>}
            {hits && hits.length === 0 && <li className="px-3 py-2.5 text-sm text-ink-3">No Solana tokens match “{query}”.</li>}
            {hits?.map((h, i) => (
              <li
                key={h.address}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(h.address);
                }}
                onMouseMove={() => setActive(i)}
                className={cx("flex cursor-pointer items-center gap-3 rounded px-2.5 py-2", i === active && "bg-sunken")}
              >
                <TokenAvatar src={h.image} symbol={h.symbol} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {h.symbol} <span className="font-normal text-ink-3">{h.name}</span>
                  </p>
                  <p className="num truncate text-[11px] text-ink-3">{h.address}</p>
                </div>
                <span className="num shrink-0 text-[12px] text-ink-3">{usd(h.liquidityUsd, { compact: true })} liq.</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      )}
      {quickPicks && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] text-ink-3">Try</span>
          {WELL_KNOWN.map((t) => (
            <button
              key={t.address}
              type="button"
              onClick={() => choose(t.address)}
              className="num rounded border border-line px-2 py-0.5 text-[12px] text-ink-2 hover:border-line-strong hover:text-ink"
            >
              {t.symbol}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TokenAvatar({ src, symbol, size = 28 }: { src?: string; symbol: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken)
    // eslint-disable-next-line @next/next/no-img-element -- remote token logos from many hosts
    return <img src={src} alt="" width={size} height={size} onError={() => setBroken(true)} className="shrink-0 rounded-full bg-sunken" style={{ width: size, height: size }} />;
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-sunken text-[10px] font-semibold text-ink-2" style={{ width: size, height: size }}>
      {symbol.slice(0, 3).toUpperCase()}
    </span>
  );
}
