"use client";

import { useMemo, useState } from "react";
import { TokenAvatar, TokenPicker } from "@/components/TokenPicker";
import { LineChart, type Series } from "@/components/LineChart";
import { Answer, ErrorState, Field, Input, LoadingRows, Notice, Panel, Segmented, ShareButton, ShowData, Stat, Toggle, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { isSolAddress, usd } from "@/lib/cg";
import { getToken } from "@/lib/onchain";
import { getDailyPrices, priceAt, type PricePoint } from "@/lib/history";
import { dca, type Plan } from "@/lib/dca";

const DAY = 86_400_000;
const axisUsd = (v: number) =>
  v >= 1000 ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(v) : usd(v).replace(/\.00$/, "");
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const nice = (t: number) => new Date(t).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

async function load(address: string, fromMs: number) {
  const token = await getToken(address);
  const start = fromMs - 2 * DAY;
  const [main, sol, btc] = await Promise.allSettled([
    getDailyPrices(token, start),
    getDailyPrices({ address: "So11111111111111111111111111111111111111112", coingeckoId: "solana" }, start),
    getDailyPrices({ address: "", coingeckoId: "bitcoin" }, start),
  ]);
  if (main.status === "rejected") throw main.reason;
  return {
    token,
    main: main.value,
    sol: sol.status === "fulfilled" ? sol.value.points : [],
    btc: btc.status === "fulfilled" ? btc.value.points : [],
  };
}

/** Value of `amount` USD invested at the first price on/after `from`, through `to`. */
function track(points: PricePoint[], from: number, to: number, amount: number) {
  const buy = priceAt(points, from);
  if (!buy) return null;
  const units = amount / buy.p;
  const path = points.filter((p) => p.t >= buy.t && p.t <= to + DAY).map((p) => ({ t: p.t, v: units * p.p }));
  return { buy, units, path };
}

export default function IfIHadBought() {
  const [today] = useState(() => Date.now());
  const [token, setToken] = useQueryState("token");
  const [date, setDate] = useQueryState("date", iso(today - 365 * DAY));
  const [amountParam, setAmountParam] = useQueryState("amount", "1000");
  const [compare, setCompare] = useQueryState("compare", "1");
  const [scale, setScale] = useQueryState("scale", "auto");
  const [plan, setPlan] = useQueryState("plan", "once");
  const repeat = plan === "weekly" || plan === "monthly" ? (plan as Plan) : null;
  const [amountText, setAmountText] = useState(amountParam);
  const amount = Number(amountText.replace(/,/g, ""));
  const validAmount = Number.isFinite(amount) && amount > 0;
  const fromMs = Date.parse(`${date}T00:00:00Z`);
  const validDate = Number.isFinite(fromMs) && fromMs < today - DAY && fromMs >= Date.parse("2013-04-28");
  const valid = isSolAddress(token) && validDate;
  // Coarse fetch key: re-fetch only when token or date changes; amount is pure maths.
  const { data, error, loading, retry } = useFetch(valid ? `ihb:${token}:${date}` : null, () => load(token, fromMs));

  const r = useMemo(() => {
    if (!data || !validAmount) return null;
    const main = track(data.main.points, fromMs, today, amount);
    if (!main || main.path.length < 2) return null;
    const last = main.path[main.path.length - 1];
    let peak = main.path[0];
    let trough = main.path[0];
    let maxDd = 0;
    let runPeak = main.path[0].v;
    for (const p of main.path) {
      if (p.v > peak.v) peak = p;
      if (p.v < trough.v) trough = p;
      runPeak = Math.max(runPeak, p.v);
      maxDd = Math.max(maxDd, (runPeak - p.v) / runPeak);
    }
    const sol = track(data.sol, main.buy.t, today, amount);
    const btc = track(data.btc, main.buy.t, today, amount);
    const lateStart = main.buy.t - fromMs > 2 * DAY;
    return { main, last, peak, trough, maxDd, sol, btc, lateStart, changePct: (last.v / amount - 1) * 100 };
  }, [data, fromMs, amount, validAmount, today]);

  // Big swings (a 10× pump or a 90% crash) flatten everything else on a linear axis.
  const logScale = scale === "log" || (scale === "auto" && !!r && r.peak.v / r.trough.v > 10);
  const series: Series[] = r
    ? [
        { id: "token", label: data!.token.symbol, points: r.main.path, tone: "primary" },
        ...(compare === "1" && r.sol && data!.token.address !== "So11111111111111111111111111111111111111112" ? [{ id: "sol", label: "SOL", points: r.sol.path, tone: "ink" as const, dash: "6 4" }] : []),
        ...(compare === "1" && r.btc ? [{ id: "btc", label: "BTC", points: r.btc.path, tone: "muted" as const, dash: "2 3" }] : []),
        ...(compare === "1" ? [{ id: "cash", label: "Cash", points: [r.main.path[0], r.last].map((p) => ({ t: p.t, v: amount })), tone: "faint" as const }] : []),
      ]
    : [];

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 card p-4 sm:p-5 lg:grid-cols-[2fr_1fr_1fr]">
        <div className="flex flex-wrap items-center justify-between gap-3 lg:col-span-3">
          <Segmented
            value={plan}
            onChange={setPlan}
            options={[
              { id: "once", label: "One purchase" },
              { id: "weekly", label: "Every week" },
              { id: "monthly", label: "Every month" },
            ]}
          />
          {repeat && <p className="text-[13px] text-ink-3">Dollar-cost averaging: the same amount on a schedule, from the start date to today.</p>}
        </div>
        <Field label="Token">
          <TokenPicker value={token} onSelect={setToken} autoFocus={!token} />
        </Field>
        <Field label={repeat ? "Starting on" : "Bought on"} error={date && !validDate ? "Pick a date in the past." : null}>
          <Input type="date" value={date} max={iso(today - DAY)} min="2013-04-28" onChange={(e) => e.target.value && setDate(e.target.value)} />
          <div className="mt-2 flex flex-wrap gap-1">
            {[
              ["1M", 30],
              ["6M", 182],
              ["1Y", 365],
              ["2Y", 730],
            ].map(([l, d]) => (
              <button key={l} onClick={() => setDate(iso(today - (d as number) * DAY))} className="num rounded-md border-[1.5px] border-line-strong bg-surface px-1.5 py-0.5 text-[12px] text-ink-2 hover:border-edge hover:bg-brand hover:text-brand-ink">
                {l}
              </button>
            ))}
          </div>
        </Field>
        <Field label={repeat ? `Each ${plan === "weekly" ? "week" : "month"} (USD)` : "Amount (USD)"} error={amountText && !validAmount ? "Enter an amount above 0." : null}>
          <Input
            mono
            inputMode="decimal"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            onBlur={() => validAmount && setAmountParam(String(amount))}
          />
          <div className="mt-2 flex flex-wrap gap-1">
            {[100, 1000, 10000].map((a) => (
              <button
                key={a}
                onClick={() => {
                  setAmountText(String(a));
                  setAmountParam(String(a));
                }}
                className="num rounded-md border-[1.5px] border-line-strong bg-surface px-1.5 py-0.5 text-[12px] text-ink-2 hover:border-edge hover:bg-brand hover:text-brand-ink"
              >
                ${a.toLocaleString()}
              </button>
            ))}
          </div>
        </Field>
      </div>

      {!token && <p className="text-sm text-ink-3">Pick a token to start. Dead tokens work too: Coingecko keeps their price history.</p>}
      {loading && <LoadingRows rows={5} />}
      {error && <ErrorState title="Couldn't load price history" message={error} onRetry={retry} />}
      {data && !r && !repeat && !loading && <ErrorState title="Not enough price history for this date" message="Try a more recent date. Long-tail tokens only have history since their first pool." />}

      {data && repeat && validAmount && <DcaView data={data} from={fromMs} today={today} amount={amount} plan={repeat} compare={compare === "1"} />}

      {data && r && !repeat && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
              <TokenAvatar src={data.token.image} symbol={data.token.symbol} size={36} />
              <Answer tone={r.changePct >= 0 ? "good" : "bad"}>
                {usd(amount)} of {data.token.symbol} on {nice(r.main.buy.t)} would be worth {usd(r.last.v)} today ({r.changePct >= 0 ? "+" : ""}
                {r.changePct.toFixed(r.changePct > -1 && r.changePct < 1 ? 2 : 0)}%).
              </Answer>
            </div>
            <ShareButton />
          </div>
          {r.lateStart && <Notice tone="neutral">{data.token.symbol} had no price on that date, so this uses its first trading day, {nice(r.main.buy.t)}.</Notice>}

          <div className="grid grid-cols-2 gap-4 card p-4 sm:grid-cols-4">
            <Stat label="You'd hold" value={`${r.main.units >= 1e6 ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(r.main.units) : r.main.units.toLocaleString("en-US", { maximumFractionDigits: r.main.units > 100 ? 0 : 4 })} ${data.token.symbol}`} sub={`bought at ${usd(r.main.buy.p)}`} />
            <Stat label="Best moment to sell" value={usd(r.peak.v)} sub={nice(r.peak.t)} tone="good" />
            <Stat label="Lowest point" value={usd(r.trough.v)} sub={nice(r.trough.t)} tone={r.trough.v < amount ? "bad" : undefined} />
            <Stat label="Worst drop from a high" value={`−${(r.maxDd * 100).toFixed(0)}%`} sub="max drawdown" />
          </div>

          <Panel
            title="Value over time"
            action={
              <div className="flex flex-wrap items-center gap-4">
                <Toggle checked={compare === "1"} onChange={(v) => setCompare(v ? "1" : "0")} label="Compare" />
                <Toggle checked={logScale} onChange={(v) => setScale(v ? "log" : "linear")} label="Log scale" />
              </div>
            }
          >
            <LineChart
              series={series}
              format={axisUsd}
              reference={{ v: amount, label: "You put in" }}
              markers={(r.peak.t - r.main.buy.t) / Math.max(1, r.last.t - r.main.buy.t) > 0.06 && r.peak.t !== r.last.t ? [{ t: r.peak.t, label: "Peak" }] : []}
              log={logScale}
              ariaLabel={`Value of ${usd(amount)} in ${data.token.symbol} from ${nice(r.main.buy.t)} to today`}
            />
          </Panel>

          {compare === "1" && (
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: data.token.symbol, v: r.last.v, primary: true },
                ...(r.sol && data.token.address !== "So11111111111111111111111111111111111111112" ? [{ label: "SOL instead", v: r.sol.path.at(-1)?.v ?? amount, primary: false }] : []),
                ...(r.btc ? [{ label: "BTC instead", v: r.btc.path.at(-1)?.v ?? amount, primary: false }] : []),
              ].map((c) => (
                <div key={c.label} className={cx("rounded-lg border-2 bg-surface p-4", c.primary ? "border-edge shadow-hard-sm" : "border-line-strong")}>
                  <p className="eyebrow text-ink-3">{c.label}</p>
                  <p className="headline text-xl">{usd(c.v)}</p>
                  <p className={cx("num text-[13px]", c.v >= amount ? "text-accent" : "text-danger")}>
                    {c.v >= amount ? "+" : ""}
                    {((c.v / amount - 1) * 100).toFixed(0)}%
                  </p>
                </div>
              ))}
            </div>
          )}

          <p className="text-[12px] text-ink-3">Daily closing prices from Coingecko. Ignores fees, slippage and taxes. Past performance isn&apos;t a prediction.</p>
          <ShowData sources={[data.main.source, "/coins/solana/market_chart/range", "/coins/bitcoin/market_chart/range"]} raw={r.main.path.map((p) => ({ date: iso(p.t), value_usd: Number(p.v.toFixed(2)) }))} />
        </>
      )}
    </div>
  );
}

