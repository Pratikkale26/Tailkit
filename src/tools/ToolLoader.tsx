"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { LoadingRows } from "@/components/ui";

const loading = () => <LoadingRows rows={3} />;

// Each tool is its own chunk, loaded only on its page.
const TOOL_COMPONENTS: Record<string, ComponentType> = {
  "token-check": dynamic(() => import("./token-check/Tool"), { loading }),
  "wallet-cleanup": dynamic(() => import("./wallet-cleanup/Tool"), { loading }),
  "wallet-xray": dynamic(() => import("./wallet-xray/Tool"), { loading }),
  converter: dynamic(() => import("./converter/Tool"), { loading }),
  "if-i-had-bought": dynamic(() => import("./if-i-had-bought/Tool"), { loading }),
  "impermanent-loss": dynamic(() => import("./impermanent-loss/Tool"), { loading }),
  "can-i-sell": dynamic(() => import("./can-i-sell/Tool"), { loading }),
  "new-pools": dynamic(() => import("./new-pools/Tool"), { loading }),
  "tokenized-stocks": dynamic(() => import("./tokenized-stocks/Tool"), { loading }),
  "whos-buying": dynamic(() => import("./whos-buying/Tool"), { loading }),
  "staking-yield": dynamic(() => import("./staking-yield/Tool"), { loading }),
  "solana-wrapped": dynamic(() => import("./solana-wrapped/Tool"), { loading }),
  "address-poisoning": dynamic(() => import("./address-poisoning/Tool"), { loading }),
  "token-approvals": dynamic(() => import("./token-approvals/Tool"), { loading }),
  "nft-check": dynamic(() => import("./nft-check/Tool"), { loading }),
  pulse: dynamic(() => import("./pulse/Tool"), { loading }),
  "cash-out": dynamic(() => import("./cash-out/Tool"), { loading }),
  "payment-request": dynamic(() => import("./payment-request/Tool"), { loading }),
};

export function ToolLoader({ slug }: { slug: string }) {
  const Tool = TOOL_COMPONENTS[slug];
  if (!Tool) return <p className="text-sm text-ink-3">This tool is being built.</p>;
  return <Tool />;
}
