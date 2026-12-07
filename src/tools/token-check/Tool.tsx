"use client";

import { useState } from "react";
import { CheckCircle2, CircleHelp, Info, ShieldAlert, TriangleAlert, XCircle } from "lucide-react";
import { TokenAvatar, TokenPicker } from "@/components/TokenPicker";
import { Answer, Badge, CopyButton, ErrorState, ExternalLink, LoadingRows, Panel, ShareButton, ShowData, Sparkline, Stat, Toggle, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { credibleLiquidity, getHoldersChart, isSuspiciousPool, mainPool, getToken, getTokenInfo, getTokenPools, getTopHolders, type Holder, type HolderPoint, type Pool, type TokenInfo, type TokenSummary } from "@/lib/onchain";
import { runChecks, verdict, type Check, type ExitTest } from "@/lib/risk";
import { parseMint, type MintFlags } from "@/lib/authority";
import { getQuote, isNoRoute } from "@/lib/jupiter";
import { PublicKey, type Connection } from "@solana/web3.js";
import { useConnection } from "@solana/wallet-adapter-react";
import { isSolAddress, pct, short, usd, ago } from "@/lib/cg";

type Report = {
  token?: TokenSummary;
  info?: TokenInfo;
  holders?: Holder[];
  pools?: Pool[];
  chart?: HolderPoint[];
  exit?: ExitTest;
  depth?: ExitTest;
  /** The mint account itself: authorities and Token-2022 extensions. */
  chainAuth?: MintFlags;
  failed: string[];
};

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const EXIT_USD = 500;
const DEPTH_USD = 10_000;

/** Sell a fixed dollar amount into USDC via a live Jupiter quote. USDC itself is skipped. */
async function exitTest(t: TokenSummary, sizeUsd = EXIT_USD): Promise<ExitTest | undefined> {
  if (!t.priceUsd || !t.decimals || t.address === USDC) return undefined;
  const raw = BigInt(Math.max(1, Math.floor((sizeUsd / t.priceUsd) * 10 ** t.decimals)));
  try {
    const q = await getQuote(t.address, raw, { outputMint: USDC, slippageBps: 100 });
    const receivedUsd = Number(q.outAmount) / 1e6;
    return { sizeUsd, ok: true, receivedUsd, loss: 1 - receivedUsd / sizeUsd };
  } catch (e) {
    // Only a definitive "no route" is evidence; if the check itself failed, report nothing.
    return isNoRoute(e) ? { sizeUsd, ok: false, error: (e as Error).message } : undefined;
  }
}

async function chainAuthority(connection: Connection, mint: string) {
  const acc = await connection.getParsedAccountInfo(new PublicKey(mint));
  const data = acc.value?.data;
  if (!data || !("parsed" in data) || data.parsed?.type !== "mint") return undefined;
  return parseMint(data.parsed.info);
}

async function loadReport(address: string, connection: Connection): Promise<Report> {
  const [token, info, holders, pools, chart, auth] = await Promise.allSettled([
    getToken(address),
    getTokenInfo(address),
    getTopHolders(address),
    getTokenPools(address),
    getHoldersChart(address, "30"),
    chainAuthority(connection, address),
  ]);
  const val = <T,>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : undefined);
  const failed = [
    token.status === "rejected" && "price",
    info.status === "rejected" && "security info",
    holders.status === "rejected" && "holders",
    pools.status === "rejected" && "pools",
    chart.status === "rejected" && "holder history",
  ].filter(Boolean) as string[];
  if (token.status === "rejected" && info.status === "rejected") throw new Error("Coingecko has no data for this address. Check it's a Solana token mint, not a wallet.");
  const chainAuth = val(auth);
  const tokenInfo = val(info);
  // The chain is the source of truth for authorities; Coingecko is sometimes "unknown".
  if (tokenInfo && chainAuth) {
    tokenInfo.mintAuthority = chainAuth.mintAuthority ? "yes" : "no";
    tokenInfo.freezeAuthority = chainAuth.freezeAuthority ? "yes" : "no";
  }
  const [exit, depth] = token.status === "fulfilled" ? await Promise.all([exitTest(token.value), exitTest(token.value, DEPTH_USD)]) : [undefined, undefined];
  return { token: val(token), info: tokenInfo, holders: val(holders), pools: val(pools), chart: val(chart), exit, depth, chainAuth, failed };
}

export default function TokenCheck() {
  const { connection } = useConnection();
  const [token, setToken] = useQueryState("token");
  const valid = isSolAddress(token);
  const { data, error, loading, retry } = useFetch(valid ? `check:${token}` : null, () => loadReport(token, connection));

  return (
    <div className="flex flex-col gap-6">
      <TokenPicker value={token} onSelect={setToken} autoFocus={!token} />
      {token && !valid && <ErrorState title="That isn't a Solana address" message="Paste a token mint address, or search by name above." />}
      {loading && <LoadingRows rows={5} />}
      {error && <ErrorState title="Couldn't check this token" message={error} onRetry={retry} />}
      {data && <ReportView address={token} r={data} />}
    </div>
  );
}

