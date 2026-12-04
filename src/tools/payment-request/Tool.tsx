"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { Keypair } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { CheckCircle2, Download, ExternalLink as ExtIcon, Loader2, Printer, RotateCw, XCircle } from "lucide-react";
import { Answer, Button, CopyButton, ErrorState, Field, Input, Notice, Panel, Segmented, Select, ShowData, cx } from "@/components/ui";
import { useFetch, useQueryState } from "@/lib/hooks";
import { cg, isSolAddress, num, short } from "@/lib/cg";
import { getFiats, money } from "@/lib/fx";
import { explorerTx } from "@/lib/solana";
import { PAY_TOKENS, findReference, fmt, toBaseUnits, tokenAmount, transferUrl, verifyTransfer, type PayToken } from "@/lib/solana-pay";

type Status = { state: "waiting" } | { state: "checking"; signature: string } | { state: "paid"; signature: string; received: string; at: number } | { state: "problem"; signature: string; reason: string };

async function loadRates() {
  const [fiats, prices] = await Promise.all([
    getFiats(),
    cg<{ data: { attributes: { token_prices: Record<string, string> } } }>(
      `onchain/simple/networks/solana/token_price/So11111111111111111111111111111111111111112,${PAY_TOKENS.usdc.mint},${PAY_TOKENS.usdt.mint}`,
    ),
  ]);
  const p = prices.data.attributes.token_prices;
  return {
    fiats,
    usd: { sol: num(p.So11111111111111111111111111111111111111112), usdc: num(p[PAY_TOKENS.usdc.mint]) || 1, usdt: num(p[PAY_TOKENS.usdt.mint]) || 1 } as Record<PayToken, number>,
    at: Date.now(),
  };
}

export default function PaymentRequest() {
  const { publicKey } = useWallet();
  const [to, setTo] = useQueryState("to");
  const [amountText, setAmount] = useQueryState("amount", "");
  const [cur, setCur] = useQueryState("cur", "usd");
  const [tok, setTok] = useQueryState("token", "usdc");
  const [label, setLabel] = useQueryState("label");
  const [message, setMessage] = useQueryState("msg");
  const [validity, setValidity] = useQueryState("valid", "15");
  const [request, setRequest] = useState<{ url: string; reference: string; amount: string; token: PayToken; fiat: number; cur: string; expires: number; recipient: string } | null>(null);

  const token = (tok in PAY_TOKENS ? tok : "usdc") as PayToken;
  const rates = useFetch(`payrates:${request?.reference ?? "new"}`, loadRates);
  const fiat = rates.data?.fiats.find((f) => f.code === cur) ?? rates.data?.fiats[0];
  const recipient = to || publicKey?.toBase58() || "";
  const amount = Number(amountText);
  const validAmount = amountText !== "" && Number.isFinite(amount) && amount > 0;
  const validRecipient = isSolAddress(recipient);
  const priceInFiat = rates.data && fiat ? rates.data.usd[token] * fiat.perUsd : null;
  const preview = validAmount && priceInFiat ? tokenAmount(amount, priceInFiat, token) : null;

  const create = () => {
    if (!preview || !fiat || !validRecipient) return;
    const reference = Keypair.generate().publicKey.toBase58();
    setRequest({
      url: transferUrl({ recipient, amount: preview, token, reference, label: label || undefined, message: message || undefined }),
      reference,
      amount: preview,
      token,
      fiat: amount,
      cur: fiat.code,
      expires: Date.now() + Number(validity) * 60_000,
      recipient,
    });
  };

  if (request) return <RequestView r={request} label={label} message={message} onNew={() => setRequest(null)} />;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 card p-4 sm:grid-cols-2 sm:p-5">
        <Field label="Amount" error={amountText && !validAmount ? "Enter an amount above 0." : null}>
          <div className="flex gap-2">
            <Input mono inputMode="decimal" value={amountText} onChange={(e) => setAmount(e.target.value)} placeholder="500" autoFocus className="text-lg" />
            <Select value={fiat?.code ?? cur} onChange={(e) => setCur(e.target.value)} aria-label="Currency" className="w-32">
              {(rates.data?.fiats ?? [{ code: cur, name: cur }]).map((f) => (
                <option key={f.code} value={f.code}>
                  {f.code.toUpperCase()}
                </option>
              ))}
            </Select>
          </div>
        </Field>
        <Field label="Get paid in" hint={token === "sol" ? "SOL's price moves; the quote is locked for the time you choose." : "A dollar stablecoin, so the amount barely moves."}>
          <Segmented
            value={token}
            onChange={setTok}
            options={[
              { id: "usdc", label: "USDC" },
              { id: "usdt", label: "USDT" },
              { id: "sol", label: "SOL" },
            ]}
          />
        </Field>
        <Field
          label="Pay to"
          hint={to ? "Any Solana wallet address." : publicKey ? "Your connected wallet. Paste another address to change it." : "Paste the wallet that should receive the money, or connect yours."}
          error={recipient && !validRecipient ? "That isn't a Solana address." : null}
        >
          <Input mono value={to || publicKey?.toBase58() || ""} onChange={(e) => setTo(e.target.value.trim())} placeholder="Wallet address" />
        </Field>
        <Field label="Quote valid for">
          <Segmented
            value={validity}
            onChange={setValidity}
            options={[
              { id: "5", label: "5 min" },
              { id: "15", label: "15 min" },
              { id: "60", label: "1 hour" },
            ]}
          />
        </Field>
        <Field label="Your name or shop (optional)" hint="Shown in the payer's wallet.">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="Riya's Bakery" />
        </Field>
        <Field label="Note (optional)" hint="Also shown in the wallet, e.g. an invoice number.">
          <Input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={80} placeholder="Invoice #1042" />
        </Field>
      </div>

      {rates.error && <ErrorState title="Couldn't load live rates" message={rates.error} onRetry={rates.retry} />}
      {preview && fiat && (
        <p className="num text-sm text-ink-2">
          {money(amount, fiat.code)} = <span className="font-medium text-ink">{preview} {PAY_TOKENS[token].symbol}</span> at 1 {PAY_TOKENS[token].symbol} = {money(priceInFiat!, fiat.code)}
        </p>
      )}
      <Button variant="primary" size="lg" className="self-start" disabled={!preview || !validRecipient} onClick={create}>
        Create payment request
      </Button>
      <p className="text-[12px] text-ink-3">Nothing to install and no fees from Tailkit. The payer scans with Phantom, Solflare or any Solana Pay wallet and the money goes straight to the address above.</p>
    </div>
  );
}

