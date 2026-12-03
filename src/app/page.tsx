import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Gauge, KeyRound } from "lucide-react";
import { CATEGORIES, TOOLS } from "@/tools/registry";
import { ToolIcon } from "@/components/ToolIcon";

export default function Home() {
  const featured = TOOLS.filter((t) => t.featured);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-12">
      <section className="flex flex-col gap-4 pt-2">
        <h1 className="max-w-3xl text-3xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-[42px]">
          Free Solana tools that each do one job, properly.
        </h1>
        <p className="max-w-2xl text-[15px] leading-relaxed text-ink-2 sm:text-base">
          Get SOL back from dead token accounts, check a token before you buy it, export a loss report for your accountant. No sign-up. Paste an address, or connect a wallet
          only when a tool needs to send a transaction.
        </p>
        <p className="num text-[13px] text-ink-3">
          {TOOLS.length} tools · Solana mainnet · live data from Coingecko API
        </p>
      </section>

      <section aria-labelledby="featured" className="flex flex-col gap-3">
        <h2 id="featured" className="text-[12px] font-semibold tracking-wider text-ink-3 uppercase">
          Start here
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          {featured.map((t) => (
            <Link key={t.slug} href={`/tools/${t.slug}`} className="group flex flex-col gap-3 rounded-lg border border-line bg-surface p-5 transition-colors hover:border-line-strong">
              <div className="flex items-center justify-between">
                <span className="flex size-9 items-center justify-center rounded-md bg-sunken">
                  <ToolIcon name={t.icon} className="size-5 text-ink" />
                </span>
                <ArrowUpRight className="size-4 text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
              </div>
              <div className="flex flex-col gap-1">
                <h3 className="font-semibold">{t.title}</h3>
                <p className="text-sm leading-relaxed text-ink-2">{t.job}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="How Tailkit works" className="grid gap-4 rounded-lg border border-line bg-surface p-5 sm:grid-cols-3">
        {[
          { icon: KeyRound, title: "Read-only until you sign", body: "Paste any address to look. Nothing moves unless you approve a transaction in your own wallet, and Cleanup refuses to burn anything worth more than $5." },
          { icon: Gauge, title: "Measured, not guessed", body: "Can a token really be sold? Tailkit asks for a live Jupiter quote instead of trusting reported liquidity, which is often inflated." },
          { icon: BadgeCheck, title: "Free, no account", body: "No sign-up, no tracking and no fee on top of your swaps. Prices, pools and history come live from the Coingecko API." },
        ].map((f) => (
          <div key={f.title} className="flex flex-col gap-1.5">
            <f.icon className="size-4.5 text-accent" aria-hidden />
            <p className="text-sm font-semibold">{f.title}</p>
            <p className="text-[13px] leading-relaxed text-ink-2">{f.body}</p>
          </div>
        ))}
      </section>

      {CATEGORIES.map((c) => {
        const tools = TOOLS.filter((t) => t.category === c.id);
        if (!tools.length) return null;
        return (
          <section key={c.id} id={c.id} aria-labelledby={`h-${c.id}`} className="flex scroll-mt-20 flex-col gap-3">
            <div className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
              <h2 id={`h-${c.id}`} className="font-semibold">
                {c.label}
              </h2>
              <p className="hidden text-[13px] text-ink-3 sm:block">{c.blurb}</p>
            </div>
            <ul className="flex flex-col">
              {tools.map((t) => (
                <li key={t.slug}>
                  <Link href={`/tools/${t.slug}`} className="group -mx-3 flex items-center gap-4 rounded-md px-3 py-3 hover:bg-surface">
                    <ToolIcon name={t.icon} className="size-5 shrink-0 text-ink-2" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{t.title}</p>
                      <p className="text-sm text-ink-3">{t.job}</p>
                    </div>
                    {t.wallet === "required" && <span className="hidden text-[12px] text-ink-3 sm:block">Wallet</span>}
                    <ArrowUpRight className="size-4 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
