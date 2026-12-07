import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight } from "lucide-react";
import { cardQuery } from "@/lib/wrapped-share";
import { LoadingRows } from "@/components/ui";

// A shared Solana Wrapped card. The link carries the card's numbers, so posting it on X
// unfurls into the card itself; visitors get a button to make their own.

type Props = PageProps<"/wrapped">;

async function card(searchParams: Props["searchParams"]) {
  const q = cardQuery(await searchParams);
  const title = q.get("t");
  const year = q.get("y") ?? "";
  return { q, title, year, img: `/api/wrapped-card?${q}` };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { title, year, img, q } = await card(searchParams);
  const heading = title ? `${title}: my Solana ${year}`.trim() : "Solana Wrapped";
  const description = q.get("l") || "Your year on Solana, read from the chain. Free, no sign-up.";
  return {
    title: heading,
    description,
    robots: { index: false },
    openGraph: { title: heading, description, images: [{ url: img, width: 1200, height: 630, alt: heading }] },
    twitter: { card: "summary_large_image", title: heading, description, images: [img] },
  };
}

export default function WrappedShare(props: Props) {
  return (
    <Suspense fallback={<LoadingRows rows={4} />}>
      <Shared searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Shared({ searchParams }: { searchParams: Props["searchParams"] }) {
  const { title, year, img } = await card(searchParams);
  return (
    <div className="mx-auto flex max-w-3xl flex-col items-start gap-6">
      <div className="flex flex-col gap-2">
        <p className="eyebrow text-ink-3">Solana Wrapped {year}</p>
        <h1 className="headline text-[34px] leading-none uppercase sm:text-[44px]">{title ?? "A Solana year"}</h1>
        <p className="text-[15px] text-ink-2">Every number on this card was read from the chain and Coingecko. What was your year?</p>
      </div>
      {title && (
        // eslint-disable-next-line @next/next/no-img-element -- generated PNG
        <img src={img} alt={`Solana Wrapped ${year}: ${title}`} width={1200} height={630} className="h-auto w-full rounded-lg border-2 border-edge shadow-hard" />
      )}
      <Link
        href="/tools/solana-wrapped"
        className="lift inline-flex h-12 items-center gap-2 rounded-lg border-2 border-edge bg-brand px-5 text-[15px] font-semibold text-brand-ink shadow-hard-sm"
      >
        Wrap your own year <ArrowRight className="size-4" aria-hidden />
      </Link>
      <p className="text-[13px] text-ink-3">Free, no sign-up. Paste any wallet address; nothing is signed.</p>
    </div>
  );
}