function RequestView({ r, label, message, onNew }: { r: { url: string; reference: string; amount: string; token: PayToken; fiat: number; cur: string; expires: number; recipient: string }; label: string; message: string; onNew: () => void }) {
  const { connection } = useConnection();
  const [qr, setQr] = useState<string>("");
  const [status, setStatus] = useState<Status>({ state: "waiting" });
  const [now, setNow] = useState(() => Date.now());
  const [pollError, setPollError] = useState<string | null>(null);
  const t = PAY_TOKENS[r.token];
  const expected = useMemo(() => toBaseUnits(r.amount, t.decimals), [r.amount, t.decimals]);
  const done = status.state === "paid";
  const stopped = useRef(false);

  useEffect(() => {
    QRCode.toDataURL(r.url, { margin: 1, width: 640, errorCorrectionLevel: "M", color: { dark: "#16150f", light: "#ffffff" } }).then(setQr);
  }, [r.url]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Poll the chain for a transaction carrying our reference key, then verify the amount.
  useEffect(() => {
    stopped.current = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stopped.current) return;
      try {
        const sig = await findReference(connection, r.reference);
        if (sig) {
          setStatus({ state: "checking", signature: sig });
          const tx = await connection.getParsedTransaction(sig, { maxSupportedTransactionVersion: 1, commitment: "confirmed" });
          if (tx) {
            const v = verifyTransfer(tx, r.recipient, r.token, expected);
            if (v.ok) {
              setStatus({ state: "paid", signature: sig, received: fmt(v.received, t.decimals), at: (tx.blockTime ?? Date.now() / 1000) * 1000 });
              stopped.current = true;
              return;
            }
            setStatus({ state: "problem", signature: sig, reason: v.reason });
          }
        }
        setPollError(null);
      } catch (e) {
        setPollError(e instanceof Error ? e.message : String(e));
      }
      timer = setTimeout(tick, 2500);
    };
    tick();
    return () => {
      stopped.current = true;
      clearTimeout(timer);
    };
  }, [connection, r.reference, r.recipient, r.token, expected, t.decimals]);

  const left = Math.max(0, r.expires - now);
  const expired = left === 0 && !done;
  const mm = String(Math.floor(left / 60000)).padStart(2, "0");
  const ss = String(Math.floor((left % 60000) / 1000)).padStart(2, "0");
  const fiatStr = money(r.fiat, r.cur);

  return (
    <div className="flex flex-col gap-5">
      {done ? (
        <Answer tone="good">
          Paid: {status.received} {t.symbol} ({fiatStr}) received.
        </Answer>
      ) : (
        <Answer>
          Scan to pay {r.amount} {t.symbol} ({fiatStr}){label ? ` to ${label}` : ""}.
        </Answer>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,360px)_1fr]">
        <div className={cx("relative rounded-lg border bg-white p-4", done ? "border-accent" : "border-line")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
          {qr ? <img src={qr} alt={`Solana Pay QR code for ${r.amount} ${t.symbol}`} className={cx("aspect-square w-full", (expired || done) && "opacity-15")} /> : <div className="aspect-square w-full animate-pulse bg-[#eee]" />}
          {done && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[#0b7a4b]">
              <CheckCircle2 className="size-16" strokeWidth={1.5} />
              <p className="text-lg font-semibold">Payment received</p>
            </div>
          )}
          {expired && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[#16150f]">
              <p className="font-semibold">Quote expired</p>
              <Button onClick={onNew}>
                <RotateCw className="size-4" aria-hidden /> New quote at today&apos;s rate
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <Panel>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-ink-3">Amount</dt>
              <dd className="num font-medium">
                {r.amount} {t.symbol} <span className="font-normal text-ink-3">= {fiatStr}</span>
              </dd>
              <dt className="text-ink-3">To</dt>
              <dd className="num flex items-center">
                {short(r.recipient)}
                <CopyButton text={r.recipient} label="address" className="ml-1" />
              </dd>
              {message && (
                <>
                  <dt className="text-ink-3">Note</dt>
                  <dd>{message}</dd>
                </>
              )}
              <dt className="text-ink-3">Status</dt>
              <dd>
                <StatusLine status={status} expired={expired} left={`${mm}:${ss}`} />
              </dd>
            </dl>
          </Panel>
          {pollError && !done && <Notice tone="warn">Having trouble reaching Solana ({pollError}). Still trying…</Notice>}
          <div className="flex flex-wrap gap-2">
            <a href={r.url} className="inline-flex h-10 items-center gap-2 rounded-md bg-accent px-4 text-sm font-medium text-accent-ink hover:brightness-110">
              <ExtIcon className="size-4" aria-hidden /> Open in wallet
            </a>
            <CopyButton text={r.url} label="payment link" />
            {qr && (
              <a href={qr} download={`pay-${r.amount}-${t.symbol}.png`} className="inline-flex h-10 items-center gap-2 rounded-lg border-2 border-edge bg-surface px-4 text-sm font-semibold shadow-hard-sm transition-[transform,box-shadow] hover:-translate-x-px hover:-translate-y-px hover:shadow-hard">
                <Download className="size-4" aria-hidden /> QR image
              </a>
            )}
            <Button variant="ghost" onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden /> Print
            </Button>
          </div>
          {done && (
            <a href={explorerTx(status.signature)} target="_blank" rel="noopener noreferrer" className="text-sm text-ink-2 underline underline-offset-2 hover:text-ink">
              View the payment on Solscan
            </a>
          )}
          <Button variant={done ? "primary" : "ghost"} className="self-start" onClick={onNew}>
            {done ? "New payment request" : "Cancel and start over"}
          </Button>
          <p className="text-[12px] text-ink-3">
            Keep this page open: it watches Solana for this request&apos;s unique reference ({short(r.reference)}) and checks that the full amount arrived at your address.
          </p>
        </div>
      </div>
      <ShowData sources={["/exchange_rates", "/onchain/simple/networks/solana/token_price/{SOL,USDC,USDT}", "RPC getSignaturesForAddress(reference) → getTransaction (verify amount)"]} raw={{ url: r.url, reference: r.reference }} />
    </div>
  );
}

function StatusLine({ status, expired, left }: { status: Status; expired: boolean; left: string }) {
  if (status.state === "paid")
    return (
      <span className="flex items-center gap-1.5 font-medium text-accent">
        <CheckCircle2 className="size-4" aria-hidden /> Paid {new Date(status.at).toLocaleTimeString()}
      </span>
    );
  if (status.state === "problem")
    return (
      <span className="flex items-center gap-1.5 text-danger">
        <XCircle className="size-4" aria-hidden /> {status.reason}
      </span>
    );
  if (status.state === "checking")
    return (
      <span className="flex items-center gap-1.5 text-ink-2">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Payment seen, checking the amount…
      </span>
    );
  return (
    <span className={cx("num flex items-center gap-1.5", expired ? "text-danger" : "text-ink-2")}>
      {!expired && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {expired ? "Expired. A payment sent now is still detected." : `Waiting for payment · ${left} left`}
    </span>
  );
}
