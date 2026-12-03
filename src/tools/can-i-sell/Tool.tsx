"use client";

import { toRaw } from "@/lib/amount";
import { useState } from "react";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Wallet } from "lucide-react";
import { TokenAvatar, TokenPicker } from "@/components/TokenPicker";
import { Answer, ErrorState, Field, Input, LoadingRows, Notice, Panel, Segmented, ShareButton, ShowData, Stat, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { cg, isSolAddress, num, usd } from "@/lib/cg";
import { getToken, type TokenSummary } from "@/lib/onchain";
import { getQuote, isNoRoute, type JupQuote } from "@/lib/jupiter";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const WSOL = "So11111111111111111111111111111111111111112";
const OUT = { usdc: { mint: USDC, decimals: 6, symbol: "USDC" }, sol: { mint: WSOL, decimals: 9, symbol: "SOL" } } as const;
const LADDER_USD = [100, 1_000, 5_000, 25_000, 100_000, 500_000];

type Quoted = { usdIn: number; usdOut: number; loss: number; quote: JupQuote };

async function quoteUsd(token: TokenSummary, out: (typeof OUT)[keyof typeof OUT], outUsd: number, raw: bigint): Promise<Quoted> {
  const q = await getQuote(token.address, raw, { outputMint: out.mint, slippageBps: 100 });
  const usdIn = (Number(raw) / 10 ** token.decimals) * token.priceUsd;
  const usdOut = (Number(q.outAmount) / 10 ** out.decimals) * outUsd;
  return { usdIn, usdOut, loss: usdIn > 0 ? 1 - usdOut / usdIn : 0, quote: q };
}

async function load(address: string, raw: bigint | null, outKey: keyof typeof OUT, sizeUsd: number | null) {
  const out = OUT[outKey];
  const [token, prices] = await Promise.all([
    getToken(address),
    cg<{ data: { attributes: { token_prices: Record<string, string> } } }>(`onchain/simple/networks/solana/token_price/${address},${out.mint}`),
  ]);
  const live = num(prices.data.attributes.token_prices[address]);
  if (live) token.priceUsd = live;
  const outUsd = num(prices.data.attributes.token_prices[out.mint]) || (outKey === "usdc" ? 1 : 0);
  if (!token.priceUsd) throw new Error("Coingecko has no market price for this token, so there's nothing to compare a sale against.");
  if (token.address === out.mint) throw new Error(`Pick a different "receive" token than the one you're selling.`);

  const rawFor = (usdAmount: number) => BigInt(Math.max(1, Math.floor((usdAmount / token.priceUsd) * 10 ** token.decimals)));
  const mainRaw = raw ?? (sizeUsd ? rawFor(sizeUsd) : null);
  const [main, ...ladder] = await Promise.allSettled([
    mainRaw ? quoteUsd(token, out, outUsd, mainRaw) : Promise.reject(new Error("no amount")),
    ...LADDER_USD.map((u) => quoteUsd(token, out, outUsd, rawFor(u))),
  ]);
  return {
    token,
    outUsd,
    main: main.status === "fulfilled" ? main.value : null,
    mainError: main.status === "rejected" && mainRaw ? (main.reason instanceof Error ? main.reason.message : String(main.reason)) : null,
    /** True only when Jupiter definitively found no route; otherwise the quote just failed. */
    mainNoRoute: main.status === "rejected" && isNoRoute(main.reason),
    ladder: ladder.map((l, i) => ({ usd: LADDER_USD[i], q: l.status === "fulfilled" ? l.value : null, noRoute: l.status === "rejected" && isNoRoute(l.reason) })),
  };
}

/** Largest sale (USD) whose loss stays under `limit`, interpolated between ladder steps. */
function maxUnder(ladder: { usd: number; q: Quoted | null; noRoute: boolean }[], limit: number): number | null {
  let prev: { usd: number; loss: number } | null = null;
  for (const step of ladder) {
    if (!step.q && !step.noRoute) continue; // this rung's quote failed: no evidence either way
    if (!step.q) return prev?.usd ?? null;
    if (step.q.loss > limit) {
      if (!prev) return null;
      const f = (limit - prev.loss) / (step.q.loss - prev.loss);
      return prev.usd + Math.max(0, Math.min(1, f)) * (step.usd - prev.usd);
    }
    prev = { usd: step.usd, loss: step.q.loss };
  }
  return prev ? Infinity : null;
}

export default function CanISell() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [token, setToken] = useQueryState("token");
  const [amount, setAmount] = useQueryState("amount", "1000");
  const [unit, setUnit] = useQueryState("unit", "usd");
  const [out, setOut] = useQueryState("out", "usdc");
  const [text, setText] = useState(amount);
  const [balErr, setBalErr] = useState<string | null>(null);
  const outKey = (out === "sol" ? "sol" : "usdc") as keyof typeof OUT;

  const meta = useFetch(isSolAddress(token) ? `meta:${token}` : null, () => getToken(token));
  const decimals = meta.data?.decimals;
  const raw = unit === "token" && decimals != null ? toRaw(amount, decimals) : null;
  const sizeUsd = unit === "usd" ? Number(amount) : null;
  const validAmount = unit === "token" ? raw != null && raw > BigInt(0) : sizeUsd != null && Number.isFinite(sizeUsd) && sizeUsd > 0;
  const key = isSolAddress(token) && validAmount && (unit === "usd" || decimals != null) ? `sell:${token}:${amount}:${unit}:${outKey}` : null;
  const { data, error, loading, retry } = useFetch(key, () => load(token, raw, outKey, sizeUsd));

  const useBalance = async () => {
    if (!publicKey || !isSolAddress(token)) return;
    setBalErr(null);
    try {
      const r = await connection.getParsedTokenAccountsByOwner(publicKey, { mint: new PublicKey(token) });
      const total = r.value.reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount), BigInt(0));
      const dec = r.value[0]?.account.data.parsed.info.tokenAmount.decimals ?? decimals ?? 0;
      if (total === BigInt(0)) return setBalErr("Your wallet doesn't hold this token.");
      const s = total.toString().padStart(dec + 1, "0");
      const v = dec ? `${s.slice(0, -dec)}.${s.slice(-dec)}`.replace(/\.?0+$/, "") : s;
      setUnit("token");
      setText(v);
      setAmount(v);
    } catch (e) {
      setBalErr(e instanceof Error ? e.message : String(e));
    }
  };

  const sym = data?.token.symbol ?? meta.data?.symbol ?? "";
  const m = data?.main;
  const tone = !m ? "bad" : m.loss < 0.01 ? "good" : m.loss < 0.05 ? "warn" : "bad";

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 rounded-lg border border-line bg-surface p-4 sm:p-5 lg:grid-cols-[1.6fr_1fr_auto]">
        <Field label="Token to sell">
          <TokenPicker value={token} onSelect={setToken} autoFocus={!token} />
        </Field>
        <Field label="Amount" error={text && !validAmount && (unit === "usd" || decimals != null) ? "Enter an amount above 0." : balErr}>
          <div className="flex gap-2">
            <Input
              mono
              inputMode="decimal"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={() => setAmount(text.trim())}
              onKeyDown={(e) => e.key === "Enter" && setAmount(text.trim())}
            />
            <Segmented
              value={unit === "token" ? "token" : "usd"}
              onChange={(v) => {
                setUnit(v);
                setAmount(text.trim());
              }}
              options={[
                { id: "usd", label: "USD" },
                { id: "token", label: sym || "Tokens" },
              ]}
            />
          </div>
          {publicKey && isSolAddress(token) && (
            <button onClick={useBalance} className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-ink-2 underline underline-offset-2 hover:text-ink">
              <Wallet className="size-3.5" aria-hidden /> Use my whole balance
            </button>
          )}
        </Field>
        <Field label="Receive">
          <Segmented
            value={outKey}
            onChange={setOut}
            options={[
              { id: "usdc", label: "USDC" },
              { id: "sol", label: "SOL" },
            ]}
          />
        </Field>
      </div>

      {!token && <p className="text-sm text-ink-3">Pick a token. Tailkit asks Jupiter, Solana&apos;s main swap router, for a real quote and compares it with Coingecko&apos;s market price.</p>}
      {loading && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-3">Getting live quotes at 7 sale sizes…</p>
          <LoadingRows rows={5} />
        </div>
      )}
      {(error || meta.error) && <ErrorState title="Couldn't check this sale" message={error ?? meta.error ?? undefined} onRetry={error ? retry : meta.retry} />}

      {data && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <TokenAvatar src={data.token.image} symbol={sym} size={36} />
              <Answer tone={tone}>
                {m
                  ? `Selling ${usd(m.usdIn)} of ${sym} gets you ${usd(m.usdOut)} in ${OUT[outKey].symbol}, ${m.loss > 0.0005 ? `${(m.loss * 100).toFixed(m.loss < 0.1 ? 2 : 1)}% below the market price` : "right at the market price"}.`
                  : data.mainNoRoute || !data.mainError
                    ? `No route can sell ${sym} right now.`
                    : `Couldn't get a live quote from Jupiter just now. Try again in a moment.`}
              </Answer>
            </div>
            <ShareButton />
          </div>

          {!m && (
            <Notice tone="bad">
              Jupiter found no way to sell this amount{data.mainError ? ` (${data.mainError})` : ""}. Either there&apos;s no liquidity left, or the token blocks selling.{" "}
              <Link href={`/tools/token-check?token=${token}`} className="underline underline-offset-2">
                Run a safety check
              </Link>
            </Notice>
          )}

          {m && (
            <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-4">
              <Stat label="Market value" value={usd(m.usdIn)} sub={`at ${usd(data.token.priceUsd)} (Coingecko)`} />
              <Stat label="You'd receive" value={usd(m.usdOut)} sub={`${(Number(m.quote.outAmount) / 10 ** OUT[outKey].decimals).toLocaleString("en-US", { maximumFractionDigits: 4 })} ${OUT[outKey].symbol}`} />
              <Stat label="Lost to the sale" value={`${(m.loss * 100).toFixed(2)}%`} sub={usd(Math.max(0, m.usdIn - m.usdOut))} tone={tone} />
              <Stat label="Route" value={<span className="text-base">{[...new Set(m.quote.routePlan.map((r) => r.swapInfo.label ?? "?"))].join(" → ")}</span>} sub={`${m.quote.routePlan.length} hop${m.quote.routePlan.length > 1 ? "s" : ""}`} />
            </div>
          )}

          <Panel title="How big a sale can the market take?">
            <div className="grid gap-4 sm:grid-cols-3">
              {[0.01, 0.03, 0.05].map((lim) => {
                const v = maxUnder(data.ladder, lim);
                return (
                  <div key={lim} className="rounded-md bg-sunken p-3">
                    <p className="text-[12px] text-ink-3">Largest sale losing under {lim * 100}%</p>
                    <p className="num text-lg font-medium">{v == null ? "Under $100" : v === Infinity ? `Over ${usd(LADDER_USD.at(-1)!, { compact: true })}` : `≈ ${usd(v, { compact: true })}`}</p>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[12px] text-ink-3">
                    <th className="py-2 font-medium">If you sell</th>
                    <th className="py-2 text-right font-medium">You get</th>
                    <th className="py-2 text-right font-medium">Lost</th>
                    <th className="w-1/3 py-2 pl-4 font-medium" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.ladder.map(({ usd: u, q, noRoute }) => (
                    <tr key={u}>
                      <td className="num py-2">{usd(u, { compact: true })}</td>
                      <td className="num py-2 text-right">{q ? usd(q.usdOut) : <span className="text-ink-3">{noRoute ? "no route" : "quote failed"}</span>}</td>
                      <td className={cx("num py-2 text-right", q && (q.loss < 0.01 ? "text-accent" : q.loss < 0.05 ? "text-warn" : "text-danger"))}>{q ? `${(q.loss * 100).toFixed(2)}%` : "—"}</td>
                      <td className="py-2 pl-4">
                        {q && (
                          <div className="h-1.5 rounded-full bg-sunken" aria-hidden>
                            <div className={cx("h-1.5 rounded-full", q.loss < 0.01 ? "bg-accent" : q.loss < 0.05 ? "bg-warn" : "bg-danger")} style={{ width: `${Math.min(100, Math.max(2, q.loss * 100 * 2))}%` }} />
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[12px] text-ink-3">
              &quot;Lost&quot; compares Jupiter&apos;s live quote with Coingecko&apos;s market price: price impact plus fees. Quotes change by the second; real fills can differ. This is a quote only: nothing is signed or sent.
            </p>
          </Panel>

          {m && m.loss > 0.05 && data.ladder[0].q && data.ladder[0].q.loss < 0.02 && (
            <Notice tone="neutral">Splitting the sale into smaller pieces over time usually loses less. Under {usd(maxUnder(data.ladder, 0.01) ?? 100, { compact: true })} per sale stays below 1%.</Notice>
          )}
          <ShowData
            sources={[`/onchain/simple/networks/solana/token_price/${token},${OUT[outKey].mint}`, `/onchain/networks/solana/tokens/${token}`, "Jupiter lite-api /swap/v1/quote (7 sizes)"]}
          />
        </>
      )}
    </div>
  );
}
