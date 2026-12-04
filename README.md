# Tailkit

Free Solana tools that each do one job, properly. No sign-up. Paste any address to look; connect a wallet only when a tool has to send a transaction.

Built for the Long Tail hackathon (Coingecko API × Superteam). Every price, pool, holder, wallet balance and P&L figure comes live from the **Coingecko API**.

![Home](.github/screenshots/home.png)

## The tools

| Tool | What it answers | Data |
| --- | --- | --- |
| **Wallet Cleanup** | Which token accounts can I close, burn or sell, and how much SOL comes back? | On-chain token accounts, Coingecko on-chain prices, live Jupiter quotes |
| **Wallet X-Ray** | What does this wallet hold, what could I actually cash out, which tokens died, and what are my losses? Exports a loss report as PDF and CSV. | Coingecko wallet balances and P&L, live Jupiter quotes |
| **Solana Wrapped** | My year on Solana: active days, busiest month, most-moved tokens, best and worst trades, scams dodged, and a share card for X | Coingecko wallet transfers (a year, in 30-day windows) and wallet P&L; card drawn with `next/og` |
| **Address Poisoning** | Has someone planted a look-alike address in my history to catch my next transfer? Shows the fake next to the real address with the copied characters highlighted, how fast it struck, and whether money ever went to it. | Coingecko wallet transfers (30 days) |
| **NFT Check** | What are my NFTs worth at today's floor, and which ones are phishing airdrops? Liquidity-position NFTs are kept apart so they're never mistaken for spam. | Coingecko NFT collections and floor prices; Helius DAS `getAssetsByOwner` |
| **Token Safety Check** | Is this token safe to touch? Mint and freeze authority (read on-chain), holder concentration, real liquidity, pool age, buy/sell pressure and a live sell test. | Coingecko token info, holders, pools; Solana RPC; Jupiter |
| **Can I Sell?** | What would a sale of any size really return, and how big a sale can the market take? | Jupiter quotes ladder, Coingecko price |
| **Who's Buying?** | Who bought and sold a token in the last 24 hours, by trade size, and are whales or top holders accumulating or distributing? | Coingecko token trades, top holders |
| **Solana Pulse** | What's trending on Solana right now, with a safety check on every hot pool, plus today's biggest movers | Coingecko trending pools, global market, coins markets; authorities checked on-chain |
| **Currency Converter** | Any Solana token to 50+ currencies, both directions | Coingecko on-chain price, exchange rates |
| **If I Had Bought…** | What an investment on any date would be worth today, with best and worst points and a comparison with SOL, BTC and cash. A DCA mode buys weekly or monthly and compares it with putting it all in on day one. | Coingecko market charts or pool OHLCV |
| **Staking Yield** | Which liquid staking token actually pays the most? Yields are measured from each stake pool's own account on-chain, not from market prices, with what it earns on your SOL and any market premium or discount | SPL stake pool accounts on-chain; Coingecko LST prices |
| **Impermanent Loss** | What did providing liquidity in a real pool cost me versus holding, after the pool's actual fees? | Coingecko pool OHLCV; fee tier decoded from the pool account on-chain |
| **New Pools Radar** | New Solana pools, with the obvious risks filtered out | Coingecko megafilter; mint and freeze authority checked on-chain |
| **Tokenized Stocks** | Tokenized stocks on Solana against their real-world price: premium, discount and liquidity | Coingecko RWA endpoints |
| **Payment Request** | A Solana Pay QR priced in your own currency that confirms itself when paid | Coingecko exchange rates, Solana RPC |

