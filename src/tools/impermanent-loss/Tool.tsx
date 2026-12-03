"use client";

import { useMemo, useState } from "react";
import { TokenPicker } from "@/components/TokenPicker";
import { LineChart } from "@/components/LineChart";
import { Answer, Badge, ErrorState, Field, Input, LoadingRows, Notice, Panel, Segmented, ShareButton, ShowData, Stat, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { ago, isSolAddress, short, usd } from "@/lib/cg";
import { getPool, getPoolDaily, getTokenPools, isSuspiciousPool, type Pool } from "@/lib/onchain";
import { defaultFee, feeFromName, ilFullRange, position } from "@/lib/il";
import { getPoolFee } from "@/lib/pool-fee";
import { useConnection } from "@solana/wallet-adapter-react";

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const nice = (t: number) => new Date(t).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
const signedPct = (n: number, d = 2) => `${n > 0 ? "+" : ""}${n.toFixed(d)}%`;
const signedUsd = (n: number) => `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}`;
const pairOf = (name: string) => {
  const [a, b] = name.split("/").map((x) => x.trim().replace(/\s+\d.*%$/, ""));
  return { a: a || "A", b: b || "B" };
};

export default function ImpermanentLoss() {
  const [mode, setMode] = useQueryState("mode", "pool");
  return (
    <div className="flex flex-col gap-6">
      <Segmented
        value={mode === "whatif" ? "whatif" : "pool"}
        onChange={setMode}
        options={[
          { id: "pool", label: "A real pool" },
          { id: "whatif", label: "What if prices move" },
        ]}
      />
      {mode === "whatif" ? <WhatIf /> : <RealPool />}
    </div>
  );
}

/* ---------------------------------- Range ---------------------------------- */

function RangeControl({ range, setRange, lo, setLo, hi, setHi }: { range: string; setRange: (v: string) => void; lo: string; setLo: (v: string) => void; hi: string; setHi: (v: string) => void }) {
  return (
    <Field label="Liquidity range" hint={range === "custom" ? "Percent below and above the entry price." : "Classic AMM: liquidity at every price."}>
      <Segmented
        size="sm"
        value={range === "custom" ? "custom" : "full"}
        onChange={setRange}
        options={[
          { id: "full", label: "Full range" },
          { id: "custom", label: "Concentrated" },
        ]}
      />
      {range === "custom" && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Input mono inputMode="decimal" aria-label="Lower bound percent" value={lo} onChange={(e) => setLo(e.target.value)} placeholder="−20" />
          <Input mono inputMode="decimal" aria-label="Upper bound percent" value={hi} onChange={(e) => setHi(e.target.value)} placeholder="+20" />
        </div>
      )}
    </Field>
  );
}

function rangeFor(range: string, lo: string, hi: string, p0: number) {
  if (range !== "custom") return undefined;
  const l = Number(lo);
  const h = Number(hi);
  if (!Number.isFinite(l) || !Number.isFinite(h) || l >= 0 || l <= -99.9 || h <= 0) return null; // invalid
  return { pa: p0 * (1 + l / 100), pb: p0 * (1 + h / 100) };
}

/* -------------------------------- Real pool -------------------------------- */

async function loadPool(address: string, fromMs: number) {
  const pool = await getPool(address);
  if (!pool.baseToken || !pool.quoteToken) throw new Error("This pool is missing token details.");
  const days = Math.ceil((Date.now() - fromMs) / DAY) + 2;
  const [base, quote] = await Promise.all([getPoolDaily(address, pool.baseToken, days), getPoolDaily(address, pool.quoteToken, days)]);
  return { pool, base, quote };
}

