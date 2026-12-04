import Link from "next/link";
import { ArrowRight, ArrowUpRight, BadgeCheck, Gauge, KeyRound } from "lucide-react";
import { CATEGORIES, TOOLS } from "@/tools/registry";
import { CATEGORY_BG, ToolTile } from "@/components/ToolIcon";
import { HomePaste } from "@/components/HomePaste";

const PROMISES = [
  {
    icon: KeyRound,
    title: "Read-only until you sign",
    body: "Paste any address to look. Nothing moves unless you approve a transaction in your own wallet, and Cleanup refuses to burn anything worth more than $5.",
    bg: "bg-cat-wallet",
  },
  {
    icon: Gauge,
    title: "Measured, not guessed",
    body: "Can a token really be sold? Tailkit asks for a live Jupiter quote instead of trusting reported liquidity, which is often inflated.",
    bg: "bg-cat-markets",
  },
  {
    icon: BadgeCheck,
    title: "Free, no account",
    body: "No sign-up, no tracking and no fee on top of your swaps. Prices, pools and history come live from the Coingecko API.",
    bg: "bg-cat-tokens",
  },
];

// Two headline tools get double-width, colour-filled cards; with 10 tools that fills a 3-column grid exactly.
// Featured tools take two columns. Keep (tools + featured) a multiple of 6 so both grid widths fill.
const FEATURED = ["wallet-cleanup", "pulse", "address-poisoning"];
const BIG = new Set(FEATURED);
const rank = (slug: string) => (BIG.has(slug) ? FEATURED.indexOf(slug) : FEATURED.length);
const ORDERED = [...TOOLS].sort((a, b) => rank(a.slug) - rank(b.slug));

const press =
  "inline-flex h-12 items-center gap-2 rounded-lg border-2 border-edge px-5 font-semibold shadow-hard transition-[transform,box-shadow] hover:-translate-x-px hover:-translate-y-px active:translate-x-0.5 active:translate-y-0.5 active:shadow-none";

export default function Home() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-14 pb-6">
      <section className="grid items-start gap-8 pt-2 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="eyebrow inline-flex items-center gap-1.5 text-ink-2">
              <span className="size-2 rounded-full bg-accent" aria-hidden /> Tailkit · Solana mainnet
            </span>
            <span className="eyebrow rounded-md border-[1.5px] border-edge bg-brand px-2 py-0.5 text-brand-ink shadow-hard-sm">Live Coingecko data</span>
          </div>
          <h1 className="headline text-[40px] leading-[0.95] tracking-[-0.03em] uppercase sm:text-[54px] xl:text-[58px]">
            Solana tools that do one job.
            <br />
            <span className="mt-3 inline-block -rotate-1 rounded-lg border-2 border-edge bg-brand px-3 pb-1 text-brand-ink shadow-hard">Properly.</span>
          </h1>
          <p className="max-w-xl text-[16px] leading-relaxed text-ink-2 sm:text-[17px]">
            Get SOL back from dead token accounts, check a token before you buy it, see what a wallet is <strong className="text-ink">really</strong> worth, and get paid in
            your own currency. No sign-up. Connect a wallet only when a tool has to send a transaction.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/tools/wallet-cleanup" className={`${press} bg-ink text-paper`}>
              Reclaim my SOL <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link href="/tools/token-check" className={`${press} bg-surface`}>
              Check a token
            </Link>
          </div>
        </div>
        <div className="flex flex-col gap-5">
          <HomePaste />
          <dl className="grid grid-cols-3 overflow-hidden rounded-xl border-2 border-edge bg-surface">
            {[
              ["Tools", String(TOOLS.length)],
              ["Sign-ups", "0"],
              ["Extra fees", "0%"],
            ].map(([k, v], i) => (
              <div key={k} className={`flex flex-col gap-1 px-4 py-3 ${i ? "border-l-2 border-edge" : ""}`}>
                <dt className="eyebrow text-ink-3">{k}</dt>
                <dd className="headline text-3xl sm:text-4xl">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section aria-labelledby="all-tools" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-edge pb-3">
          <h2 id="all-tools" className="headline text-3xl uppercase">
            All tools <span className="num text-base font-medium text-ink-3">{TOOLS.length}</span>
          </h2>
          <ul className="flex flex-wrap gap-1.5" aria-label="Categories">
            {CATEGORIES.map((c) => (
              <li key={c.id} className="eyebrow inline-flex items-center gap-1.5 rounded-md border-[1.5px] border-edge bg-surface px-2 py-1 text-ink-2">
                <span className={`size-2.5 rounded-sm border-[1.5px] border-edge ${CATEGORY_BG[c.id]}`} aria-hidden />
                {c.label}
              </li>
            ))}
          </ul>
        </div>
        <ul className="grid grid-flow-row-dense gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ORDERED.map((t) => {
            const big = BIG.has(t.slug);
            const cat = CATEGORIES.find((c) => c.id === t.category)!;
            return (
              <li key={t.slug} className={`flex ${big ? "sm:col-span-2" : ""}`}>
                <Link
                  href={`/tools/${t.slug}`}
                  className={`card lift group flex w-full flex-col gap-4 p-5 ${big ? `${CATEGORY_BG[t.category]} text-[#111110] sm:p-6` : ""}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <ToolTile icon={t.icon} category={t.category} className={big ? "bg-white" : ""} />
                    <span className={`eyebrow text-[10px] ${big ? "text-[#111110]" : "text-ink-3"}`}>{cat.label}</span>
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5">
                    <h3 className={`headline ${big ? "text-[28px] leading-tight uppercase" : "text-xl"}`}>{t.title}</h3>
                    <p className={`text-sm leading-relaxed ${big ? "max-w-md text-[15px] font-medium text-[#111110]" : "text-ink-2"}`}>{t.job}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`eyebrow rounded-md border-[1.5px] px-1.5 py-0.5 text-[10px] ${big ? "border-[#111110] bg-white text-[#111110]" : "border-line-strong text-ink-2"}`}
                    >
                      {t.wallet === "required" ? "Wallet to act" : "No wallet needed"}
                    </span>
                    <ArrowUpRight className={`size-5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${big ? "" : "text-ink-3 group-hover:text-ink"}`} aria-hidden />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="How Tailkit works" className="grid gap-4 md:grid-cols-3">
        {PROMISES.map((f) => (
          <div key={f.title} className="card flex flex-col gap-3 p-5">
            <span className={`flex size-10 items-center justify-center rounded-lg border-2 border-edge text-[#111110] ${f.bg}`}>
              <f.icon className="size-5" strokeWidth={2} aria-hidden />
            </span>
            <p className="headline text-lg">{f.title}</p>
            <p className="text-sm leading-relaxed text-ink-2">{f.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
