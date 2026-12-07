"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Download, FileText } from "lucide-react";
import { TokenAvatar } from "@/components/TokenPicker";
import { Answer, Badge, Button, Checkbox, EmptyState, ErrorState, Field, Input, Notice, Panel, Select, Stat, cx } from "@/components/ui";
import { short } from "@/lib/cg";
import { money } from "@/lib/fx";
import { buildLossRows, COUNTRY_NOTES, type Country, type LossRow } from "@/lib/xray";
import type { XrayData } from "./Tool";
import type { Exit } from "./exits";
import { exportLossCsv, exportLossPdf, type ReportInput } from "./loss-export";

export function LossReportTab({ d, exits }: { d: XrayData; exits: { data?: Map<string, Exit>; loading: boolean } }) {
  const [country, setCountry] = useState<Country>("us");
  const [currency, setCurrency] = useState("usd");
  const [preparedFor, setPreparedFor] = useState("");
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [includeRealized, setIncludeRealized] = useState(true);
  const [busy, setBusy] = useState(false);

  const fiat = d.fiats.find((f) => f.code === currency) ?? d.fiats[0];
  const fx = (usdAmount: number) => usdAmount * fiat.perUsd;
  const m = (usdAmount: number) => money(fx(usdAmount), fiat.code);

  const open = useMemo<LossRow[]>(() => {
    if (!d.pnl) return [];
    return buildLossRows(d.holdings, d.pnl.tokens)
      .filter((r) => r.unrealizedUsd != null && r.unrealizedUsd < -0.01)
      .map((r) => {
        // Prefer a measured sell quote over reported liquidity.
        const e = exits.data?.get(r.mint);
        return e ? { ...r, sellable: e.ok } : r;
      });
  }, [d, exits.data]);
  const realized = useMemo(() => (d.pnl ? d.pnl.tokens.filter((t) => t.realizedUsd < -0.01).sort((a, b) => a.realizedUsd - b.realizedUsd) : []), [d]);

  if (!d.pnl) return <ErrorState title="A loss report needs trade history, which isn't available for this wallet" message={d.pnlError} />;

  const included = open.filter((r) => !excluded.has(r.mint));
  const openLoss = included.reduce((s, r) => s + (r.unrealizedUsd ?? 0), 0);
  const realizedLoss = includeRealized ? realized.reduce((s, t) => s + t.realizedUsd, 0) : 0;
  const noMarket = included.filter((r) => !r.sellable);
  const notes = COUNTRY_NOTES[country];
  const toggle = (mint: string, on: boolean) =>
    setExcluded((s) => {
      const n = new Set(s);
      if (on) n.delete(mint);
      else n.add(mint);
      return n;
    });

  const input = (): ReportInput => ({
    address: d.address,
    preparedFor: preparedFor.trim(),
    country,
    currency: fiat.code,
    perUsd: fiat.perUsd,
    open: included,
    realized: includeRealized ? realized : [],
  });

  if (!open.length && !realized.length) return <EmptyState title="No losses to report" message="Coingecko found no losing positions for this wallet on Solana." />;

  return (
    <div className="flex flex-col gap-5">
      <Answer tone="bad">
        {m(Math.abs(openLoss))} in losses you can still claim by selling{includeRealized && realized.length ? `, plus ${m(Math.abs(realizedLoss))} already realised from past sells` : ""}.
      </Answer>

      <Panel title="Report settings">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Country" hint="Changes the notes in the report, not the numbers.">
            <Select
              value={country}
              onChange={(e) => {
                const c = e.target.value as Country;
                setCountry(c);
                if (d.fiats.some((f) => f.code === COUNTRY_NOTES[c].currency)) setCurrency(COUNTRY_NOTES[c].currency);
              }}
            >
              {(Object.keys(COUNTRY_NOTES) as Country[]).map((c) => (
                <option key={c} value={c}>
                  {COUNTRY_NOTES[c].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Currency" hint="Converted at today's Coingecko rate.">
            <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {d.fiats.map((f) => (
                <option key={f.code} value={f.code}>
                  {f.code.toUpperCase()} · {f.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Prepared for (optional)" hint="Printed on the PDF only. Never sent anywhere.">
            <Input value={preparedFor} onChange={(e) => setPreparedFor(e.target.value)} placeholder="Your name" maxLength={80} />
          </Field>
        </div>
        <div className="mt-4 rounded-md bg-sunken p-3 text-sm">
          <p className="font-medium">{notes.label}</p>
          <p className="text-ink-2">{notes.summary}</p>
          {notes.rules.length > 0 && (
            <ul className="mt-1.5 list-disc pl-5 text-[13px] text-ink-3">
              {notes.rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
        </div>
      </Panel>

      <div className="grid grid-cols-2 gap-4 card p-4 sm:grid-cols-4">
        <Stat label="Unrealised losses" value={m(openLoss)} tone="bad" sub={`${included.length} position${included.length === 1 ? "" : "s"}`} />
        <Stat label="Realised losses" value={includeRealized ? m(realizedLoss) : "excluded"} tone={includeRealized ? "bad" : undefined} sub={`${realized.length} token${realized.length === 1 ? "" : "s"}, all time`} />
        <Stat label="Sell to realise" value={included.length - noMarket.length} sub="have a market" />
        <Stat label="No market" value={noMarket.length} sub="burn or claim negligible value" />
      </div>

      {open.length > 0 && (
        <Panel
          pad={false}
          title="Open positions at a loss"
          action={
            <Checkbox
              label="Include all"
              checked={excluded.size === 0}
              indeterminate={excluded.size > 0 && excluded.size < open.length}
              onChange={(v) => setExcluded(v ? new Set() : new Set(open.map((r) => r.mint)))}
            />
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[12px] text-ink-3">
                  <th className="w-10 py-2 pl-4" />
                  <th className="py-2 font-medium">Token</th>
                  <th className="py-2 pl-4 text-right font-medium">Amount</th>
                  <th className="py-2 pl-4 text-right font-medium">Cost basis</th>
                  <th className="py-2 pl-4 text-right font-medium">Value now</th>
                  <th className="py-2 pl-4 text-right font-medium">Loss</th>
                  <th className="py-2 pr-4 pl-4 font-medium">To realise</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {open.map((r) => {
                  const on = !excluded.has(r.mint);
                  return (
                    <tr key={r.mint} className={cx(!on && "opacity-50")}>
                      <td className="py-2.5 pl-4">
                        <Checkbox label={`Include ${r.symbol}`} checked={on} onChange={(v) => toggle(r.mint, v)} />
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-2.5">
                          <TokenAvatar src={d.meta.get(r.mint)?.image} symbol={r.symbol} size={22} />
                          <div>
                            <p className="font-medium">{r.symbol}</p>
                            <p className="num text-[11px] text-ink-3">{short(r.mint)}</p>
                          </div>
                        </div>
                      </td>
                      <td className="num py-2.5 pl-4 text-right">
                        {r.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                        {r.uncostedAmount > 0 && (
                          <p className="text-[11px] text-ink-3" title="Received without a purchase on record (airdrop or transfer), so it has no cost basis here.">
                            +{r.uncostedAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })} not bought
                          </p>
                        )}
                      </td>
                      <td className="num py-2.5 pl-4 text-right">{m(r.costBasisUsd ?? 0)}</td>
                      <td className="num py-2.5 pl-4 text-right">{m(r.valueUsd)}</td>
                      <td className="num py-2.5 pl-4 text-right text-danger">{m(r.unrealizedUsd ?? 0)}</td>
                      <td className="py-2.5 pr-4 pl-4">
                        {exits.loading && !exits.data?.has(r.mint) ? <Badge>Checking…</Badge> : r.sellable ? <Badge tone="good">Sell</Badge> : <Badge tone="warn">No market</Badge>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {realized.length > 0 && (
        <Panel
          pad={false}
          title="Losses already realised"
          action={<Checkbox label="Include in report" checked={includeRealized} onChange={setIncludeRealized} />}
        >
          <ul className={cx("divide-y divide-line", !includeRealized && "opacity-50")}>
            {realized.slice(0, 50).map((t) => (
              <li key={t.mint} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <TokenAvatar src={d.meta.get(t.mint)?.image} symbol={t.symbol} size={22} />
                <span className="font-medium">{t.symbol}</span>
                <span className="num text-[12px] text-ink-3">
                  bought {m(t.boughtUsd)} · sold {m(t.soldUsd)}
                </span>
                <span className="num ml-auto text-danger">{m(t.realizedUsd)}</span>
              </li>
            ))}
          </ul>
          {realized.length > 50 && <p className="border-t border-line px-4 py-2.5 text-[13px] text-ink-3">The report includes all {realized.length}.</p>}
        </Panel>
      )}

      <Notice tone="warn">
        Realised figures are all-time totals from Coingecko and aren&apos;t split by tax year. Values are converted at today&apos;s rate, not the rate on the day of each trade. Use this as a starting point and check it with an accountant or tax software before filing.
      </Notice>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          loading={busy}
          disabled={!included.length && !(includeRealized && realized.length)}
          onClick={async () => {
            setBusy(true);
            try {
              await exportLossPdf(input());
            } finally {
              setBusy(false);
            }
          }}
        >
          <FileText className="size-4" aria-hidden /> Download PDF
        </Button>
        <Button onClick={() => exportLossCsv(input())} disabled={!included.length && !(includeRealized && realized.length)}>
          <Download className="size-4" aria-hidden /> Download CSV
        </Button>
        {included.some((r) => r.sellable) && (
          <Link href={`/tools/wallet-cleanup?wallet=${d.address}`} className="ml-auto text-sm text-ink-2 underline underline-offset-2 hover:text-ink">
            Sell or burn these in Wallet Cleanup
          </Link>
        )}
      </div>
    </div>
  );
}
