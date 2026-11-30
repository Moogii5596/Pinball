import type { Round } from "./types";

/** z for a one-sided 90% lower bound on the lit-hole probability. */
export const Z_CAUTIOUS = 1.28;
/** z for the Wilson interval used in per-multiplier verdicts. */
export const Z_WILSON = 1.64;
export const MIN_ROUNDS_FOR_VERDICT = 30;
export const MIN_ROUNDS_FOR_CHI_SQUARE = 60;

export type Verdict = "insufficient" | "profitable" | "losing" | "unclear";

export const VERDICT_LABEL: Record<Verdict, string> = {
  insufficient: "дата дутуу",
  profitable: "ашигтай",
  losing: "алдагдалтай",
  unclear: "тодорхойгүй",
};

/** How many times the ball landed in each hole. Index 0 = hole 1. */
export function holeCounts(
  rounds: readonly Pick<Round, "landed_hole">[],
  holeCount: number,
): number[] {
  const counts = new Array<number>(holeCount).fill(0);
  for (const r of rounds) {
    if (Number.isInteger(r.landed_hole) && r.landed_hole >= 1 && r.landed_hole <= holeCount) {
      counts[r.landed_hole - 1] += 1;
    }
  }
  return counts;
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/** Dirichlet posterior mean with α=1 per hole: p_i = (c_i + 1) / (N + K). */
export function holeProbabilities(counts: readonly number[]): number[] {
  const k = counts.length;
  const n = sum(counts);
  return counts.map((c) => (c + 1) / (n + k));
}

export interface LitEstimate {
  /** Posterior mean probability of landing in a lit hole. */
  mean: number;
  sd: number;
  /** Cautious estimate: max(0, mean − 1.28·sd). */
  lo: number;
  /** Rounds observed on this machine. */
  n: number;
}

/** Probability that the ball lands in one of the lit holes (1-based numbers). */
export function litProbability(counts: readonly number[], litHoles: readonly number[]): LitEstimate {
  const k = counts.length;
  const n = sum(counts);
  const lit = new Set(litHoles.filter((h) => Number.isInteger(h) && h >= 1 && h <= k));
  let a = 0;
  for (const h of lit) a += counts[h - 1] + 1;
  const mean = a / (n + k);
  const sd = Math.sqrt((mean * (1 - mean)) / (n + k + 1));
  const lo = Math.max(0, mean - Z_CAUTIOUS * sd);
  return { mean, sd, lo, n };
}

/** Hit probability needed to break even at a multiplier. */
export function breakEven(multiplier: number): number {
  return 1 / multiplier;
}

/** Kelly fraction for a bet paying `multiplier`× the stake (stake included). */
export function kellyFraction(p: number, multiplier: number): number {
  if (multiplier <= 1) return 0;
  return (p * multiplier - 1) / (multiplier - 1);
}

export interface BetInput {
  /** Marbles currently in hand. */
  inHand: number;
  multiplier: number;
  /** Cautious probability of hitting a lit hole. */
  lo: number;
  minBet: number;
  /** 0 = unlimited. */
  maxBet: number;
  /** Share of full Kelly to stake (0.25, 0.5 or 1). */
  kellyShare: number;
}

export interface BetAdvice {
  /** Total marbles to stake. */
  bet: number;
  /** Marbles to add on top of the minimum bet. */
  extra: number;
  /** Raw Kelly fraction; ≤ 0 means no proven edge. */
  f: number;
  hasEdge: boolean;
  /** False when the marbles in hand do not cover the minimum bet. */
  canPlay: boolean;
}

export function recommendBet(input: BetInput): BetAdvice {
  const { inHand, multiplier, lo, minBet, maxBet, kellyShare } = input;
  const f = kellyFraction(lo, multiplier);
  const hasEdge = f > 0;
  let bet = minBet;
  if (hasEdge) {
    bet = Math.floor(inHand * f * kellyShare);
    if (maxBet > 0) bet = Math.min(bet, maxBet);
    bet = Math.max(bet, minBet);
  }
  bet = Math.max(0, Math.min(bet, Math.floor(inHand)));
  return { bet, extra: Math.max(0, bet - minBet), f, hasEdge, canPlay: inHand >= minBet };
}

export interface Interval {
  lo: number;
  hi: number;
}

export function wilsonInterval(successes: number, n: number, z: number = Z_WILSON): Interval {
  if (n <= 0) return { lo: 0, hi: 1 };
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { lo: Math.max(0, centre - half), hi: Math.min(1, centre + half) };
}

export function multiplierVerdict(hits: number, n: number, multiplier: number): Verdict {
  if (n < MIN_ROUNDS_FOR_VERDICT) return "insufficient";
  const { lo, hi } = wilsonInterval(hits, n);
  if (lo * multiplier > 1) return "profitable";
  if (hi * multiplier < 1) return "losing";
  return "unclear";
}

export interface MultiplierRow {
  multiplier: number;
  count: number;
  /** Share of all rounds in which this multiplier came up. */
  frequency: number;
  hits: number;
  hitRate: number | null;
  breakEven: number;
  /** Marbles returned per marble staked, at the bets actually placed. */
  avgReturn: number | null;
  /** Expected return per marble at a flat stake: hitRate × multiplier. */
  flatReturn: number | null;
  interval: Interval;
  verdict: Verdict;
}

type StatRound = Pick<Round, "multiplier" | "bet" | "hit">;

export const payout = (r: StatRound): number => (r.hit ? r.bet * r.multiplier : 0);
export const roundNet = (r: StatRound): number => payout(r) - r.bet;

export function multiplierTable(
  rounds: readonly StatRound[],
  multipliers: readonly number[],
): MultiplierRow[] {
  const total = rounds.length;
  return multipliers.map((m) => {
    const rs = rounds.filter((r) => r.multiplier === m);
    const count = rs.length;
    const hits = rs.filter((r) => r.hit).length;
    const wagered = sum(rs.map((r) => r.bet));
    const returned = sum(rs.map(payout));
    return {
      multiplier: m,
      count,
      frequency: total > 0 ? count / total : 0,
      hits,
      hitRate: count > 0 ? hits / count : null,
      breakEven: breakEven(m),
      avgReturn: wagered > 0 ? returned / wagered : null,
      flatReturn: count > 0 ? (hits / count) * m : null,
      interval: wilsonInterval(hits, count),
      verdict: multiplierVerdict(hits, count, m),
    };
  });
}

export interface PlayStats {
  rounds: number;
  hits: number;
  hitRate: number | null;
  wagered: number;
  returned: number;
  net: number;
  /** Returned / wagered. */
  returnRate: number | null;
  /** Return rate had every round been played with the same stake. */
  flatReturnRate: number | null;
}

export function playStats(rounds: readonly StatRound[]): PlayStats {
  const n = rounds.length;
  const hits = rounds.filter((r) => r.hit).length;
  const wagered = sum(rounds.map((r) => r.bet));
  const returned = sum(rounds.map(payout));
  const flat = sum(rounds.map((r) => (r.hit ? r.multiplier : 0)));
  return {
    rounds: n,
    hits,
    hitRate: n > 0 ? hits / n : null,
    wagered,
    returned,
    net: returned - wagered,
    returnRate: wagered > 0 ? returned / wagered : null,
    flatReturnRate: n > 0 ? flat / n : null,
  };
}

/** Cumulative net marbles after each round, in the order given. */
export function cumulativeNet(rounds: readonly StatRound[]): number[] {
  let acc = 0;
  return rounds.map((r) => (acc += roundNet(r)));
}

/** Upper critical values of χ² for df = 11. */
export const CHI2_DF11_P05 = 19.68;
export const CHI2_DF11_P01 = 24.72;

/** Wilson–Hilferty approximation; exact table values are used for df = 11. */
export function chiSquareCritical(df: number, alpha: 0.05 | 0.01): number {
  if (df === 11) return alpha === 0.05 ? CHI2_DF11_P05 : CHI2_DF11_P01;
  const z = alpha === 0.05 ? 1.6449 : 2.3263;
  const t = 1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df));
  return df * t * t * t;
}

