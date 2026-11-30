const intFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export const fmtInt = (n: number): string => intFormat.format(Math.round(n));
export const fmtSigned = (n: number): string => (n > 0 ? `+${fmtInt(n)}` : fmtInt(n));
export const fmtPct = (p: number | null, digits = 1): string => (p === null ? "–" : `${(p * 100).toFixed(digits)}%`);

const pad = (n: number): string => String(n).padStart(2, "0");

export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtDate(iso: string): string {
  return fmtDateTime(iso).slice(0, 10);
}

/** Parses a whole number typed by the user; empty or invalid input gives null. */
export function parseIntInput(s: string): number | null {
  const cleaned = s.replace(/[,\s]/g, "");
  if (!/^-?\d+$/.test(cleaned)) return null;
  return Number(cleaned);
}

export const TX_LABEL = {
  buy: "Худалдаж авсан",
  deposit: "Хадгалуулсан",
  withdraw: "Хадгалуулснаас авсан",
  spend: "Зарцуулсан",
  adjust: "Засвар",
} as const;

function csvCell(v: string | number | boolean | null): string {
  if (v === null) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV text with a UTF-8 BOM so Excel reads Cyrillic correctly. */
export function toCsv(header: string[], rows: (string | number | boolean | null)[][]): string {
  return "﻿" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
