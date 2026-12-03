# Tailkit — Build Tasks

Status: `[ ]` todo · `[~]` in progress · `[x]` done (verified)

## Foundation
- [x] T0 Coingecko proxy (allowlist, server-side key, cached)
- [x] T1 Design tokens, app shell (sidebar, header, theme toggle), attribution footer
- [x] T2 Tool registry, home list with search + category filter, tool page route, ⌘K palette
- [x] T3 Wallet provider + connect button styled to match
- [x] T4 Shared UI kit: Button, Field/Input, Panel, Stat, Badge, Tabs, Toggle, Skeleton, ErrorState, EmptyState, ShowData, TokenInput (address or search), CurrencySelect, Sparkline

## Tools (each: all states, customisable options, shareable URL state)
- [x] T5 Currency Converter
- [x] T6 If I Had Bought…
- [x] T7 Impermanent Loss Calculator
- [x] T8 Token Safety Check ★
- [x] T9 Can I Sell? (exit liquidity)
- [x] T10 Wallet Cleanup ★ — scan, classify, per-row selection, filters, burn/close/sell, batching, simulation, receipts
- [x] T11 Wallet X-Ray + Loss Report ★ — holdings, PnL, graveyard, PDF + CSV export
- [x] T12 New Pools Radar
- [x] T13 Tokenized Stocks vs Real
- [x] T14 Payment Request (Solana Pay)

## Production
- [x] T15 Per-IP rate limit on proxy, SEO metadata + sitemap, OG image
- [x] T16 Unit tests (maths, classification, safety guards) + GitHub Actions CI
- [x] T17 README (setup, Coingecko usage, Solana usage, screenshots)

## Found while building (added as discovered)
- [x] T18 Token Check: real exit test (one Jupiter sell quote) — catches unsellable tokens better than reported liquidity
- [x] T19 X-Ray + Cleanup "sellable": use credible-pool rule / Jupiter quote instead of Coingecko total reserve (fake pools inflate it)
- [~] T20 Loss report: per-tax-year realised view from wallet trades (Coingecko PnL is all-time) — DEFERRED: Coingecko wallet PnL is all-time only (verified 3 Dec: from/days/start_time/period/duration/timeframe all ignored). Needs our own swap-history parser + FIFO with historical prices; too risky to rush for tax numbers. The report already says "all-time".
- [x] T21 Mobile pass on wide tables (cleanup, x-ray, radar, can-i-sell)
- [x] T22 Home page: real copy and screenshots
- [ ] T23 End-to-end Cleanup on a real throwaway wallet (needs Pratik: checklist in docs/VERIFICATION.md)
- [x] T24 Verification log: record proof (command / screenshot / tx) for every tool in docs/VERIFICATION.md

- [ ] T25 Live Solana Pay test: pay a 0.01 USDC request from a real wallet and watch it confirm (needs Pratik: checklist in docs/VERIFICATION.md)

- [x] T26 Token Check: read mint/freeze authority on-chain (Coingecko returned "unknown" for some tokens)
- [x] T27 "Fake pools" are really overstated, not empty: measure depth with a live $10k sale quote instead of declaring $0
- [x] T28 Loss report "Sell / No market" column still uses reported reserve; reuse the live exit quotes
- [x] T29 Jupiter lite-api rate limits: measure and add backoff/retry on 429 (now up to ~60 quotes per Cleanup scan)
- [ ] T30 Before submitting: make the GitHub repo public and add a LICENSE (repo is PRIVATE today, so the header GitHub link 404s for visitors; home page doesn't claim "open source" until then)

## Known facts (verified)
- Lockfile must be generated with npm 10 (`npx npm@10 install --package-lock-only`): npm 11's lock fails `npm ci` on Node 22/npm 10 (utf-8-validate). CI green on GitHub 3 Dec
- Jupiter quote errors: only errorCode TOKEN_NOT_TRADABLE / NO_ROUTES_FOUND mean "unsellable"; any other failure proves nothing
- A fresh clone needs `next typegen` before `tsc` (PageProps/RouteContext are generated globals); CI steps verified in a clean clone with no keys
- Jupiter lite-api: 80 quotes in 4s from one IP all returned 200 (3 Dec); retry with backoff on 429 anyway
- A pool flagged as overstated ($2B reported) still absorbed a $50k sale at 2.3% loss; $500k found no route → reserves overstate, measured quotes tell the truth
- Mainnet has version-1 transactions: getTransaction must pass maxSupportedTransactionVersion: 1 or the RPC rejects them (verified on real wallet history)
- Coingecko megafilter `checks=no_honeypot` returns 0 results on Solana → mint/freeze checked on-chain instead
- Coingecko token `total_reserve_in_usd` and `top_pools` include fake-priced pools (SOL shows $16B) → `isSuspiciousPool`