const LEVEL = {
  low: { label: "Low risk", tone: "good" as const, sentence: "No major red flags found." },
  medium: { label: "Medium risk", tone: "warn" as const, sentence: "Some warning signs. Size your position carefully." },
  high: { label: "High risk", tone: "bad" as const, sentence: "Serious red flags. Most people should stay away." },
  unknown: { label: "Not enough data", tone: undefined, sentence: "Coingecko doesn't have enough data on this token to judge it." },
};

function ReportView({ address, r }: { address: string; r: Report }) {
  const [showPassed, setShowPassed] = useState(true);
  const checks = runChecks({ token: r.token, info: r.info, mint: address, chain: r.chainAuth, pools: r.pools, holders: r.chart, exit: r.exit, depth: r.depth });
  const v = verdict(checks);
  const L = LEVEL[v.level];
  const t = r.token;
  const topPool = r.pools ? mainPool(r.pools) : undefined;
  const symbol = t?.symbol ?? "this token";
  const liquidity = r.pools?.length ? credibleLiquidity(r.pools) : (t?.liquidityUsd ?? 0);

  return (
    <div className="flex flex-col gap-5">
      {/* Identity */}
      <div className="flex flex-wrap items-center gap-3">
        <TokenAvatar src={t?.image} symbol={t?.symbol ?? "?"} size={40} />
        <div className="min-w-0">
          <p className="text-lg font-semibold">
            {t?.symbol ?? "Unknown"} <span className="font-normal text-ink-3">{t?.name}</span>
          </p>
          <p className="num flex items-center gap-1 text-[12px] text-ink-3">
            {short(address)} <CopyButton text={address} label="Copy" />
          </p>
        </div>
        <div className="ml-auto">
          <ShareButton />
        </div>
      </div>

      {/* Verdict */}
      <section className={cx("flex flex-col gap-3 rounded-xl border-2 p-5 shadow-hard sm:p-6", L.tone === "good" && "border-accent bg-accent-soft", L.tone === "warn" && "border-warn bg-warn-soft", L.tone === "bad" && "border-danger bg-danger-soft", !L.tone && "border-edge bg-surface")}>
        <div className="flex items-center gap-2">
          <ShieldAlert className="size-5" aria-hidden />
          <Badge tone={L.tone === "good" ? "good" : L.tone === "warn" ? "warn" : L.tone === "bad" ? "bad" : "neutral"}>{L.label}</Badge>
        </div>
        <Answer tone={L.tone}>
          {symbol}: {L.sentence}
        </Answer>
        {v.reasons.length > 0 && (
          <ul className="flex flex-col gap-1 text-sm text-ink-2">
            {v.reasons.map((c) => (
              <li key={c.id}>
                · <span className="font-medium text-ink">{c.label}.</span> {c.detail}
              </li>
            ))}
          </ul>
        )}
        <p className="text-[12px] text-ink-3">This is an automated check of onchain data, not financial advice. A clean result doesn&apos;t make a token safe.</p>
      </section>

      {r.failed.length > 0 && <p className="text-[13px] text-warn">Some data couldn&apos;t be loaded ({r.failed.join(", ")}), so those checks are missing.</p>}

      {/* Key numbers */}
      {t && (
        <div className="grid grid-cols-2 gap-4 card p-4 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Price" value={usd(t.priceUsd)} sub={topPool ? `${pct(topPool.change24h)} 24h` : undefined} tone={topPool ? (topPool.change24h >= 0 ? "good" : "bad") : undefined} />
          <Stat label="Market cap" value={t.marketCapUsd ? usd(t.marketCapUsd, { compact: true }) : "—"} sub={`FDV ${usd(t.fdvUsd, { compact: true })}`} />
          {liquidity === 0 && r.pools?.some((p) => isSuspiciousPool(p)) ? (
            <Stat
              label="Liquidity"
              value="Overstated"
              tone="warn"
              sub={r.depth?.ok ? (r.depth.loss <= 0 ? "$10k sale at full price" : `$10k sale loses ${(r.depth.loss * 100).toFixed(1)}%`) : `reported ${usd(r.pools.reduce((s, p) => s + p.reserveUsd, 0), { compact: true })}`}
            />
          ) : (
            <Stat label="Liquidity" value={usd(liquidity, { compact: true })} />
          )}
          <Stat label="Volume 24h" value={usd(t.volume24h, { compact: true })} />
          <Stat label="Holders" value={r.info?.holderCount?.toLocaleString() ?? "—"} />
          <Stat label="Pools" value={r.pools?.length ?? "—"} />
        </div>
      )}

      {/* Checks */}
      <Panel title={`Checks (${checks.length})`} action={<Toggle checked={showPassed} onChange={setShowPassed} label="Show passed" />} pad={false}>
        <ul className="divide-y divide-line">
          {checks
            .filter((c) => showPassed || c.status !== "pass")
            .sort((a, b) => order(a) - order(b))
            .map((c) => (
              <CheckRow key={c.id} c={c} />
            ))}
        </ul>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        {r.holders && r.holders.length > 0 && (
          <Panel title="Top holders" pad={false}>
            <ul className="divide-y divide-line">
              {r.holders.slice(0, 10).map((h) => (
                <li key={h.address} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="num w-5 text-ink-3">{h.rank}</span>
                  <a href={`https://solscan.io/account/${h.address}`} target="_blank" rel="noopener noreferrer" className="num min-w-0 truncate text-ink-2 hover:text-ink">
                    {h.label ?? short(h.address)}
                  </a>
                  <div className="ml-auto flex items-center gap-2">
                    <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-sunken sm:block">
                      <div className="h-full bg-ink-2" style={{ width: `${Math.min(100, h.pct)}%` }} />
                    </div>
                    <span className="num w-14 text-right">{h.pct.toFixed(2)}%</span>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <div className="flex flex-col gap-5">
          {r.chart && r.chart.length > 1 && (
            <Panel title="Holders, last 30 days">
              <Sparkline values={r.chart.map((p) => p.holders)} height={64} />
              <p className="num mt-2 text-[12px] text-ink-3">
                {r.chart[0].holders.toLocaleString()} → {r.chart[r.chart.length - 1].holders.toLocaleString()}
              </p>
            </Panel>
          )}
          {r.pools && r.pools.length > 0 && (
            <Panel title="Pools by liquidity" pad={false}>
              <ul className="divide-y divide-line">
                {r.pools
                  .slice()
                  .sort((a, b) => Number(isSuspiciousPool(a)) - Number(isSuspiciousPool(b)) || b.reserveUsd - a.reserveUsd)
                  .slice(0, 6)
                  .map((p) => (
                    <li key={p.address} className="flex items-center gap-3 px-4 py-2 text-sm">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate">
                          {p.name}
                          {isSuspiciousPool(p) && <Badge tone="warn">Overstated liquidity</Badge>}
                        </p>
                        <p className="text-[12px] text-ink-3">
                          {p.dex}
                          {p.createdAt && ` · ${ago(p.createdAt)} old`}
                        </p>
                      </div>
                      <span className="num ml-auto">{usd(p.reserveUsd, { compact: true })}</span>
                    </li>
                  ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>

      {r.info && (r.info.websites.length > 0 || r.info.twitter || r.info.telegram) && (
        <div className="flex flex-wrap gap-4 text-sm">
          {r.info.websites.slice(0, 2).map((w) => (
            <ExternalLink key={w} href={w}>
              {w.replace(/^https?:\/\//, "").replace(/\/$/, "")}
            </ExternalLink>
          ))}
          {r.info.twitter && <ExternalLink href={`https://x.com/${r.info.twitter}`}>@{r.info.twitter}</ExternalLink>}
          {r.info.telegram && <ExternalLink href={`https://t.me/${r.info.telegram}`}>Telegram</ExternalLink>}
          <ExternalLink href={`https://solscan.io/token/${address}`}>Solscan</ExternalLink>
        </div>
      )}

      <ShowData
        sources={[
          `/onchain/networks/solana/tokens/${address}`,
          `/onchain/networks/solana/tokens/${address}/info`,
          `/onchain/networks/solana/tokens/${address}/top_holders`,
          `/onchain/networks/solana/tokens/${address}/pools`,
          `/onchain/networks/solana/tokens/${address}/holders_chart?days=30`,
        ]}
        raw={{ token: r.token, info: r.info, pools: r.pools?.slice(0, 5) }}
      />
    </div>
  );
}

const order = (c: Check) => ({ fail: 0, warn: 1, info: 2, unknown: 3, pass: 4 })[c.status];

function CheckRow({ c }: { c: Check }) {
  const Icon = c.status === "pass" ? CheckCircle2 : c.status === "warn" ? TriangleAlert : c.status === "fail" ? XCircle : c.status === "info" ? Info : CircleHelp;
  return (
    <li className="flex gap-3 px-4 py-3">
      <Icon className={cx("mt-0.5 size-4 shrink-0", c.status === "pass" && "text-accent", c.status === "warn" && "text-warn", c.status === "fail" && "text-danger", (c.status === "unknown" || c.status === "info") && "text-ink-3")} aria-label={c.status} />
      <div>
        <p className="text-sm font-medium">{c.label}</p>
        <p className="text-[13px] text-ink-2">{c.detail}</p>
      </div>
    </li>
  );
}
