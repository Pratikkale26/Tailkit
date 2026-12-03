# Tailkit — Product Plan & Roadmap

> Free Solana tools that do one job each, properly. No sign-up. Connect a wallet only when a tool needs to send a transaction.
> Data by Coingecko API. Built for the Long Tail hackathon (Consumer Apps track). Deadline: 15 Dec 2026, 23:59 UTC.

---

## 1. Product principles

1. **One job per tool, done completely.** Every tool covers its loading, empty, error, slow-RPC and edge cases (dead token, Token-2022, frozen account, no price, no pools). No tool ships half-done; if one isn't finished by the deadline it gets cut, not shipped broken.
2. **Answer first, then the data.** Each result opens with one plain-English sentence ("You can get back 0.084 SOL by closing 41 empty accounts"). Details follow. A "Show the data" toggle reveals the exact Coingecko endpoint and the raw numbers behind every figure.
3. **The wallet is optional, not required.** Read-only tools take a pasted address. Tools that act (Cleanup, Pay) ask for a wallet connection, simulate before signing, and show exactly what will happen.
4. **Safe by default.** Nothing of value is ever selected automatically. Hard limits are written into the code, not just the UI.
5. **Shareable results.** Every result has a URL that reproduces it, plus a generated share image for X.
6. **Credit the data.** "Powered by Coingecko API" appears on every screen that shows data, per the attribution guide.

---

## 2. Tool catalogue

### v1: ships by 15 Dec (10 tools, all complete)

#### ★ 1. Wallet Cleanup — *"Get your SOL back"*
- **Problem:** every token you've ever held leaves a token account that holds ~0.00204 SOL of rent deposit. Active wallets have dozens to thousands of them, plus dust from airdrops and dead memecoins.
- **Flow:** connect wallet → scan all accounts (SPL Token + Token-2022) → sort them into groups:
  - **Empty:** zero balance → close, get rent back. *Selected by default.*
  - **Dust / dead:** priced below $1 *and* has no meaningful liquidity (Coingecko `balances.value_usd`, `total_reserve_in_usd`) → **burn and close**. Opt-in for each row, with a confirmation screen.
  - **Sellable dust:** a pool still exists → **sell for whatever it's worth via Jupiter, then close**. Selling realises a loss for tax purposes (see the Loss Report); burning in most countries does not.
  - **Has value:** never selectable. Hard limit: `value_usd > $1` or `reserve > $10k` → locked.
  - **Can't close:** frozen accounts, Token-2022 accounts with withheld fees or other blocking extensions, NFTs (handled later) → explained, skipped.
- **Execution:** batches of about 20 closes or about 10 burn+close per transaction; each batch is simulated first; progress per batch; partial failures reported per row, never as one dead transaction.
- **Output:** "Recovered 0.214 SOL ($13.86)" plus a receipt with transaction links, and a link: "Generate your loss report for these tokens →".
- **Data:** Coingecko wallet balances + token info; Solana RPC `getTokenAccountsByOwner`; Jupiter quote/swap API.

