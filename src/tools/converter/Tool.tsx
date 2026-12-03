"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownUp, ChevronDown } from "lucide-react";
import { TokenAvatar, TokenPicker } from "@/components/TokenPicker";
import { Answer, CopyButton, ErrorState, LoadingRows, Panel, Select, ShareButton, ShowData, Skeleton, Sparkline, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { SOL_MINT, cg, isSolAddress, num, pct } from "@/lib/cg";
import { getToken } from "@/lib/onchain";
import { getDailyPrices } from "@/lib/history";
import { POPULAR, getFiats, money } from "@/lib/fx";

type PriceResp = { data: { attributes: { token_prices: Record<string, string>; h24_price_change_percentage?: Record<string, string> } } };

async function loadToken(address: string) {
  const [token, live] = await Promise.allSettled([
    getToken(address),
    cg<PriceResp>(`onchain/simple/networks/solana/token_price/${address}`, { include_24hr_price_change: true }),
  ]);
  if (token.status === "rejected") throw token.reason;
  const hist = await getDailyPrices(token.value, Date.now() - 30 * 86_400_000).then(
    (v) => ({ status: "fulfilled" as const, value: v }),
    () => ({ status: "rejected" as const }),
  );
  const a = live.status === "fulfilled" ? live.value.data.attributes : null;
  const livePrice = a ? num(a.token_prices[address]) : 0;
  return {
    token: token.value,
    priceUsd: livePrice || token.value.priceUsd,
    change24h: a?.h24_price_change_percentage?.[address] != null ? num(a.h24_price_change_percentage[address]) : null,
    history: hist.status === "fulfilled" ? hist.value.points : [],
    historySource: hist.status === "fulfilled" ? hist.value.source : null,
  };
}

/** Plain decimal formatting for token amounts: enough precision for tiny-priced tokens, no scientific notation. */
function tokenAmount(n: number) {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.0001 ? 6 : 10;
  return n.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export default function Converter() {
  const [tokenParam, setToken] = useQueryState("token", SOL_MINT);
  const [amountParam, setAmount] = useQueryState("amount", "1");
  const [cur, setCur] = useQueryState("cur", "usd");
  const [dir, setDir] = useQueryState("dir", "to-fiat");
  const [text, setText] = useState(amountParam);
  const [picking, setPicking] = useState(false);
  const token = isSolAddress(tokenParam) ? tokenParam : SOL_MINT;
  const amount = Number(text.replace(/,/g, ""));
  const validAmount = text.trim() !== "" && Number.isFinite(amount) && amount >= 0;
  const toFiat = dir !== "to-token";

  const fiats = useFetch("fiats", getFiats);
  const t = useFetch(`conv:${token}`, () => loadToken(token));
  const fiat = fiats.data?.find((f) => f.code === cur) ?? fiats.data?.find((f) => f.code === "usd");

  const priceInFiat = t.data && fiat ? t.data.priceUsd * fiat.perUsd : null;
  const result = priceInFiat == null || !validAmount ? null : toFiat ? amount * priceInFiat : priceInFiat > 0 ? amount / priceInFiat : null;
  const sym = t.data?.token.symbol ?? "";

  const spark = useMemo(() => (t.data?.history ?? []).map((x) => x.p), [t.data]);
  const change30 = spark.length > 1 ? ((spark[spark.length - 1] - spark[0]) / spark[0]) * 100 : null;
  const others = useMemo(() => (fiats.data ?? []).filter((f) => POPULAR.slice(0, 10).includes(f.code) && f.code !== fiat?.code), [fiats.data, fiat]);

  const fieldCls = "num h-14 w-full min-w-0 bg-transparent text-2xl font-medium outline-none sm:text-3xl";

  const tokenSide = (
    <div className="flex flex-col gap-2">
      {toFiat ? (
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => validAmount && setAmount(String(amount))}
          inputMode="decimal"
          aria-label={`Amount of ${sym || "token"}`}
          className={fieldCls}
        />
      ) : (
        <output className={cx(fieldCls, "flex items-center")} aria-live="polite">
          {result == null ? <Skeleton className="h-8 w-40" /> : tokenAmount(result)}
        </output>
      )}
      {picking || !t.data ? (
        <TokenPicker
          value={picking ? "" : token}
          autoFocus={picking}
          onSelect={(v) => {
            setToken(v);
            setPicking(false);
          }}
          quickPicks
        />
      ) : (
        <button
          onClick={() => setPicking(true)}
          className="flex h-10 items-center gap-2 self-start rounded-md border border-line-strong bg-surface pr-3 pl-1.5 text-sm hover:border-ink-3"
          aria-label="Change token"
        >
          <TokenAvatar src={t.data.token.image} symbol={sym} size={26} />
          <span className="font-medium">{sym}</span>
          <span className="max-w-40 truncate text-ink-3">{t.data.token.name}</span>
          <ChevronDown className="size-4 text-ink-3" aria-hidden />
        </button>
      )}
    </div>
  );

  const fiatSide = (
    <div className="flex flex-col gap-2">
      {toFiat ? (
        <output className={cx(fieldCls, "flex items-center")} aria-live="polite">
          {result == null || !fiat ? <Skeleton className="h-8 w-40" /> : money(result, fiat.code)}
        </output>
      ) : (
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => validAmount && setAmount(String(amount))}
          inputMode="decimal"
          aria-label={`Amount in ${cur.toUpperCase()}`}
          className={fieldCls}
        />
      )}
      <Select value={fiat?.code ?? cur} onChange={(e) => setCur(e.target.value)} aria-label="Currency" disabled={!fiats.data}>
        {(fiats.data ?? [{ code: cur, name: cur.toUpperCase(), perUsd: 1 }]).map((f) => (
          <option key={f.code} value={f.code}>
            {f.code.toUpperCase()} · {f.name}
          </option>
        ))}
      </Select>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-lg border border-line bg-surface">
        <div className="p-4 sm:p-5">{toFiat ? tokenSide : fiatSide}</div>
        <div className="relative border-t border-line">
          <button
            onClick={() => {
              setDir(toFiat ? "to-token" : "to-fiat");
              if (result != null) {
                const r = toFiat ? Number(result.toFixed(2)) : Number(result.toPrecision(6));
                setText(String(r));
                setAmount(String(r));
              }
            }}
            aria-label="Swap direction"
            className="absolute top-0 left-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-surface text-ink-2 hover:text-ink"
          >
            <ArrowDownUp className="size-4" />
          </button>
        </div>
        <div className="p-4 pt-6 sm:p-5 sm:pt-6">{toFiat ? fiatSide : tokenSide}</div>
      </div>

      {!validAmount && <p className="-mt-3 text-[13px] text-danger">Enter a number, like 1 or 2500.</p>}
      {t.error && <ErrorState title="Couldn't price this token" message={t.error} onRetry={t.retry} />}
      {fiats.error && <ErrorState title="Couldn't load exchange rates" message={fiats.error} onRetry={fiats.retry} />}
      {t.loading && !t.data && <LoadingRows rows={3} />}

      {t.data && fiat && priceInFiat != null && validAmount && result != null && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <Answer>
              {toFiat
                ? `${tokenAmount(amount)} ${sym} is ${money(result, fiat.code)}.`
                : `${money(amount, fiat.code)} buys about ${tokenAmount(result)} ${sym}.`}
            </Answer>
            <div className="flex gap-2">
              <CopyButton text={toFiat ? money(result, fiat.code) : tokenAmount(result)} label="result" />
              <ShareButton />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            <Panel title="Rate">
              <div className="flex items-center gap-3">
                <TokenAvatar src={t.data.token.image} symbol={sym} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="num text-lg font-medium">
                    1 {sym} = {money(priceInFiat, fiat.code)}
                  </p>
                  <p className="num text-[13px] text-ink-3">
                    1 {fiat.code.toUpperCase()} = {tokenAmount(1 / priceInFiat)} {sym}
                  </p>
                </div>
                <div className="text-right">
                  {t.data.change24h != null && (
                    <p className={cx("num text-sm", t.data.change24h < 0 ? "text-danger" : "text-accent")}>{pct(t.data.change24h)} 24h</p>
                  )}
                  {change30 != null && <p className={cx("num text-[13px]", change30 < 0 ? "text-danger" : "text-accent")}>{pct(change30)} 30d</p>}
                </div>
              </div>
              {spark.length > 1 && <Sparkline values={spark} height={64} className={cx("mt-4 w-full", (change30 ?? 0) < 0 ? "text-danger" : "text-accent")} />}
              <p className="mt-3 text-[12px] text-ink-3">
                Live Coingecko price, converted at Coingecko&apos;s {fiat.code.toUpperCase()} rate.{" "}
                {token !== SOL_MINT && (
                  <Link href={`/tools/token-check?token=${token}`} className="underline underline-offset-2 hover:text-ink">
                    Check this token&apos;s safety
                  </Link>
                )}
              </p>
            </Panel>
            <Panel title={toFiat ? "In other currencies" : `1 ${sym} in other currencies`} pad={false}>
              <ul className="divide-y divide-line text-sm">
                {others.map((f) => {
                  const v = toFiat ? amount * t.data!.priceUsd * f.perUsd : null;
                  return (
                    <li key={f.code}>
                      <button onClick={() => setCur(f.code)} className="flex w-full items-center justify-between px-4 py-2 text-left hover:bg-sunken">
                        <span className="text-ink-2">{f.name}</span>
                        <span className="num">{money(v ?? t.data!.priceUsd * f.perUsd, f.code)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          </div>

          <ShowData
            sources={[
              `/onchain/simple/networks/solana/token_price/${token}?include_24hr_price_change=true`,
              `/onchain/networks/solana/tokens/${token}`,
              "/exchange_rates",
              ...(t.data.historySource ? [t.data.historySource] : []),
            ]}
          />
        </>
      )}
    </div>
  );
}
