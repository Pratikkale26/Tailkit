"use client";

import { useMemo } from "react";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import { useConnection } from "@solana/wallet-adapter-react";
import { TokenAvatar } from "@/components/TokenPicker";
import { Answer, Badge, ErrorState, Field, Input, LoadingRows, Panel, ShareButton, ShowData, Stat, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { cg, usd } from "@/lib/cg";
import { LSTS, decodeStakePool, poolYield } from "@/lib/stake-pool";

type Market = { id: string; symbol: string; name: string; image?: string; current_price: number | null; market_cap: number | null; total_volume: number | null };

type Row = {
  id: string;
  mint: string;
  symbol: string;
  name: string;
  image?: string;
  apy: number | null;
  solPerToken: number;
  tvlSol: number;
  fee: number;
  premium: number | null;
  volume: number;
};

const SECONDS_PER_YEAR = 365 * 86_400;
const fmtPct = (n: number, d = 2) => `${(n * 100).toFixed(d)}%`;
const fmtSol = (n: number) => `${n >= 100 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toFixed(n >= 1 ? 3 : 4)} SOL`;

export default function StakingYield() {
  const { connection } = useConnection();
  const [amountRaw, setAmount] = useQueryState("sol", "10");
  const amount = Math.max(0, Number(amountRaw) || 0);

  const { data, error, loading, retry } = useFetch("lst-yields", async () => {
    const [markets, accounts, epoch, perf] = await Promise.all([
      cg<Market[]>("coins/markets", { vs_currency: "usd", ids: ["solana", ...LSTS.map((l) => l.id)].join(","), per_page: 50 }),
      connection.getMultipleAccountsInfo(LSTS.map((l) => new PublicKey(l.pool))),
      connection.getEpochInfo(),
      connection.getRecentPerformanceSamples(30).catch(() => []),
    ]);
    // Slot times change with network upgrades, so measure them instead of assuming 400ms.
    const slots = perf.reduce((a, s) => a + s.numSlots, 0);
    const secs = perf.reduce((a, s) => a + s.samplePeriodSecs, 0);
    const slotsPerSec = slots && secs ? slots / secs : 2.5;
    const epochsPerYear = (SECONDS_PER_YEAR * slotsPerSec) / epoch.slotsInEpoch;
    const byId = new Map(markets.map((m) => [m.id, m]));
    const solUsd = byId.get("solana")?.current_price ?? 0;

    const rows: Row[] = [];
    LSTS.forEach((l, i) => {
      const acc = accounts[i];
      if (!acc) return;
      let pool;
      try {
        pool = decodeStakePool(acc.data);
      } catch {
        return;
      }
      if (pool.poolMint !== l.mint) return; // never show a yield for the wrong token
      const y = poolYield(pool, epochsPerYear);
      const m = byId.get(l.id);
      const priceSol = m?.current_price && solUsd ? m.current_price / solUsd : null;
      rows.push({
        id: l.id,
        mint: l.mint,
        symbol: m?.symbol ? m.symbol.replace(/sol$/i, "SOL") : "?",
        name: m?.name ?? l.id,
        image: m?.image,
        apy: pool.lastUpdateEpoch >= BigInt(epoch.epoch - 1) ? y.apy : null,
        solPerToken: y.solPerToken,
        tvlSol: y.tvlSol,
        fee: pool.epochFee,
        premium: priceSol ? priceSol / y.solPerToken - 1 : null,
        volume: m?.total_volume ?? 0,
      });
    });
    rows.sort((a, b) => (b.apy ?? -1) - (a.apy ?? -1));
    return { rows, epoch: epoch.epoch, epochsPerYear, epochDays: 365 / epochsPerYear, solUsd };
  });

  const best = data?.rows.find((r) => r.apy != null);
  const biggest = useMemo(() => (data ? [...data.rows].sort((a, b) => b.tvlSol - a.tvlSol)[0] : undefined), [data]);

  return (
    <div className="flex flex-col gap-5">
      <Panel>
        <div className="grid gap-4 sm:grid-cols-[16rem_1fr] sm:items-end">
          <Field label="SOL you'd stake">
            <Input mono inputMode="decimal" value={amountRaw} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
          <p className="text-sm text-ink-2">
            Liquid staking turns SOL into a token that grows in SOL value every epoch. The yields below come from each pool&apos;s own accounts on-chain, not from market prices.
          </p>
        </div>
      </Panel>

      {error && <ErrorState title="Couldn't read the staking pools" message={error} onRetry={retry} />}
      {loading && <LoadingRows rows={8} />}

      {data && best && (
        <>
          <div className="flex flex-wrap items-start gap-4">
            <div className="min-w-0 flex-1 basis-72">
              <Answer tone="good">
                Best measured yield right now: {best.symbol} at {fmtPct(best.apy!)} a year
                {amount > 0 ? `, about ${fmtSol(amount * best.apy!)} a year on ${amount.toLocaleString()} SOL` : ""}.
                {biggest && biggest.id !== best.id && biggest.apy != null ? ` The biggest, ${biggest.symbol}, pays ${fmtPct(biggest.apy)}.` : ""}
              </Answer>
            </div>
            <ShareButton />
          </div>

          <div className="card grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
            <Stat label="Pools measured" value={data.rows.length} sub={`epoch ${data.epoch}`} />
            <Stat label="Epoch length" value={`${(data.epochDays * 24).toFixed(0)} h`} sub={`${data.epochsPerYear.toFixed(0)} a year, measured`} />
            <Stat label="Yield range" value={`${fmtPct(Math.min(...data.rows.filter((r) => r.apy != null).map((r) => r.apy!)), 1)}–${fmtPct(best.apy!, 1)}`} sub="per year" />
            <Stat label="Total staked" value={`${(data.rows.reduce((s, r) => s + r.tvlSol, 0) / 1e6).toFixed(1)}M SOL`} sub={usd(data.rows.reduce((s, r) => s + r.tvlSol, 0) * data.solUsd, { compact: true })} />
          </div>

          <Panel pad={false} title="Liquid staking tokens, by yield">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[12px] text-ink-3">
                    <th className="py-2 pl-4 font-medium">Token</th>
                    <th className="py-2 pl-3 text-right font-medium">Yield / year</th>
                    <th className="py-2 pl-3 text-right font-medium">On {amount.toLocaleString() || 0} SOL</th>
                    <th className="py-2 pl-3 text-right font-medium">1 token is worth</th>
                    <th className="py-2 pl-3 text-right font-medium">Market price</th>
                    <th className="py-2 pl-3 text-right font-medium">Staked</th>
                    <th className="py-2 pl-3 text-right font-medium">Pool fee</th>
                    <th className="py-2 pr-4 pl-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.rows.map((r, i) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pl-4">
                        <div className="flex items-center gap-2.5">
                          <TokenAvatar src={r.image} symbol={r.symbol} size={26} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 font-medium">
                              {r.symbol} {i === 0 && r.apy != null && <Badge tone="good">Top yield</Badge>}
                            </p>
                            <p className="max-w-48 truncate text-[12px] text-ink-3">{r.name}</p>
                          </div>
                        </div>
                      </td>
                      <td className="num py-2.5 pl-3 text-right font-semibold text-accent">{r.apy != null ? fmtPct(r.apy) : <span className="text-ink-3">not updated</span>}</td>
                      <td className="num py-2.5 pl-3 text-right">{r.apy != null ? `+${fmtSol(amount * r.apy)}` : "—"}</td>
                      <td className="num py-2.5 pl-3 text-right text-ink-2">{r.solPerToken.toFixed(4)} SOL</td>
                      <td className="py-2.5 pl-3 text-right">
                        {r.premium == null ? (
                          <span className="text-ink-3">—</span>
                        ) : Math.abs(r.premium) > 0.05 ? (
                          <span className="text-[12px] text-ink-3" title="Coingecko's price is far from the SOL backing this token, which usually means a stale price, not a real premium.">
                            price looks off
                          </span>
                        ) : Math.abs(r.premium) < 0.003 ? (
                          <span className="text-[12px] text-ink-3">at backing</span>
                        ) : (
                          <Badge tone={r.premium < 0 ? "good" : "warn"}>
                            {fmtPct(Math.abs(r.premium), 1)} {r.premium < 0 ? "discount" : "premium"}
                          </Badge>
                        )}
                      </td>
                      <td className="num py-2.5 pl-3 text-right text-ink-2">{(r.tvlSol / 1e6).toFixed(r.tvlSol >= 1e6 ? 2 : 3)}M</td>
                      <td className={cx("num py-2.5 pl-3 text-right", r.fee === 0 ? "text-accent" : "text-ink-2")}>{fmtPct(r.fee, 1)}</td>
                      <td className="py-2.5 pr-4 pl-3 whitespace-nowrap">
                        <Link href={`/tools/can-i-sell?token=${r.mint}`} className="text-[13px] font-medium text-ink underline underline-offset-2">
                          Exit cost
                        </Link>
                        <Link href={`/tools/token-check?token=${r.mint}`} className="ml-3 text-[13px] text-ink-2 underline underline-offset-2 hover:text-ink">
                          Check
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <div className="flex flex-col gap-1.5 text-[12px] text-ink-3">
            <p>
              <strong className="text-ink-2">Yield</strong> is last epoch&apos;s growth in SOL per token, compounded over a year, after the pool&apos;s fee. It moves from epoch to epoch
              with validator rewards and MEV tips, so treat it as a current rate, not a promise.
            </p>
            <p>
              <strong className="text-ink-2">Market price</strong> compares Coingecko&apos;s price with the SOL actually backing each token. A discount means you could buy it for less than
              it&apos;s worth; a premium means you&apos;d pay extra. A gap over 5% almost always means the market price is stale, so it&apos;s marked as such.
            </p>
            <p>mSOL, INF, stSOL and sSOL use their own staking programs, so their yield isn&apos;t measured here yet.</p>
          </div>
          <ShowData
            sources={[`/coins/markets?vs_currency=usd&ids=${LSTS.map((l) => l.id).join(",")}`, "RPC getMultipleAccounts (stake pool accounts)", "RPC getEpochInfo, getRecentPerformanceSamples"]}
          />
        </>
      )}
    </div>
  );
}