#### ★ 2. Wallet X-Ray + Loss Report — *"What really happened to this wallet"*
- **Input:** paste any address, or connect.
- **Tabs:**
  - **Holdings:** value, 24h change, and **liquidity behind each holding** ("you hold $2,300 of X but only $900 can actually be sold").
  - **Profit & loss:** realised and unrealised PnL for each token, average buy and sell price, win rate, best and worst trades.
  - **Graveyard:** tokens that are dead or down more than 90%, with how much went in.
  - **Loss Report (tax):** a list of each token showing cost basis (average-cost method from Coingecko's PnL data), current value, and the unrealised loss you could realise by selling. Values shown in your currency (USD/GBP/EUR/CAD/AUD/INR…).
    - **Export:** **PDF** (summary plus table, accountant-friendly) and **CSV** (for Koinly, CoinTracker or a spreadsheet).
    - **Country notes:** US/CA/AU require you to sell to realise the loss; UK allows a "negligible value claim" even with no liquidity; India doesn't allow losses to be offset.
    - **Honest caveats in the report itself:** average cost, not lot-by-lot; tokens received for free (airdrops or transfers) have no cost basis and are flagged; "not tax advice".
- **Data:** Coingecko wallet PnL, balances, fiat rates.

#### ★ 3. Token Safety Check — *"Should I touch this token?"*
- **Input:** token address (or search by name).
- **Checks, each with a pass/warn/fail result and one line of explanation:** mint authority, freeze authority, honeypot flag, top-10 holder share, developer holding, liquidity depth, pool age, Coingecko trust score breakdown, 24h buy vs. sell pressure, holder trend (growing or shrinking).
- **Verdict:** "Low / Medium / High risk" with the 2–3 reasons that drove it. It never says "safe".
- **Data:** token info, top holders, pools, trades, holders chart.

#### 4. Can I Sell? (exit liquidity)
- **Input:** token + amount (or "my whole bag" with wallet).
- **Output:** expected price drop for your sale size across the deepest pools, how much you'd actually receive, and the largest sale under a 1/3/5% drop. A live Jupiter quote is compared with Coingecko's market price.

#### 5. Currency Converter
- Any token (including long-tail Solana tokens by address) ↔ 50+ fiat currencies, with live rate, 24h change and a 30-day sparkline. Reverse mode: "How much SOL is ₹5,000?"

#### 6. If I Had Bought…
- Token + date + amount → value today, the best and worst points along the way, and a comparison with SOL/BTC/USDC over the same period. Includes dead tokens, which is the point: Coingecko keeps their history.

#### 7. Impermanent Loss Calculator
- Pick a real pool (or enter prices) → impermanent loss vs. holding, plus **fees earned from the pool's actual volume** so you see the net result. Uses real pool history.

#### 8. New Pools Radar
- Live feed of new Solana pools (Coingecko megafilter) with built-in filters: minimum liquidity, mint and freeze authority revoked, minimum age. Each row links to Safety Check.

#### 9. Tokenized Stocks vs. Real
- xStocks and other tokenized RWAs on Solana: onchain price vs. reference price, premium or discount, liquidity, and weekend behaviour. "Is xNVDA cheap right now?"

#### 10. Payment Request (Solana Pay)
- Merchant or freelancer enters **an amount in their currency** → a Solana Pay QR and link for USDC or SOL at the live rate, an expiring quote, and **live confirmation** when the payment lands (polls the reference key).

### v1.1: after the hackathon (only once v1 is solid)
Liquidation price & position sizer · DCA backtester · Holder history chart · Airdrop & unclaimed-asset checker · Blink generator · Transaction decoder · Stablecoin depeg monitor · Price alerts (Telegram) · NFT account cleanup · Multi-wallet portfolio · Saved favourites/recents.

---

## 3. Design direction (for approval)

**Feel:** a well-made utility, like a good instrument or a public transport map. Not a "crypto app." Deliberately avoids the AI-generated look: **no purple/blue gradients, no glassmorphism, no glowing cards, no emoji icons, no stock 3D blobs.**

- **Layout (Jellykit-inspired):** left sidebar with categories (Wallet · Tokens · Markets · Calculators · Payments), main area is a dense, scannable **list of tools** (name, one-line job, category). **⌘K command palette** to jump to any tool or paste an address. On mobile the sidebar becomes a top bar and a bottom sheet.
- **Colour:** warm off-white paper (`#F7F6F2`) and ink (`#16150F`); one accent, a signal green (`#0B7A4B`) used only for primary actions and positive numbers; red (`#B42318`) only for losses and risk. Proper dark mode (`#0F0F0D` / `#EDECE6`).
- **Type:** *Geist* for UI, *Geist Mono* for every number, address and amount (tabular figures, so columns line up). Large, confident numbers in results.
- **Surfaces:** 1px hairline borders, no drop shadows, 6px radius. Tables look like ledgers.
- **Icons:** one consistent line-icon set (Lucide), 1.5px stroke.
- **Tool page anatomy:** title + one-line job → input → **answer sentence** → detail panels → "Show the data" → attribution footer.
- **Motion:** minimal, only to show progress (scan progress, transaction batches).

---

## 4. Architecture

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router, Cache Components), TypeScript strict, Tailwind v4 |
| Data | `/api/cg/*` proxy: path allowlist, API key server-side only, cache with a per-route lifetime (`use cache` + `cacheLife`), CDN `s-maxage` |
| Abuse control | Per-IP rate limit on the proxy (Upstash Redis or Vercel KV), request size limits |
| Solana | `@solana/web3.js` v1, `@solana/spl-token`, wallet-adapter (Wallet Standard auto-detects Phantom, Solflare, Backpack); Helius RPC |
| Swaps | Jupiter Swap API (quote + swap transaction) for "sell for dust" |
| PDF | `@react-pdf/renderer`, generated in the browser so wallet data never leaves the device |
| Share images | Next `opengraph-image` per tool result |
| Tool registry | One folder per tool (`meta.ts` + `Tool.tsx`); the index, search, sitemap and routes are generated from it |
| Quality | Vitest (calculators, classification, PnL maths), Playwright smoke tests per tool, GitHub Actions CI (lint, typecheck, test, build) |
| Hosting | Vercel; analytics with Vercel Analytics (no cookies) |