type Loaded = Awaited<ReturnType<typeof load>>;

function DcaView({ data, from, today, amount, plan, compare }: { data: Loaded; from: number; today: number; amount: number; plan: Plan; compare: boolean }) {
  const res = useMemo(() => {
    const main = dca(data.main.points, from, today, amount, plan);
    if (!main || main.path.length < 2) return null;
    const isSol = data.token.address === "So11111111111111111111111111111111111111112";
    return {
      main,
      sol: isSol ? null : dca(data.sol, main.buys[0].t, today, amount, plan),
      btc: dca(data.btc, main.buys[0].t, today, amount, plan),
      // The same total, all on day one.
      lump: track(data.main.points, main.buys[0].t, today, main.invested),
    };
  }, [data, from, today, amount, plan]);

  if (!res) return <ErrorState title="Not enough price history for this plan" message="Try a more recent start date." />;
  const { main } = res;
  const t = data.token.symbol;
  const gain = (main.value / main.invested - 1) * 100;
  const nowPrice = data.main.points.at(-1)?.p ?? 0;
  const every = plan === "weekly" ? "every week" : "every month";
  const series: Series[] = [
    { id: "token", label: `${t} plan`, points: main.path.map((p) => ({ t: p.t, v: p.v })), tone: "primary" },
    { id: "in", label: "Put in", points: main.path.map((p) => ({ t: p.t, v: p.invested })), tone: "faint" },
    ...(compare && res.sol ? [{ id: "sol", label: "SOL plan", points: res.sol.path.map((p) => ({ t: p.t, v: p.v })), tone: "ink" as const, dash: "6 4" }] : []),
    ...(compare && res.btc ? [{ id: "btc", label: "BTC plan", points: res.btc.path.map((p) => ({ t: p.t, v: p.v })), tone: "muted" as const, dash: "2 3" }] : []),
  ];
  const lumpValue = res.lump?.path.at(-1)?.v ?? null;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
          <TokenAvatar src={data.token.image} symbol={t} size={36} />
          <Answer tone={gain >= 0 ? "good" : "bad"}>
            {usd(amount)} of {t} {every} since {nice(main.buys[0].t)} ({main.buys.length} buys, {usd(main.invested)} in total) would be worth {usd(main.value)} today (
            {gain >= 0 ? "+" : ""}
            {gain.toFixed(Math.abs(gain) < 1 ? 2 : 0)}%).
          </Answer>
        </div>
        <ShareButton />
      </div>

      <div className="grid grid-cols-2 gap-4 card p-4 sm:grid-cols-4">
        <Stat label="Put in" value={usd(main.invested)} sub={`${main.buys.length} buys of ${usd(amount)}`} />
        <Stat label="Worth now" value={usd(main.value)} tone={main.value >= main.invested ? "good" : "bad"} sub={`${usd(main.value - main.invested)}`} />
        <Stat label="Your average price" value={usd(main.avgPrice)} sub={`now ${usd(nowPrice)}`} tone={nowPrice >= main.avgPrice ? "good" : "bad"} />
        <Stat
          label="All on day one instead"
          value={lumpValue != null ? usd(lumpValue) : "—"}
          sub={lumpValue != null ? `${usd(main.invested)} at once: ${lumpValue > main.value ? "better" : "worse"} than the plan` : undefined}
        />
      </div>

      <Panel title="Value over time">
        <LineChart series={series} format={axisUsd} ariaLabel={`Value of buying ${usd(amount)} of ${t} ${every} since ${nice(main.buys[0].t)}`} />
      </Panel>

      {compare && (
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: `${t} plan`, v: main.value, primary: true },
            ...(res.sol ? [{ label: "Same plan in SOL", v: res.sol.value, primary: false }] : []),
            ...(res.btc ? [{ label: "Same plan in BTC", v: res.btc.value, primary: false }] : []),
          ].map((c) => (
            <div key={c.label} className={cx("rounded-lg border-2 bg-surface p-4", c.primary ? "border-edge shadow-hard-sm" : "border-line-strong")}>
              <p className="eyebrow text-ink-3">{c.label}</p>
              <p className="headline text-xl">{usd(c.v)}</p>
              <p className={cx("num text-[13px]", c.v >= main.invested ? "text-accent" : "text-danger")}>
                {c.v >= main.invested ? "+" : ""}
                {((c.v / main.invested - 1) * 100).toFixed(0)}%
              </p>
            </div>
          ))}
        </div>
      )}

      <p className="text-[12px] text-ink-3">Each buy uses that day&apos;s closing price from Coingecko. Ignores fees, slippage and taxes. Past performance isn&apos;t a prediction.</p>
      <ShowData sources={[data.main.source]} raw={main.buys.map((b) => ({ date: iso(b.t), price_usd: b.p, units: b.units }))} />
    </>
  );
}
