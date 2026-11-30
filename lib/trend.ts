import type { Round } from "./types";

/**
 * Does the machine pay out less as a session goes on?
 *
 * A raw hit rate by round number is misleading: if low multipliers (many lit holes) come up
 * early and high ones (few lit holes) late, hits drop for a perfectly ordinary reason.
 * So everything here compares like with like: early vs late rounds *within the same multiplier*.
 */

type TrendRound = Pick<Round, "session_id" | "at" | "multiplier" | "hit"> & { seq?: number | null };

export interface PlacedRound {
  multiplier: number;
  hit: boolean;
  /** 1-based position within its session. */
  position: number;
  /** Rounds in that session. */
  sessionLength: number;
  /** First half of its session (the middle round of an odd-length session counts as early). */
  early: boolean;
}

/** Places every round within its session, by the stored sequence number or else by time. */
export function placeRounds(rounds: readonly TrendRound[]): PlacedRound[] {
  const bySession = new Map<string, TrendRound[]>();
  for (const r of rounds) {
    const list = bySession.get(r.session_id);
    if (list) list.push(r);
    else bySession.set(r.session_id, [r]);
  }
  const out: PlacedRound[] = [];
  for (const list of bySession.values()) {
    const hasSeq = list.every((r) => typeof r.seq === "number");
    const sorted = [...list].sort((a, b) =>
      hasSeq && a.seq !== b.seq ? (a.seq as number) - (b.seq as number) : a.at < b.at ? -1 : a.at > b.at ? 1 : 0,
    );
    const n = sorted.length;
    sorted.forEach((r, i) => {
      out.push({ multiplier: r.multiplier, hit: r.hit, position: i + 1, sessionLength: n, early: i < Math.ceil(n / 2) });
    });
  }
  return out;
}

export interface TrendWindow {
  from: number;
  to: number;
  n: number;
  hits: number;
  rate: number;
  /** Hit rate to expect from the mix of multipliers in this window, at each multiplier's overall rate. */
  expected: number;
}

/** Hit rate by round number in windows (rounds 1–10, 11–20, …), pooled over sessions. */
export function trendWindows(placed: readonly PlacedRound[], size = 10): TrendWindow[] {
  const overall = new Map<number, { n: number; hits: number }>();
  for (const r of placed) {
    const o = overall.get(r.multiplier) ?? { n: 0, hits: 0 };
    o.n += 1;
    if (r.hit) o.hits += 1;
    overall.set(r.multiplier, o);
  }
  const windows = new Map<number, { n: number; hits: number; expected: number }>();
  for (const r of placed) {
    const index = Math.floor((r.position - 1) / size);
    const w = windows.get(index) ?? { n: 0, hits: 0, expected: 0 };
    const o = overall.get(r.multiplier)!;
    w.n += 1;
    if (r.hit) w.hits += 1;
    w.expected += o.hits / o.n;
    windows.set(index, w);
  }
  return [...windows.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, w]) => ({
      from: index * size + 1,
      to: (index + 1) * size,
      n: w.n,
      hits: w.hits,
      rate: w.hits / w.n,
      expected: w.expected / w.n,
    }));
}

/** Rounds needed in both the early and the late half before a multiplier is judged. */
export const MIN_ROUNDS_PER_HALF = 15;
const Z_05 = 1.96;
/** Upper critical values of χ² with 1 degree of freedom. */
export const CHI2_DF1_P05 = 3.841;
export const CHI2_DF1_P01 = 6.635;

export type DriftVerdict = "insufficient" | "none" | "late-lower" | "late-higher";

export interface MultiplierDrift {
  multiplier: number;
  early: { n: number; hits: number; rate: number | null };
  late: { n: number; hits: number; rate: number | null };
  /** Late rate − early rate. */
  diff: number | null;
  /** Two-proportion z statistic (negative = fewer hits late). Null when not enough data. */
  z: number | null;
  verdict: DriftVerdict;
}

function twoProportionZ(h1: number, n1: number, h2: number, n2: number): number | null {
  const pooled = (h1 + h2) / (n1 + n2);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  return se > 0 ? (h2 / n2 - h1 / n1) / se : null;
}