function RealPool() {
  const { connection } = useConnection();
  const [today] = useState(() => Date.now());
  const [token, setToken] = useQueryState("token");
  const [poolAddr, setPoolAddr] = useQueryState("pool");
  const [from, setFrom] = useQueryState("from", iso(today - 30 * DAY));
  const [amountText, setAmountText] = useQueryState("amount", "1000");
  const [feeText, setFeeText] = useQueryState("fee");
  const [range, setRange] = useQueryState("range", "full");
  const [lo, setLo] = useQueryState("lo", "-20");
  const [hi, setHi] = useQueryState("hi", "20");
  const [paste, setPaste] = useState("");

  const pools = useFetch(isSolAddress(token) && !poolAddr ? `ilpools:${token}` : null, () => getTokenPools(token));
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const validFrom = Number.isFinite(fromMs) && fromMs <= today - DAY;
  const amount = Number(amountText);
  const validAmount = Number.isFinite(amount) && amount > 0;
  const { data, error, loading, retry } = useFetch(isSolAddress(poolAddr) && validFrom ? `ilpool:${poolAddr}:${from}` : null, () => loadPool(poolAddr, fromMs));

  const chainFee = useFetch(isSolAddress(poolAddr) ? `fee:${poolAddr}` : null, () => getPoolFee(connection, poolAddr));
  const guessFee = data ? +((feeFromName(data.pool.name) ?? defaultFee(data.pool.dex)) * 0.85).toFixed(4) : 0.2;
  const fee = feeText !== "" ? Number(feeText) : chainFee.data ? +chainFee.data.lpPct.toFixed(5) : guessFee;
  const feeHint =
    feeText !== ""
      ? "Your value."
      : chainFee.data
        ? `${chainFee.data.totalPct}% charged, ${+chainFee.data.lpPct.toFixed(4)}% to LPs. ${chainFee.data.source}.`
        : chainFee.loading
          ? "Reading the fee from the pool…"
          : "Typical LP share for this DEX. Edit if you know it.";
  const validFee = Number.isFinite(fee) && fee >= 0 && fee < 10;

  const result = useMemo(() => {
    if (!data || !validAmount || !validFee || chainFee.loading) return null;
    const quoteBy = new Map(data.quote.map((c) => [Math.floor(c.t / DAY), c]));
    const rows = data.base
      .filter((c) => c.t >= fromMs - DAY / 2)
      .map((c) => ({ t: c.t, baseUsd: c.close, quoteUsd: quoteBy.get(Math.floor(c.t / DAY))?.close ?? 0, volume: c.volume }))
      .filter((r) => r.baseUsd > 0 && r.quoteUsd > 0);
    if (rows.length < 2) return null;
    const first = rows[0];
    const p0 = first.baseUsd / first.quoteUsd;
    const rg = rangeFor(range, lo, hi, p0);
    if (rg === null) return { invalidRange: true as const };
    const depositB = amount / first.quoteUsd;
    const share = data.pool.reserveUsd > 0 ? Math.min(1, amount / data.pool.reserveUsd) : 0;
    let fees = 0;
    let inRangeDays = 0;
    const path = rows.map((r, i) => {
      const p = r.baseUsd / r.quoteUsd;
      const pos = position(p0, p, depositB, rg);
      if (i > 0 && pos.inRange) {
        fees += r.volume * (fee / 100) * share;
        inRangeDays++;
      }
      return { t: r.t, hold: pos.holdValue * r.quoteUsd, lp: pos.lpValue * r.quoteUsd, lpFees: pos.lpValue * r.quoteUsd + fees, il: pos.il, inRange: pos.inRange, p };
    });
    const last = path[path.length - 1];
    const days = Math.max(1, (last.t - first.t) / DAY);
    return { path, last, p0, fees, days, share, inRangeDays, totalDays: rows.length - 1, start: first.t };
  }, [data, fromMs, amount, validAmount, fee, validFee, range, lo, hi, chainFee.loading]);

  const pair = data ? pairOf(data.pool.name) : null;

  return (
    <div className="flex flex-col gap-5">
      {!poolAddr && (
        <Panel title="Pick a pool">
          <div className="flex flex-col gap-4">
            <Field label="Search by token">
              <TokenPicker value={token} onSelect={setToken} />
            </Field>
            <form
              className="flex flex-col gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (isSolAddress(paste.trim())) setPoolAddr(paste.trim());
              }}
            >
              <label className="text-[13px] font-medium text-ink-2" htmlFor="pool-paste">
                Or paste a pool address
              </label>
              <Input id="pool-paste" mono value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Pool address" />
            </form>
            {pools.loading && <LoadingRows rows={4} />}
            {pools.error && <ErrorState title="Couldn't load pools" message={pools.error} onRetry={pools.retry} />}
            {pools.data && (
              <ul className="divide-y divide-line rounded-md border border-line">
                {[...pools.data]
                  .sort((a, b) => Number(isSuspiciousPool(a)) - Number(isSuspiciousPool(b)) || b.reserveUsd - a.reserveUsd)
                  .slice(0, 10)
                  .map((p) => (
                    <PoolRow key={p.address} p={p} onPick={() => setPoolAddr(p.address)} />
                  ))}
              </ul>
            )}
          </div>
        </Panel>
      )}

      {poolAddr && (
        <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{data?.pool.name ?? short(poolAddr)}</span>
            {data && <Badge>{data.pool.dex}</Badge>}
            {data && <span className="num text-ink-3">{usd(data.pool.reserveUsd, { compact: true })} liquidity</span>}
            <button className="ml-auto text-[13px] text-ink-3 underline underline-offset-2 hover:text-ink" onClick={() => setPoolAddr("")}>
              Change pool
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Deposit (USD)" error={!validAmount ? "Enter an amount above 0." : null}>
              <Input mono inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
            </Field>
            <Field label="Deposited on" error={!validFrom ? "Pick a past date." : null}>
              <Input type="date" value={from} max={iso(today - DAY)} min={data?.pool.createdAt?.slice(0, 10)} onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </Field>
            <Field label="LP fee (%)" hint={feeHint} error={!validFee ? "Enter a fee like 0.25." : null}>
              <Input mono inputMode="decimal" value={feeText === "" ? String(fee) : feeText} onChange={(e) => setFeeText(e.target.value)} />
            </Field>
            <RangeControl range={range} setRange={setRange} lo={lo} setLo={setLo} hi={hi} setHi={setHi} />
          </div>
        </div>
      )}

      {loading && <LoadingRows rows={5} />}
      {error && <ErrorState title="Couldn't load this pool" message={error} onRetry={retry} />}
      {data && result && "invalidRange" in result && <ErrorState title="Check the range" message="The lower bound must be below 0% (and above −99.9%), the upper bound above 0%." />}
      {data && !result && !loading && !chainFee.loading && <ErrorState title="Not enough history" message="This pool has no daily prices for that period. Try a later date." />}

      {data && result && !("invalidRange" in result) && pair && (
        <>
          {isSuspiciousPool(data.pool) && <Notice tone="warn">This pool reports far more liquidity than its trading supports, so the fee estimate is unreliable.</Notice>}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <Answer tone={result.last.lpFees >= result.last.hold ? "good" : "bad"}>
              {usd(amount)} in {pair.a}/{pair.b} since {nice(result.start)} would be {usd(result.last.lpFees)} with fees, {signedUsd(result.last.lpFees - result.last.hold)} vs just holding.
            </Answer>
            <ShareButton />
          </div>
          <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-4">
            <Stat label="Impermanent loss" value={signedPct(result.last.il * 100)} sub={signedUsd(result.last.lp - result.last.hold)} tone={result.last.il < -0.001 ? "bad" : undefined} />
            <Stat label="Fees earned (est.)" value={usd(result.fees)} sub={`${((result.fees / amount / result.days) * 365 * 100).toFixed(1)}% a year, pool average`} tone="good" />
            <Stat label="Net vs holding" value={signedUsd(result.last.lpFees - result.last.hold)} tone={result.last.lpFees >= result.last.hold ? "good" : "bad"} />
            <Stat label="Price move" value={signedPct((result.last.p / result.p0 - 1) * 100, 1)} sub={`${pair.a} in ${pair.b}`} />
          </div>
          {range === "custom" && (
            <Notice tone={result.inRangeDays < result.totalDays ? "warn" : "neutral"}>
              In range on {result.inRangeDays} of {result.totalDays} days{result.last.inRange ? "" : ", and out of range now: the position is entirely in one token and earns nothing"}.
            </Notice>
          )}
          <Panel title="Value over time">
            <LineChart
              series={[
                { id: "lpf", label: "LP + fees", points: result.path.map((p) => ({ t: p.t, v: p.lpFees })), tone: "primary" },
                { id: "hold", label: "Hold", points: result.path.map((p) => ({ t: p.t, v: p.hold })), tone: "ink", dash: "6 4" },
                { id: "lp", label: "LP, no fees", points: result.path.map((p) => ({ t: p.t, v: p.lp })), tone: "muted", dash: "2 3" },
              ]}
              format={(v) => usd(v).replace(/\.\d+$/, "")}
              reference={{ v: amount, label: "Deposit" }}
              ariaLabel={`LP value versus holding for ${data.pool.name}`}
            />
          </Panel>
          <p className="text-[12px] text-ink-3">
            Fees use the pool&apos;s average yield: each day&apos;s real volume × the LP fee × your deposit ÷ today&apos;s liquidity ({(result.share * 100).toFixed(4)}% of the pool)
            {range === "custom" ? ", counted only on days your range was active" : ""}.{" "}
            {/clmm|orca|meteora|whirl|dlmm/i.test(data.pool.dex)
              ? "This is a concentrated-liquidity pool: wide positions earn less than the average, tight in-range positions earn more. "
              : ""}
            Ignores farming rewards, rebalancing and transaction costs.
          </p>
          <ShowData
            sources={[`/onchain/networks/solana/pools/${poolAddr}`, `/onchain/networks/solana/pools/${poolAddr}/ohlcv/day?token=base`, `/onchain/networks/solana/pools/${poolAddr}/ohlcv/day?token=quote`]}
            raw={result.path.map((p) => ({ date: iso(p.t), hold: +p.hold.toFixed(2), lp: +p.lp.toFixed(2), lp_plus_fees: +p.lpFees.toFixed(2), il_pct: +(p.il * 100).toFixed(3) }))}
          />
        </>
      )}
    </div>
  );
}

