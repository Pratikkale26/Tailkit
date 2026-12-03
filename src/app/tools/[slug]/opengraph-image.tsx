import { ImageResponse } from "next/og";
import { OG_SIZE, OgCard, ogOptions } from "@/components/og/card";
import { CATEGORIES, TOOLS, getTool } from "@/tools/registry";

export const alt = "Tailkit tool";
export const size = OG_SIZE;
export const contentType = "image/png";

export function generateStaticParams() {
  return TOOLS.map((t) => ({ slug: t.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tool = getTool(slug);
  const cat = CATEGORIES.find((c) => c.id === tool?.category);
  return new ImageResponse(<OgCard eyebrow={cat?.label ?? "Tailkit"} title={tool?.title ?? "Tailkit"} body={tool?.job ?? ""} />, await ogOptions());
}