export type UniformityLevel = "uniform" | "p05" | "p01";

export interface ChiSquareResult {
  statistic: number;
  df: number;
  critical05: number;
  critical01: number;
  /** "uniform" = no evidence that holes differ. */
  level: UniformityLevel;
}

/** Goodness-of-fit against equal hole probabilities. Null when N < 60. */
export function chiSquareUniform(counts: readonly number[]): ChiSquareResult | null {
  const n = sum(counts);
  const k = counts.length;
  if (n < MIN_ROUNDS_FOR_CHI_SQUARE || k < 2) return null;
  const expected = n / k;
  const statistic = sum(counts.map((c) => ((c - expected) * (c - expected)) / expected));
  const df = k - 1;
  const critical05 = chiSquareCritical(df, 0.05);
  const critical01 = chiSquareCritical(df, 0.01);
  const level: UniformityLevel =
    statistic > critical01 ? "p01" : statistic > critical05 ? "p05" : "uniform";
  return { statistic, df, critical05, critical01, level };
}

export interface HoleRow {
  hole: number;
  count: number;
  /** Observed share of landings (0 when there is no data). */
  share: number;
  /** Standardised residual against the uniform expectation. */
  residual: number;
}

export function holeTable(counts: readonly number[]): HoleRow[] {
  const n = sum(counts);
  const expected = n / counts.length;
  return counts.map((count, i) => ({
    hole: i + 1,
    count,
    share: n > 0 ? count / n : 0,
    residual: n > 0 ? (count - expected) / Math.sqrt(expected) : 0,
  }));
}

