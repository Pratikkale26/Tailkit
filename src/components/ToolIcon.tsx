import { ArrowDownUp, History, Landmark, QrCode, Radar, Repeat, Scale, ScanSearch, ShieldCheck, Sparkles, Wrench, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = { ArrowDownUp, History, Landmark, QrCode, Radar, Repeat, Scale, ScanSearch, ShieldCheck, Sparkles };

export function ToolIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Wrench;
  return <Icon className={className} strokeWidth={1.5} aria-hidden />;
}