| | |
| --- | --- |
| ![Token Safety Check](.github/screenshots/token-check.png) | ![Can I Sell?](.github/screenshots/can-i-sell.png) |
| ![Solana Pulse](.github/screenshots/pulse.png) | ![Who's Buying?](.github/screenshots/whos-buying.png) |
| ![Staking Yield](.github/screenshots/staking-yield.png) | ![If I Had Bought, DCA mode](.github/screenshots/if-i-had-bought.png) |
| ![Impermanent Loss](.github/screenshots/impermanent-loss.png) | ![Payment Request](.github/screenshots/payment-request.png) |
| ![New Pools Radar](.github/screenshots/new-pools.png) | ![Tokenized Stocks](.github/screenshots/tokenized-stocks.png) |

## Measured, not guessed

Some pools report huge liquidity they don't have: a token priced at a made-up value and paired with SOL can show "$2B liquidity" with a few thousand dollars of trading. Coingecko's token-level reserve totals include those pools. Tailkit handles this in two ways:

- `isSuspiciousPool` ignores giant pools whose reserves are out of all proportion to their trading volume.
- Wherever "can this be sold?" matters (Token Check, Cleanup, X-Ray, the loss report), Tailkit asks Jupiter for a **live sell quote** instead of trusting reported liquidity.

## Wallet Cleanup safety

Cleanup can burn tokens, so it is built defensively:

- Each account is classified as empty, dust, unpriced, wrapped SOL, valuable, NFT or blocked. Only empty, dust, unpriced and wrapped-SOL rows can be acted on.
- You choose every row and its action (close, burn, sell or unwrap). You can protect any token so it is never touched.
- `assertSafe` runs on every row right before instructions are built. It refuses to close a non-empty account, to burn anything worth more than $5 or anything with a real market, or to run an action the row doesn't allow.
- A token is valued at the higher of Coingecko's price and a live sale quote, so a stale low price can't unlock burning. A unit test checks 840 combinations to make sure every action offered passes `assertSafe`.
- Every transaction is simulated before you sign it, and the receipt only counts rent from closes that actually confirmed.

## Run it

Requires Node 20.9+.

```bash
npm install
cp .env.example .env.local   # then fill it in
npm run dev
```

| Variable | Purpose |
| --- | --- |
| `COINGECKO_API_KEY` | Coingecko Pro key. Server-side only: the browser calls `/api/cg/*`, which allowlists paths, caches and rate-limits. |
| `SOLANA_RPC_URL` | Mainnet RPC (Helius or similar). Server-side only: the browser calls `/api/rpc`, which allowlists methods. |
| `NEXT_PUBLIC_SITE_URL` | Public URL for canonical links, sitemap and social cards. Production builds default to `https://tailkit.site`. |

```bash
npm run typecheck   # next typegen + tsc
npm run lint
npm test            # Vitest unit tests
npm run build
```

CI runs all four on every push and pull request (`.github/workflows/ci.yml`).

## How it's built

- **Next.js 16** (App Router, Cache Components), **React 19**, **Tailwind CSS 4**.
- `src/app/api/cg/[...path]`: Coingecko proxy. It allowlists paths (`src/lib/cg-server.ts`), keeps the key on the server, caches each route with its own TTL, strips key-like params, never forwards upstream bodies, and rate-limits per IP.
- `src/app/api/rpc`: JSON-RPC relay with a method allowlist, a batch cap and a per-IP rate limit.
- `src/lib/`: the logic, kept separate from the UI and unit-tested:
  - `risk.ts`: token checks
  - `cleanup.ts`: classification and safety guards
  - `il.ts`: impermanent-loss maths, full range and concentrated
  - `pool-fee.ts`: reads fee tiers from Orca, Raydium and Meteora pool accounts on-chain; PumpSwap uses its standard fee
  - `solana-pay.ts`: payment URLs and verification
  - `onchain.ts`: Coingecko on-chain data and the overstated-pool filter
  - `stake-pool.ts`: decodes SPL stake pool accounts and measures each pool's yield
  - `nft.ts`: phishing-airdrop detection and collection matching
  - `poison.ts`: look-alike address detection from wallet transfers
  - `wrapped.ts`: a wallet's year in numbers and its persona
  - `flow.ts`: buy/sell flow from token trades
  - `pulse.ts`: trending pools and movers
  - `dca.ts`: dollar-cost averaging schedules
- `src/tools/<slug>/`: one folder per tool, loaded on demand.

## Verification

Claims in this project are checked against Solana mainnet with live quotes and transaction simulations, plus 101 unit tests and CI on every push.

## Known limits

- The loss report's realised figures are all-time. Coingecko's wallet P&L has no date filter, so a per-tax-year split would need a swap-history parser with historical prices.
- The rate limiter is in-memory, so the limit applies per server instance.
- Tailkit is not tax or financial advice. Check reports with an accountant.
