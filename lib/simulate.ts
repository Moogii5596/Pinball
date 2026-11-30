import { recommendBet } from "./stats";

export interface SimMultiplier {
  multiplier: number;
  /** Relative frequency with which this multiplier comes up. */
  weight: number;
  /** Probability used to draw outcomes. */
  pTrue: number;
  /** Cautious probability the advisor would see when sizing the bet. */
  pLo: number;
}

export interface SimParams {
  startMarbles: number;
  rounds: number;
  trials: number;
  minBet: number;
  maxBet: number;
  kellyShare: number;
  multipliers: readonly SimMultiplier[];
  seed: number;
}

export interface SimSummary {
  /** Final net marbles (end − start). */
  median: number;
  p10: number;
  p90: number;
  /** Share of trials ending below the starting marbles. */
  lossProbability: number;
  /** Share of trials that could no longer cover the minimum bet. */
  ruinProbability: number;
}

export interface SimResult {
  flat: SimSummary;
  advised: SimSummary;
}

/** Small deterministic PRNG so simulations are reproducible in tests. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function percentile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function summarise(finals: number[], ruined: number, start: number): SimSummary {
  const nets = finals.map((f) => f - start).sort((a, b) => a - b);
  const n = nets.length || 1;
  return {
    median: percentile(nets, 0.5),
    p10: percentile(nets, 0.1),
    p90: percentile(nets, 0.9),
    lossProbability: nets.filter((x) => x < 0).length / n,
    ruinProbability: ruined / n,
  };
}

/** Compares flat minimum bets against the advisor's bets over the same random draws. */
export function simulate(params: SimParams): SimResult {
  const { startMarbles, rounds, trials, minBet, maxBet, kellyShare, multipliers, seed } = params;
  const rng = mulberry32(seed);
  const totalWeight = multipliers.reduce((a, m) => a + m.weight, 0);
  const flatFinals: number[] = [];
  const advisedFinals: number[] = [];
  let flatRuin = 0;
  let advisedRuin = 0;

  for (let t = 0; t < trials; t++) {
    let flat = startMarbles;
    let advised = startMarbles;
    let flatOut = false;
    let advisedOut = false;
    for (let i = 0; i < rounds; i++) {
      if (totalWeight <= 0) break;
      let pick = rng() * totalWeight;
      let m = multipliers[multipliers.length - 1];
      for (const cand of multipliers) {
        pick -= cand.weight;
        if (pick < 0) {
          m = cand;
          break;
        }
      }
      const hit = rng() < m.pTrue;
      if (!flatOut) {
        if (flat < minBet) flatOut = true;
        else flat += hit ? minBet * (m.multiplier - 1) : -minBet;
      }
      if (!advisedOut) {
        if (advised < minBet) advisedOut = true;
        else {
          const { bet } = recommendBet({
            inHand: advised,
            multiplier: m.multiplier,
            lo: m.pLo,
            minBet,
            maxBet,
            kellyShare,
          });
          advised += hit ? bet * (m.multiplier - 1) : -bet;
        }
      }
    }
    if (flatOut || flat < minBet) flatRuin++;
    if (advisedOut || advised < minBet) advisedRuin++;
    flatFinals.push(flat);
    advisedFinals.push(advised);
  }
  return {
    flat: summarise(flatFinals, flatRuin, startMarbles),
    advised: summarise(advisedFinals, advisedRuin, startMarbles),
  };
}

export interface ObservedMultiplier {
  multiplier: number;
  count: number;
  hits: number;
}

/**
 * Turns observed results into simulation inputs. Each multiplier's hit rate is shrunk toward the
 * machine's equal-odds expectation (lit holes / all holes) with the weight of `holeCount` prior
 * rounds, so thin data cannot produce an imaginary edge. When the machine's lit count for a
 * multiplier is unknown, the prior is the break-even rate 1 / multiplier.
 */
export function simMultipliers(
  observed: readonly ObservedMultiplier[],
  holeCount: number,
  litCounts: Record<string, number>,
): SimMultiplier[] {
  return observed.map((o) => {
    const lit = litCounts[String(o.multiplier)];
    const prior = lit === undefined ? 1 / o.multiplier : Math.min(1, lit / holeCount);
    const n = o.count + holeCount;
    const pTrue = (o.hits + prior * holeCount) / n;
    const sd = Math.sqrt((pTrue * (1 - pTrue)) / (n + 1));
    return { multiplier: o.multiplier, weight: o.count + 1, pTrue, pLo: Math.max(0, pTrue - 1.28 * sd) };
  });
}
