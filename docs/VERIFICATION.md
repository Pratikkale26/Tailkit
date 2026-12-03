# Verification log

What was checked, how, and the result. Everything below ran against **Solana mainnet** and the live Coingecko API, unless it says otherwise. Dates are 2026.

## Automated

| Check | How | Result |
| --- | --- | --- |
| Unit tests | `npm test` (Vitest) | 65 passing: IL maths, cleanup classification and guards (including an invariant over 840 combinations: every action offered passes the safety check, and nothing a quote proves valuable can be burned), Jupiter no-route vs failed-quote, risk checks, loss rows, Solana Pay URL/amount/verification, CSV injection guard, proxy allowlist, rate limiter |
| Tests can fail | Re-introduced four real bugs: the CSV guard, "close a non-empty account", and two earlier Cleanup burn rules | All caught; suite back to green after reverting |
| CI from scratch | Fresh `git clone` with no `.env.local`: `npm ci`, typecheck, lint, test, build | All pass (3 Dec); found and fixed a missing `next typegen` step |

## Per tool

**Wallet Cleanup**
- Built close and burn transactions for a real 66-account wallet and simulated them on mainnet (`scripts/simulate-cleanup.mts`): 66 accounts packed into 3 transactions (1195, 1206 and 307 bytes), all `err = null`.
- Simulated a Jupiter sale of a dust balance (OMNI): succeeded, about 36k compute units.
- Live sell quotes on that wallet: 3 dust tokens sellable; 1 worth less than a sale's fee but with a real market, so left alone; 2 that Jupiter says are "not tradable", which default to burn. A failed quote (network error, 5xx) proves nothing, so it never marks a token unsellable.
- An independent review found that a stale low Coingecko price could have unlocked burning a balance a live quote valued at about $15. Fixed: value is the higher of the two, and that case is now covered by a test.
- Mobile at 390px: value, SOL back and the action picker sit under each token; no sideways scrolling.
- **Not yet done:** signing and sending a real cleanup (T23, below).

**Wallet X-Ray**
- Real wallet: $253 across 21 tokens; live quotes say selling everything returns about $252. Holdings, P&L, graveyard and loss report all render with no page errors.
- Loss report: PDF (2 pages) and CSV downloaded and read back. INR conversion matched the Coingecko rate, and the CSV formula-injection guard is unit-tested.
- Graveyard uses Coingecko realised + unrealised P&L, after an earlier version wrongly counted tokens the user had transferred out as lost.

**Token Safety Check**
- BONK: verdict badge reads "Low risk"; sells cleanly; authorities revoked.
- WASTED: high risk. A $500 live quote returns $481 (3.7% under market), thin liquidity, low trust score.
- A token showing $2B of pool liquidity: reserves flagged as overstated. Measured directly, a $50k sale lost 2.3% and $500k found no route. So reserves are inflated, not fake, and the check now reports the measured $10k depth instead of the headline number.
- Mint and freeze authority read from the mint account on-chain, since Coingecko sometimes returns "unknown".

**Can I Sell?**: WASTED, $2,000 sale: $1,812.71 back (9.36% loss), with a 3-hop route and a ladder from $100 to $500k.

**Currency Converter**: BONK to INR and back, rate panel, 24h and 30-day history.

**If I Had Bought…**: WIF, $1,000 a year ago: $338.75 today (−66%), plus peak, trough, max drawdown and comparison with SOL, BTC and cash.

**Impermanent Loss**: Orca SOL/USDC `Czfq3x…`. Fee read from the pool account: 0.04% total, 0.0348% to LPs, about 7× lower than the default an earlier version assumed. Fee decoders were checked on live Orca Whirlpool, Raydium CLMM/CPMM and Meteora DLMM pools.

**New Pools Radar**: Live megafilter results with on-chain mint/freeze checks. Found: `checks=no_honeypot` returns nothing on Solana, so it isn't used.

**Tokenized Stocks**: NVDA and others: reference price against each Solana version, premium, liquidity, 30-day chart. About 26 API calls per page view (measured 51 in development, where React runs effects twice).

**Payment Request**
- `verifyTransfer` run on a real incoming USDC transaction (`scripts/verify-pay.mts`): reported +10.160289 USDC, which matches a raw RPC balance check.
- URL encoding checked against the spec, e.g. `label=Riya%27s%20Bakery&message=Invoice%20%231042`.
- Mainnet now carries version-1 transactions, which require `maxSupportedTransactionVersion: 1`.
- **Not yet done:** a payment made from a phone wallet (T25, below).

## Platform

| Check | Result |
| --- | --- |
| Proxy rate limit | 260 rapid requests from one IP: 240 × 200, then 20 × 429 with `Retry-After`; a second IP unaffected |
| Jupiter limits | 80 quotes in 4s from one IP: all 200. The client still retries 429s with backoff |
| Proxy allowlist | Unknown paths, other networks, path traversal and >50-address batches are refused (unit-tested) |
| Secrets | `git log -p` searched for both API keys: 0 hits. Only `.env.example` is tracked |
| SEO | `sitemap.xml`, `robots.txt`, per-tool titles and descriptions, OG image per tool (1200×630) |
| Mobile | Every tool at 390px with live data: no page-level horizontal overflow |

---

## Still to do: needs you (about 5 minutes each)

### T23: Real Wallet Cleanup
1. Create a fresh wallet in Phantom (a throwaway, not your main one). Send it about 0.01 SOL.
2. Give it something to clean: swap about $0.20 into any meme token on Jupiter, then swap it all back out. That leaves one **empty** account. Optionally keep a few cents of a second token as **dust**.
3. Open `/tools/wallet-cleanup`, connect the wallet, check that the empty account is pre-selected, press **Review**, then sign.
4. Pass if: the receipt shows the closed account(s) and SOL back about 0.00204 each, and the Solscan link shows the account closed. Paste the signature here.

### T25: Real Solana Pay payment
1. Open `/tools/payment-request` on a laptop. Amount: 1 INR (or $0.01) in USDC, pay to your main wallet.
2. Scan the QR with Phantom or Solflare on your phone and pay.
3. Pass if: within a few seconds the page turns **Paid** and shows the amount received with a Solscan link. Paste the signature here.

### Deploy (Vercel)
1. Import the GitHub repo in Vercel.
2. Add `COINGECKO_API_KEY` and `SOLANA_RPC_URL` (same values as `.env.local`). `NEXT_PUBLIC_SITE_URL` is optional.
3. Deploy, then open `/`, `/sitemap.xml` and `/tools/token-check/opengraph-image` on the live domain.

### T30: Before submitting
- Make the GitHub repo public and add a LICENSE (MIT is common). Until then the header's GitHub link 404s for visitors.
