import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronRight } from "lucide-react";
import { CATEGORIES, TOOLS, getTool } from "@/tools/registry";
import { ToolIcon } from "@/components/ToolIcon";
import { ToolLoader } from "@/tools/ToolLoader";
import { Attribution } from "@/components/Attribution";
import { LoadingRows } from "@/components/ui";

export function generateStaticParams() {
  return TOOLS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata(props: PageProps<"/tools/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const tool = getTool(slug);
  if (!tool) return {};
  return {
    title: tool.title,
    description: tool.description,
    keywords: tool.keywords,
    openGraph: { title: `${tool.title} · Tailkit`, description: tool.job },
  };
}

export default function ToolPage(props: PageProps<"/tools/[slug]">) {
  return (
    <Suspense fallback={<LoadingRows rows={4} />}>
      <ToolContent params={props.params} />
    </Suspense>
  );
}

async function ToolContent({ params }: { params: PageProps<"/tools/[slug]">["params"] }) {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) notFound();
  const category = CATEGORIES.find((c) => c.id === tool.category);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-[13px] text-ink-3">
        <Link href="/" className="hover:text-ink">
          Tools
        </Link>
        <ChevronRight className="size-3.5" aria-hidden />
        <Link href={`/#${tool.category}`} className="hover:text-ink">
          {category?.label}
        </Link>
      </nav>
      <header className="flex items-start gap-4">
        <span className="hidden size-11 shrink-0 items-center justify-center rounded-lg border border-line bg-surface sm:flex">
          <ToolIcon name={tool.icon} className="size-5.5" />
        </span>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{tool.title}</h1>
          <p className="max-w-2xl text-[15px] leading-relaxed text-ink-2">{tool.description}</p>
        </div>
      </header>
      <Suspense fallback={<LoadingRows rows={3} />}>
        <ToolLoader slug={tool.slug} />
      </Suspense>
      <footer className="border-t border-line pt-4">
        <Attribution />
      </footer>
    </div>
  );
}