function PoolRow({ p, onPick }: { p: Pool; onPick: () => void }) {
  const sus = isSuspiciousPool(p);
  return (
    <li>
      <button onClick={onPick} className={cx("flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left text-sm hover:bg-sunken", sus && "opacity-60")}>
        <span className="font-medium">{p.name}</span>
        <Badge>{p.dex}</Badge>
        {sus && <Badge tone="warn">Unbelievable liquidity</Badge>}
        <span className="num ml-auto text-[12px] text-ink-3">
          {usd(p.reserveUsd, { compact: true })} liq · {usd(p.volume24h, { compact: true })} vol{p.createdAt ? ` · ${ago(p.createdAt)}` : ""}
        </span>
      </button>
    </li>
  );
}

/* --------------------------------- What if --------------------------------- */

function WhatIf() {
  const [aText, setA] = useQueryState("a", "100");
  const [bText, setB] = useQueryState("b", "0");
  const [amountText, setAmount] = useQueryState("amount", "1000");
  const [aprText, setApr] = useQueryState("apr", "0");
  const [daysText, setDays] = useQueryState("days", "30");
  const [range, setRange] = useQueryState("range", "full");
  const [lo, setLo] = useQueryState("lo", "-20");
  const [hi, setHi] = useQueryState("hi", "20");

  const a = Number(aText);
  const b = Number(bText);
  const amount = Number(amountText);
  const apr = Number(aprText);
  const days = Number(daysText);
  const ok = [a, b, amount, apr, days].every(Number.isFinite) && a > -100 && b > -100 && amount > 0 && apr >= 0 && days >= 0;

  const out = useMemo(() => {
    if (!ok) return null;
    const ratio = (1 + a / 100) / (1 + b / 100);
    const rg = rangeFor(range, lo, hi, 1);
    if (rg === null) return { invalid: true as const };
    const pos = position(1, ratio, amount, rg);
    // Values are in token B at entry prices; scale by B's own price move to get USD.
    const bMove = 1 + b / 100;
    const hold = pos.holdValue * bMove;
    const lp = pos.lpValue * bMove;
    const fees = amount * (apr / 100) * (days / 365);
    const curve = Array.from({ length: 121 }, (_, i) => {
      const chg = -90 + i * 5; // −90% … +510%
      return { t: chg, v: position(1, 1 + chg / 100, 1, rg).il * 100 };
    });
    return { ratio, pos, hold, lp, fees, curve };
  }, [ok, a, b, amount, apr, days, range, lo, hi]);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
        <Field label="Token A price change (%)" hint="e.g. SOL goes from $100 to $200 = 100">
          <Input mono inputMode="decimal" value={aText} onChange={(e) => setA(e.target.value)} />
        </Field>
        <Field label="Token B price change (%)" hint="0 for a stablecoin like USDC">
          <Input mono inputMode="decimal" value={bText} onChange={(e) => setB(e.target.value)} />
        </Field>
        <Field label="Deposit (USD)">
          <Input mono inputMode="decimal" value={amountText} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Fee APR (%)" hint="What the pool advertises, if you want fees included">
          <Input mono inputMode="decimal" value={aprText} onChange={(e) => setApr(e.target.value)} />
        </Field>
        <Field label="Days in the pool">
          <Input mono inputMode="numeric" value={daysText} onChange={(e) => setDays(e.target.value)} />
        </Field>
        <RangeControl range={range} setRange={setRange} lo={lo} setLo={setLo} hi={hi} setHi={setHi} />
      </div>

      {!ok && <ErrorState title="Check the numbers" message="Price changes must be above −100%, the deposit above 0." />}
      {out && "invalid" in out && <ErrorState title="Check the range" message="The lower bound must be below 0% (and above −99.9%), the upper bound above 0%." />}
      {out && !("invalid" in out) && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <Answer tone={out.pos.il < -0.0001 ? "bad" : undefined}>
              Impermanent loss: {signedPct(out.pos.il * 100)}. You&apos;d have {usd(out.lp + out.fees)} instead of {usd(out.hold)} by holding
              {out.fees > 0 ? ` (fees included)` : ""}.
            </Answer>
            <ShareButton />
          </div>
          <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-4">
            <Stat label="If you held" value={usd(out.hold)} />
            <Stat label="In the pool" value={usd(out.lp)} sub="before fees" />
            <Stat label="Fees" value={usd(out.fees)} tone={out.fees > 0 ? "good" : undefined} />
            <Stat label="Net vs holding" value={signedUsd(out.lp + out.fees - out.hold)} tone={out.lp + out.fees >= out.hold ? "good" : "bad"} />
          </div>
          {out.fees > 0 && out.lp < out.hold && (
            <Notice tone="neutral">
              To break even you need fees of at least {usd(out.hold - out.lp)}, about {(((out.hold - out.lp) / amount) * (365 / Math.max(1, days)) * 100).toFixed(1)}% APR over {days} days.
            </Notice>
          )}
          {range === "custom" && !out.pos.inRange && <Notice tone="warn">The price left your range: the position is now 100% one token and earns no fees.</Notice>}
          <Panel title="Impermanent loss by price move">
            <LineChart
              series={[{ id: "il", label: "IL", points: out.curve, tone: "primary" }]}
              format={(v) => `${v.toFixed(v > -10 ? 1 : 0)}%`}
              xFormat={(x) => `${x > 0 ? "+" : ""}${Math.round(x)}%`}
              markers={out.ratio - 1 >= -0.9 && out.ratio - 1 <= 5.1 ? [{ t: (out.ratio - 1) * 100, label: "You" }] : []}
              ariaLabel="Impermanent loss for price moves from −90% to +510%"
            />
            <p className="mt-2 text-[12px] text-ink-3">Relative price move of token A against token B. What matters is how far the two drift apart, not the direction.</p>
          </Panel>
          <Panel title="Rule of thumb (full range)" pad={false}>
            <ul className="grid grid-cols-2 divide-line text-sm sm:grid-cols-4 [&>li]:border-b [&>li]:border-line">
              {[1.25, 1.5, 2, 3, 4, 5, 0.5, 0.25].map((r) => (
                <li key={r} className="flex justify-between px-4 py-2">
                  <span className="text-ink-2">{r >= 1 ? `${r}× up` : `${Math.round((1 - r) * 100)}% down`}</span>
                  <span className="num text-danger">{signedPct(ilFullRange(r) * 100, 1)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </>
      )}
    </div>
  );
}
