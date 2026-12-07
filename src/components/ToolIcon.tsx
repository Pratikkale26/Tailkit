import { Activity, ArrowDownUp, Banknote, Gem, Gift, History, KeyRound, Landmark, Percent, QrCode, Radar, Repeat, Scale, ScanSearch, ShieldAlert, ShieldCheck, Sparkles, Users, Wrench, type LucideIcon } from "lucide-react";
import type { Category } from "@/tools/registry";

const ICONS: Record<string, LucideIcon> = { Activity, ArrowDownUp, Banknote, Gem, Gift, History, KeyRound, Landmark, Percent, QrCode, Radar, Repeat, Scale, ScanSearch, ShieldAlert, ShieldCheck, Sparkles, Users };

export function ToolIcon({ name, className, strokeWidth = 1.5 }: { name: string; className?: string; strokeWidth?: number }) {
  const Icon = ICONS[name] ?? Wrench;
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden />;
}

/** Each category has its own colour, used on icon tiles. Full class names so Tailwind sees them. */
export const CATEGORY_BG: Record<Category, string> = {
  wallet: "bg-cat-wallet",
  tokens: "bg-cat-tokens",
  markets: "bg-cat-markets",
  calculators: "bg-cat-calculators",
  payments: "bg-cat-payments",
};

const TILE = {
  sm: "size-6 rounded-md border-[1.5px] [&>svg]:size-3.5",
  md: "size-10 rounded-lg border-2 [&>svg]:size-5",
  lg: "size-14 rounded-xl border-2 shadow-hard-sm [&>svg]:size-7",
};

export function ToolTile({ icon, category, size = "md", className }: { icon: string; category: Category; size?: keyof typeof TILE; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center border-edge text-[#111110] ${CATEGORY_BG[category]} ${TILE[size]} ${className ?? ""}`}>
      <ToolIcon name={icon} strokeWidth={2} />
    </span>
  );
}