### Safety rules (enforced in code, unit-tested)
- Never build a burn instruction for an account whose value is `> $1` or whose token has `> $10k` liquidity.
- Every transaction is simulated before the wallet prompt; a failed simulation means no prompt.
- Show the exact list of accounts and SOL recovered before signing.
- Never ask for seed phrases or private keys; no custody; no backend access to wallets.

---

## 5. Timeline (3 → 15 Dec)

| Day | Date | Work | Done when |
|---|---|---|---|
| 1 | Dec 3 | Proxy ✅, registry, app shell (sidebar, ⌘K, theme), attribution, wallet provider | Home lists tools; proxy cached |
| 2 | Dec 4 | Converter, If-I-Had-Bought, IL calculator + unit tests | 3 tools complete with all states |
| 3 | Dec 5 | Token Safety Check | Works on BONK, a fresh pump token, a dead token |
| 4 | Dec 6 | Can I Sell? + Jupiter quote integration | Matches Jupiter within tolerance |
| 5–6 | Dec 7–8 | **Wallet Cleanup**: scan, classify, close, burn, batching, simulation, receipts | Recovers SOL on a real test wallet on mainnet |
| 7 | Dec 9 | Cleanup: sell-for-dust via Jupiter; Token-2022 edge cases | Partial failures handled per row |
| 8–9 | Dec 10–11 | **Wallet X-Ray + Loss Report** (PDF + CSV, currencies, country notes) | PDF opens correctly; numbers match the PnL endpoint |
| 10 | Dec 12 | New Pools Radar, Tokenized Stocks, Payment Request | Payment confirmed live |
| 11 | Dec 13 | Share URLs + OG images, mobile pass, accessibility pass, rate limit, CI | Lighthouse ≥ 90; CI green |
| 12 | Dec 14 | README (setup, Coingecko usage, Solana usage, screenshots), 3-min video, deploy | Judge can run from README |
| 13 | Dec 15 | Buffer → submit on Superteam Earn | Submitted |

**Cut rule:** if behind schedule, cut tools 8 → 9 → 10 → 4, never the three main tools.

---

## 6. Submission checklist
- [ ] Public GitHub repo, clean commit history from 3 Dec
- [ ] Live URL on Vercel
- [ ] README: setup, `.env.example`, "How Coingecko API is used", "How Solana is used", 2–4 screenshots/GIFs
- [ ] ≤ 3-min demo video: Cleanup (real SOL recovered) → Loss Report PDF → Safety Check
- [ ] Attribution on every data surface
- [ ] No keys in the repo (verified with `git log -p | grep -i CG-`)
- [ ] Build-in-public posts tagging @coingecko_api and @superteam

## 7. Risks
| Risk | Mitigation |
|---|---|
| Public RPC rate limits on big wallets | Helius key; paginate; cap scan at 5k accounts with a notice |
| Coingecko quota (500k/month) on a viral spike | Aggressive caching, per-IP limit, degrade gracefully |
| Tax-report accuracy | Average-cost method stated clearly; flag unknown cost basis; "not tax advice" |
| Burning something valuable | Hard value/liquidity limits in code + per-row opt-in + simulation |
| Analyst key ends 31 Dec | Prize plan (top 3) or downgrade to cached Demo endpoints |
