import { money } from "@/lib/fx";
import { COUNTRY_NOTES, type Country, type LossRow, type TokenPnl } from "@/lib/xray";

export type ReportInput = {
  address: string;
  preparedFor: string;
  country: Country;
  currency: string;
  perUsd: number;
  open: LossRow[];
  realized: TokenPnl[];
};

const DISCLAIMER =
  "Not tax advice. Figures come from on-chain swaps indexed by Coingecko, using average cost. Realised totals are all-time and not split by tax year. Amounts are converted at the exchange rate on the report date, not the date of each trade. Verify with an accountant or tax software before filing.";

function filename(i: ReportInput, ext: string) {
  return `tailkit-loss-report-${i.address.slice(0, 6)}-${new Date().toISOString().slice(0, 10)}.${ext}`;
}

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  // Guard against spreadsheet formula injection from token names; plain numbers stay numbers.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function exportLossCsv(i: ReportInput) {
  const c = i.currency.toUpperCase();
  const f = (usd: number | null) => (usd == null ? "" : (usd * i.perUsd).toFixed(2));
  const lines: string[] = [];
  lines.push(["section", "token", "name", "mint", "amount", `cost_basis_${c}`, `value_now_${c}`, `bought_${c}`, `sold_${c}`, `gain_loss_${c}`, "has_market"].map(csvCell).join(","));
  for (const r of i.open) lines.push(["unrealised", r.symbol, r.name, r.mint, r.amount, f(r.costBasisUsd), f(r.valueUsd), "", "", f(r.unrealizedUsd), r.sellable ? "yes" : "no"].map(csvCell).join(","));
  for (const t of i.realized) lines.push(["realised", t.symbol, t.name, t.mint, t.soldAmount, "", "", f(t.boughtUsd), f(t.soldUsd), f(t.realizedUsd), ""].map(csvCell).join(","));
  lines.push("");
  lines.push([`Wallet ${i.address}`, `Currency ${c} (1 USD = ${i.perUsd.toFixed(4)} ${c})`, `Generated ${new Date().toISOString()}`, "Data: Coingecko API"].map(csvCell).join(","));
  lines.push(csvCell(DISCLAIMER));
  download(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }), filename(i, "csv"));
}

export async function exportLossPdf(i: ReportInput) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 40;
  const cur = i.currency;
  // jsPDF's built-in fonts only cover Latin-1, so use ISO codes rather than symbols like ₹ or ₦.
  const m = (usd: number | null) => (usd == null ? "-" : `${money(usd * i.perUsd, "usd").replace("$", "")} ${cur.toUpperCase()}`);
  const ascii = (s: string) => s.replace(/[^\x20-\x7E]/g, "?");
  const openLoss = i.open.reduce((s, r) => s + (r.unrealizedUsd ?? 0), 0);
  const realLoss = i.realized.reduce((s, t) => s + t.realizedUsd, 0);
  const notes = COUNTRY_NOTES[i.country];
  const ink: [number, number, number] = [22, 21, 15];
  const grey: [number, number, number] = [110, 108, 100];

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...ink);
  doc.text("Crypto loss report", M, 56);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...grey);
  const meta = [
    i.preparedFor ? `Prepared for: ${ascii(i.preparedFor)}` : null,
    `Wallet: ${i.address}`,
    `Network: Solana · Currency: ${cur.toUpperCase()} (1 USD = ${i.perUsd.toFixed(4)} ${cur.toUpperCase()})`,
    `Generated: ${new Date().toUTCString()} · Country notes: ${notes.label}`,
  ].filter(Boolean) as string[];
  meta.forEach((l, k) => doc.text(l.replace("·", "-").replace("·", "-"), M, 74 + k * 12));

  let y = 74 + meta.length * 12 + 14;
  doc.setDrawColor(220, 218, 210);
  doc.line(M, y, W - M, y);
  y += 22;
  const box = (x: number, label: string, value: string) => {
    doc.setFontSize(8);
    doc.setTextColor(...grey);
    doc.text(label, x, y);
    doc.setFontSize(13);
    doc.setTextColor(180, 35, 24);
    doc.text(value, x, y + 16);
  };
  const third = (W - 2 * M) / 3;
  box(M, "UNREALISED LOSSES (OPEN)", m(openLoss));
  box(M + third, "REALISED LOSSES (ALL TIME)", m(realLoss));
  box(M + 2 * third, "TOTAL", m(openLoss + realLoss));
  y += 40;

  doc.setFontSize(9);
  doc.setTextColor(...ink);
  const noteLines = doc.splitTextToSize(ascii(`${notes.label}: ${notes.summary} ${notes.rules.join(" ")}`), W - 2 * M);
  doc.text(noteLines, M, y);
  y += noteLines.length * 11 + 10;

  const tableStyle = {
    theme: "plain" as const,
    styles: { font: "helvetica", fontSize: 8, cellPadding: 4, textColor: ink },
    headStyles: { fontStyle: "bold" as const, textColor: grey, lineColor: [220, 218, 210] as [number, number, number], lineWidth: { bottom: 0.5 } },
    margin: { left: M, right: M },
  };

  if (i.open.length) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Open positions at a loss", M, y);
    autoTable(doc, {
      ...tableStyle,
      startY: y + 6,
      head: [["Token", "Mint", "Amount", "Cost basis", "Value now", "Loss", "Market"]],
      body: i.open.map((r) => [ascii(r.symbol), `${r.mint.slice(0, 6)}...${r.mint.slice(-4)}`, r.amount.toLocaleString("en-US", { maximumFractionDigits: 2 }), m(r.costBasisUsd), m(r.valueUsd), m(r.unrealizedUsd), r.sellable ? "Yes" : "No"]),
      columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24;
  }

  if (i.realized.length) {
    if (y > doc.internal.pageSize.getHeight() - 120) {
      doc.addPage();
      y = 56;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Losses already realised (all time)", M, y);
    autoTable(doc, {
      ...tableStyle,
      startY: y + 6,
      head: [["Token", "Mint", "Bought", "Sold", "Realised loss", "Buys / sells"]],
      body: i.realized.map((t) => [ascii(t.symbol), `${t.mint.slice(0, 6)}...${t.mint.slice(-4)}`, m(t.boughtUsd), m(t.soldUsd), m(t.realizedUsd), `${t.buyCount} / ${t.sellCount}`]),
      columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
    });
  }

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    const H = doc.internal.pageSize.getHeight();
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...grey);
    doc.text(doc.splitTextToSize(DISCLAIMER, W - 2 * M - 60), M, H - 34);
    doc.text("Made with Tailkit - Data: Coingecko API", M, H - 14);
    doc.text(`${p} / ${pages}`, W - M, H - 14, { align: "right" });
  }

  doc.save(filename(i, "pdf"));
}