export function multiplierDrift(placed: readonly PlacedRound[], multipliers: readonly number[]): MultiplierDrift[] {
  return multipliers.map((multiplier) => {
    const e = { n: 0, hits: 0 };
    const l = { n: 0, hits: 0 };
    for (const r of placed) {
      if (r.multiplier !== multiplier) continue;
      const side = r.early ? e : l;
      side.n += 1;
      if (r.hit) side.hits += 1;
    }
    const enough = e.n >= MIN_ROUNDS_PER_HALF && l.n >= MIN_ROUNDS_PER_HALF;
    const z = enough ? twoProportionZ(e.hits, e.n, l.hits, l.n) : null;
    const verdict: DriftVerdict = !enough ? "insufficient" : z !== null && z <= -Z_05 ? "late-lower" : z !== null && z >= Z_05 ? "late-higher" : "none";
    return {
      multiplier,
      early: { ...e, rate: e.n > 0 ? e.hits / e.n : null },
      late: { ...l, rate: l.n > 0 ? l.hits / l.n : null },
      diff: e.n > 0 && l.n > 0 ? l.hits / l.n - e.hits / e.n : null,
      z,
      verdict,
    };
  });
}

export interface DriftSummary {
  verdict: DriftVerdict;
  /** Multipliers that had enough data and went into the combined test. */
  multipliersUsed: number[];
  /** Cochran–Mantel–Haenszel χ² (df = 1), early vs late, stratified by multiplier. */
  chi2: number | null;
  level: "none" | "p05" | "p01";
  /** Average late − early difference across the multipliers used, weighted by rounds. */
  diff: number | null;
}

/**
 * One combined answer across multipliers. Each multiplier is its own stratum, so a changing
 * mix of multipliers cannot create (or hide) a difference. A single test also avoids the
 * false alarms that come from judging five multipliers separately.
 */
export function driftSummary(rows: readonly MultiplierDrift[]): DriftSummary {
  const used = rows.filter((r) => r.verdict !== "insufficient");
  if (used.length === 0) return { verdict: "insufficient", multipliersUsed: [], chi2: null, level: "none", diff: null };
  let observed = 0;
  let expected = 0;
  let variance = 0;
  let diffSum = 0;
  let weight = 0;
  for (const r of used) {
    const n1 = r.early.n;
    const n2 = r.late.n;
    const n = n1 + n2;
    const hits = r.early.hits + r.late.hits;
    observed += r.late.hits;
    expected += (n2 * hits) / n;
    variance += (n1 * n2 * hits * (n - hits)) / (n * n * (n - 1));
    diffSum += (r.diff ?? 0) * n;
    weight += n;
  }
  const multipliersUsed = used.map((r) => r.multiplier);
  const diff = weight > 0 ? diffSum / weight : null;
  if (variance <= 0) return { verdict: "none", multipliersUsed, chi2: 0, level: "none", diff };
  const gap = Math.abs(observed - expected);
  const chi2 = Math.max(0, gap - 0.5) ** 2 / variance; // continuity corrected
  const level = chi2 > CHI2_DF1_P01 ? "p01" : chi2 > CHI2_DF1_P05 ? "p05" : "none";
  const verdict: DriftVerdict = level === "none" ? "none" : observed < expected ? "late-lower" : "late-higher";
  return { verdict, multipliersUsed, chi2, level, diff };
}

export const DRIFT_TEXT: Record<DriftVerdict, string> = {
  insufficient: "Одоохондоо батлах боломжгүй: аль ч үржвэр дээр эхэн, сүүл тус бүр 15 цохилт хүрээгүй байна.",
  none: "Ижил үржвэр дотор эхэн ба сүүлийн онох хувийн зөрүү статистикийн хувьд ач холбогдолгүй. Хандлага өөрчлөгдсөн гэх нотолгоо алга.",
  "late-lower":
    "Ижил үржвэр дээр ч тоглолтын сүүл хэсэгт онох хувь эхнээсээ статистикийн хувьд ач холбогдолтой буурсан. Энэ нь машины хандлага өөрчлөгддөгийн шинж байж болно.",
  "late-higher": "Ижил үржвэр дээр тоглолтын сүүл хэсэгт онох хувь эхнээсээ статистикийн хувьд ач холбогдолтой өссөн.",
};
