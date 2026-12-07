export type Category = "wallet" | "tokens" | "markets" | "calculators" | "payments";

export const CATEGORIES: { id: Category; label: string; blurb: string }[] = [
  { id: "wallet", label: "Wallet", blurb: "Clean up, audit and report on any Solana wallet" },
  { id: "tokens", label: "Tokens", blurb: "Check a token before you buy or sell it" },
  { id: "markets", label: "Markets", blurb: "Live views across Solana markets" },
  { id: "calculators", label: "Calculators", blurb: "Answers to the maths questions traders ask" },
  { id: "payments", label: "Payments", blurb: "Get paid in crypto and cash out in your currency" },
];

export type ToolMeta = {
  slug: string;
  title: string;
  job: string; // one line: what it does for you
  description: string; // SEO / page intro
  category: Category;
  icon: string; // lucide icon name, resolved in components/ToolIcon
  wallet?: "optional" | "required";
  featured?: boolean;
  keywords: string[];
};

export const TOOLS: ToolMeta[] = [
  {
    slug: "wallet-cleanup",
    title: "Wallet Cleanup",
    job: "Close empty and dead token accounts and get your SOL back",
    description:
      "Every token you've held leaves an account holding about 0.002 SOL. Find empty and worthless ones, choose exactly which to close, burn or sell, and recover the SOL.",
    category: "wallet",
    icon: "Sparkles",
    wallet: "required",
    featured: true,
    keywords: ["rent", "reclaim", "close account", "burn", "dust", "recover sol", "incinerator"],
  },
  {
    slug: "wallet-xray",
    title: "Wallet X-Ray",
    job: "Holdings, profit and loss, dead tokens and a tax loss report for any wallet",
    description:
      "See what a Solana wallet holds, how much of it can actually be sold, profit and loss per token, and export a loss report as PDF or CSV.",
    category: "wallet",
    icon: "ScanSearch",
    wallet: "optional",
    featured: true,
    keywords: ["pnl", "portfolio", "tax", "loss", "harvest", "csv", "pdf", "graveyard"],
  },
  {
    slug: "solana-wrapped",
    title: "Solana Wrapped",
    job: "Your year on Solana: activity, top tokens, best trade and the scams you dodged",
    description:
      "A wallet's year on Solana from its real transfers: active days, busiest month, most-moved tokens, best and worst trades, scam attempts dodged, and a card to share on X.",
    category: "wallet",
    icon: "Gift",
    keywords: ["wrapped", "year in review", "2026", "recap", "stats", "share", "persona"],
  },
  {
    slug: "address-poisoning",
    title: "Address Poisoning",
    job: "Find look-alike addresses planted in your history to steal your next transfer",
    description:
      "Scans a wallet's last 30 days of transfers for fake addresses that copy the start and end of ones you really use, shows the difference, and tells you if money ever went to one.",
    category: "wallet",
    icon: "ShieldAlert",
    keywords: ["address poisoning", "look-alike", "scam", "dust", "phishing", "fake address", "transfer", "security"],
  },
  {
    slug: "token-approvals",
    title: "Token Approvals",
    job: "See who else can move tokens out of your wallet, and revoke them in one click",
    description:
      "Old trading bots, limit orders and drainer sites can keep permission to move your tokens long after you've forgotten them. Find every token approval in a Solana wallet, see what it could take at today's prices, and revoke them in one transaction.",
    category: "wallet",
    icon: "KeyRound",
    wallet: "optional",
    keywords: ["revoke", "approval", "allowance", "delegate", "drainer", "permission", "security", "unlimited"],
  },
  {
    slug: "nft-check",
    title: "NFT Check",
    job: "What your NFTs are worth at floor, and which ones are scam airdrops",
    description:
      "Every NFT in a wallet, valued at today's floor price for collections Coingecko tracks, with phishing airdrops flagged and explained and liquidity-position NFTs kept safe.",
    category: "wallet",
    icon: "Gem",
    keywords: ["nft", "floor price", "scam nft", "spam", "phishing", "airdrop", "collection", "value"],
  },
  {
    slug: "token-check",
    title: "Token Safety Check",
    job: "Authorities, holders, liquidity and a live sell test on any token",
    description:
      "Mint and freeze authority read on-chain, holder concentration, real liquidity, pool age, buy and sell pressure, and a live quote to prove you can sell, explained in plain language with a risk verdict.",
    category: "tokens",
    icon: "ShieldCheck",
    featured: true,
    keywords: ["rug", "scam", "safety", "mint authority", "freeze", "holders", "honeypot"],
  },
  {
    slug: "can-i-sell",
    title: "Can I Sell?",
    job: "How much you'd really get if you sold, and how big a sale the pools can take",
    description:
      "What a sale of any size really returns, from live Jupiter quotes across every pool, and the largest sale the market can take before the price breaks.",
    category: "tokens",
    icon: "ArrowDownUp",
    wallet: "optional",
    keywords: ["exit", "liquidity", "slippage", "price impact", "sell"],
  },
  {
    slug: "pulse",
    title: "Solana Pulse",
    job: "What's trending on Solana right now, with a safety check on every pool",
    description:
      "Trending Solana pools with mint and freeze authority read on-chain and risk flags on each one, plus today's biggest gainers and losers among Solana coins and the market around them.",
    category: "markets",
    icon: "Activity",
    keywords: ["trending", "gainers", "losers", "movers", "hot", "market", "today"],
  },
  {
    slug: "whos-buying",
    title: "Who's Buying?",
    job: "Who bought and sold a token in the last 24 hours, and whether whales are in or out",
    description:
      "Every sizeable trade of a token in the last 24 hours, netted wallet by wallet: total buying versus selling, whales versus small traders, the biggest buyers and sellers, and which of them are top holders.",
    category: "tokens",
    icon: "Users",
    keywords: ["whales", "smart money", "buyers", "sellers", "flow", "accumulation", "trades", "dump"],
  },
  {
    slug: "converter",
    title: "Currency Converter",
    job: "Any token to 50+ currencies, including long-tail Solana tokens",
    description: "Convert SOL, USDC or any Solana token address to and from local currencies at live rates.",
    category: "markets",
    icon: "Repeat",
    keywords: ["convert", "fiat", "inr", "eur", "ngn", "price", "rate"],
  },
  {
    slug: "if-i-had-bought",
    title: "If I Had Bought…",
    job: "What an investment on any date would be worth today",
    description: "Pick a token, a date and an amount. See today's value, the best and worst points since, and how it compares with SOL, BTC and holding cash.",
    category: "calculators",
    icon: "History",
    keywords: ["what if", "investment", "return", "roi", "historical"],
  },
  {
    slug: "staking-yield",
    title: "Staking Yield",
    job: "Which liquid staking token actually pays the most, measured on-chain",
    description:
      "Compare JitoSOL, JupSOL, bSOL and other liquid staking tokens by the yield their pools actually paid last epoch, read on-chain, with what it earns on your SOL and whether the market price is above or below the SOL behind it.",
    category: "calculators",
    icon: "Percent",
    keywords: ["staking", "apy", "jitosol", "jupsol", "lst", "liquid staking", "yield", "msol", "bsol"],
  },
  {
    slug: "impermanent-loss",
    title: "Impermanent Loss",
    job: "Liquidity pool loss versus holding, with the pool's real fees included",
    description: "Calculate impermanent loss for a price change, then add fees earned from a real pool's volume to see the net result.",
    category: "calculators",
    icon: "Scale",
    keywords: ["il", "lp", "liquidity provider", "fees", "apr", "pool"],
  },
  {
    slug: "new-pools",
    title: "New Pools Radar",
    job: "Fresh Solana pools, filtered to drop the obvious risks",
    description: "A live list of new Solana pools with filters for liquidity, age and revoked authorities.",
    category: "markets",
    icon: "Radar",
    keywords: ["new tokens", "launch", "pump", "screener", "fresh pools"],
  },
  {
    slug: "tokenized-stocks",
    title: "Tokenized Stocks",
    job: "Tokenized stocks on Solana against their real-world price",
    description: "Compare onchain prices of tokenized stocks and ETFs with their reference price, and see the premium, discount and liquidity.",
    category: "markets",
    icon: "Landmark",
    keywords: ["xstocks", "rwa", "stocks", "nvda", "tsla", "premium", "etf"],
  },
  {
    slug: "cash-out",
    title: "Cash Out Rate",
    job: "What your USDC, USDT or SOL really fetches in your currency, and where",
    description:
      "Compare what local exchanges actually pay for USDC, USDT or SOL in your currency with the official rate, best first, including whether swapping on Solana first gets you more.",
    category: "payments",
    icon: "Banknote",
    keywords: ["cash out", "off-ramp", "sell usdc", "usdt inr", "p2p rate", "inr", "ngn", "ars", "exchange rate", "withdraw"],
  },
  {
    slug: "payment-request",
    title: "Payment Request",
    job: "A Solana Pay QR priced in your own currency, with live confirmation",
    description: "Enter an amount in your currency, get a Solana Pay link and QR for USDC or SOL at the live rate, and see the moment it's paid.",
    category: "payments",
    icon: "QrCode",
    keywords: ["solana pay", "invoice", "qr", "get paid", "merchant", "freelancer"],
  },
];

export function getTool(slug: string) {
  return TOOLS.find((t) => t.slug === slug);
}