/** Holes deviating from uniform by more than 2 standard residuals. Empty below 60 rounds. */
export function hotColdHoles(counts: readonly number[]): { hot: number[]; cold: number[] } {
  if (sum(counts) < MIN_ROUNDS_FOR_CHI_SQUARE) return { hot: [], cold: [] };
  const rows = holeTable(counts);
  return {
    hot: rows.filter((r) => r.residual > 2).map((r) => r.hole),
    cold: rows.filter((r) => r.residual < -2).map((r) => r.hole),
  };
}

export type Conclusion = "insufficient" | "edge" | "no-edge" | "losing";

/** One-line honest summary: an edge is claimed only when a multiplier is proven profitable. */
export function conclusion(rows: readonly MultiplierRow[]): Conclusion {
  const judged = rows.filter((r) => r.verdict !== "insufficient");
  if (judged.length === 0) return "insufficient";
  if (judged.some((r) => r.verdict === "profitable")) return "edge";
  if (judged.every((r) => r.verdict === "losing")) return "losing";
  return "no-edge";
}

export const CONCLUSION_TEXT: Record<Conclusion, string> = {
  insufficient: "Дата дутуу байна: давуу тал байгаа эсэхийг хэлэх боломжгүй.",
  edge: "Зарим үржвэр дээр давуу тал ажиглагдсан, гэхдээ хожих баталгаа биш.",
  "no-edge": "Давуу тал батлагдаагүй: хамгийн бага бооцоогоор тоглохыг зөвлөнө.",
  losing: "Энэ машин дээр тоглолт алдагдалтай байгаа нь батлагдсан.",
};

/** Evidence needed before observed rounds overrule a lit count that is already stored. */
export const MIN_ROUNDS_TO_OVERRULE = 3;

/**
 * Learns how many holes light up per multiplier from what the player actually marked.
 * For each multiplier the most frequent marked count wins (ties go to the most recent).
 * An unknown multiplier is filled in from the first round; a stored value is only replaced
 * once the winning count has been seen at least three times, so one slip does not flip it.
 */
export function learnLitCounts(
  current: Readonly<Record<string, number>>,
  rounds: readonly Pick<Round, "multiplier" | "lit_holes">[],
): Record<string, number> {
  const tallies = new Map<number, Map<number, { n: number; last: number }>>();
  rounds.forEach((r, i) => {
    const size = r.lit_holes.length;
    if (size === 0) return;
    let tally = tallies.get(r.multiplier);
    if (!tally) tallies.set(r.multiplier, (tally = new Map()));
    const t = tally.get(size) ?? { n: 0, last: i };
    tally.set(size, { n: t.n + 1, last: i });
  });
  const next: Record<string, number> = { ...current };
  for (const [multiplier, tally] of tallies) {
    let best = { size: 0, n: 0, last: -1 };
    for (const [size, t] of tally) {
      if (t.n > best.n || (t.n === best.n && t.last > best.last)) best = { size, ...t };
    }
    const key = String(multiplier);
    const stored = current[key];
    if (stored === undefined || (best.size !== stored && best.n >= MIN_ROUNDS_TO_OVERRULE)) next[key] = best.size;
  }
  return next;
}

export const sameLitCounts = (a: Readonly<Record<string, number>>, b: Readonly<Record<string, number>>): boolean => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (a[k] !== b[k]) return false;
  return true;
};

/** Hit probability if every hole were equally likely: lit holes / all holes. Null when unknown. */
export function uniformHitRate(litCount: number | undefined, holeCount: number): number | null {
  if (litCount === undefined || holeCount <= 0) return null;
  return litCount / holeCount;
}

export interface Layout {
  holeCount: number;
  litCounts: Record<string, number>;
}

/**
 * Layout to compare against when a report covers several machines: the largest hole count,
 * and a lit count only where every machine that knows it agrees.
 */
export function mergeLayouts(machines: readonly { hole_count: number; lit_counts: Record<string, number> }[]): Layout {
  if (machines.length === 0) return { holeCount: 12, litCounts: {} };
  if (machines.length === 1) return { holeCount: machines[0].hole_count, litCounts: { ...machines[0].lit_counts } };
  const sameHoles = machines.every((m) => m.hole_count === machines[0].hole_count);
  const litCounts: Record<string, number> = {};
  if (sameHoles) {
    for (const key of new Set(machines.flatMap((m) => Object.keys(m.lit_counts)))) {
      const values = new Set(machines.map((m) => m.lit_counts[key]).filter((v) => v !== undefined));
      if (values.size === 1) litCounts[key] = [...values][0];
    }
  }
  return { holeCount: Math.max(...machines.map((m) => m.hole_count)), litCounts };
}
