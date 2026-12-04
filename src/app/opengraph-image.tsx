import { ImageResponse } from "next/og";
import { OG_SIZE, OgCard, ogOptions } from "@/components/og/card";

export const alt = "Tailkit: free Solana tools that do one job well";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(
    <OgCard eyebrow="Free tools for Solana" title="Free Solana tools that do one job well" body="Get SOL back from dead token accounts, check a token before you buy, export a tax loss report and more." />,
    await ogOptions(),
  );
}
