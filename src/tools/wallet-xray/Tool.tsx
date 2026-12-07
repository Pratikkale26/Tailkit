"use client";

import { SAMPLE_WALLETS, WalletInput } from "@/components/WalletInput";
import { ErrorState, LoadingRows, ShareButton, ShowData, Tabs } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { isSolAddress } from "@/lib/cg";
import { getHoldings, type Holding } from "@/lib/wallet-data";
import { getPnl } from "@/lib/xray";
import { getFiats, type Fiat } from "@/lib/fx";
import { getTokensMeta, type TokenMeta } from "@/lib/onchain";
import { HoldingsTab } from "./HoldingsTab";
import { PnlTab } from "./PnlTab";
import { GraveyardTab } from "./GraveyardTab";
import { LossReportTab } from "./LossReportTab";
import { quoteExits } from "./exits";

export type XrayData = {
  address: string;
  holdings: Holding[];
  totalUsd: number;
  truncated: boolean;
  pnl: Awaited<ReturnType<typeof getPnl>> | null;
  pnlError?: string;
  fiats: Fiat[];
  meta: Map<string, TokenMeta>;
};

async function load(address: string): Promise<XrayData> {
  const [h, p, f] = await Promise.allSettled([getHoldings(address, 10), getPnl(address), getFiats()]);
  if (h.status === "rejected") throw h.reason;
  const meta = await getTokensMeta(
    h.value.holdings.filter((x) => !x.native).map((x) => x.mint),
    4,
  ).catch(() => new Map<string, TokenMeta>());
  return {
    address,
    holdings: h.value.holdings,
    totalUsd: h.value.totalUsd,
    truncated: h.value.truncated,
    pnl: p.status === "fulfilled" ? p.value : null,
    pnlError: p.status === "rejected" ? String(p.reason instanceof Error ? p.reason.message : p.reason) : undefined,
    fiats: f.status === "fulfilled" ? f.value : [{ code: "usd", name: "US Dollar", perUsd: 1 }],
    meta,
  };
}

type Tab = "holdings" | "pnl" | "graveyard" | "loss";

export default function WalletXray() {
  const [wallet, setWallet] = useQueryState("wallet");
  const [tab, setTab] = useQueryState("tab", "holdings");
  const valid = isSolAddress(wallet);
  const { data, error, loading, retry } = useFetch(valid ? `xray:${wallet}` : null, () => load(wallet));
  // Live sell quotes for every holding worth $1+, shared by Holdings and the Loss report.
  const exits = useFetch(data ? `exits:${data.address}` : null, () => quoteExits(data!));

  return (
    <div className="flex flex-col gap-6">
      <WalletInput key={wallet} value={wallet} onSubmit={setWallet} cta="X-Ray" sample={SAMPLE_WALLETS.trader} />
      {wallet && !valid && <ErrorState title="That isn't a Solana address" />}
      {loading && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-3">Loading holdings, trade history and prices…</p>
          <LoadingRows rows={6} />
        </div>
      )}
      {error && <ErrorState title="Couldn't load this wallet" message={error} onRetry={retry} />}
      {data && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Tabs<Tab>
              value={(["holdings", "pnl", "graveyard", "loss"].includes(tab) ? tab : "holdings") as Tab}
              onChange={setTab}
              tabs={[
                { id: "holdings", label: "Holdings" },
                { id: "pnl", label: "Profit & loss" },
                { id: "graveyard", label: "Graveyard" },
                { id: "loss", label: "Loss report" },
              ]}
            />
            <ShareButton />
          </div>
          {tab === "pnl" ? <PnlTab d={data} /> : tab === "graveyard" ? <GraveyardTab d={data} /> : tab === "loss" ? <LossReportTab d={data} exits={exits} /> : <HoldingsTab d={data} exits={exits} />}
          <ShowData
            sources={[
              `/onchain/wallets/${data.address}/balances?networks=solana&sort=value_usd_desc&per_page=100`,
              `/onchain/wallets/${data.address}/pnl?networks=solana&per_page=300`,
              "/onchain/networks/solana/tokens/multi/{mints}",
              "/exchange_rates",
              "Jupiter lite-api /swap/v1/quote (sell each holding into USDC)",
            ]}
          />
        </div>
      )}
    </div>
  );
}
