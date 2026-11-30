import { describe, expect, it } from "vitest";
import {
  breakEven,
  chiSquareUniform,
  conclusion,
  cumulativeNet,
  holeCounts,
  holeProbabilities,
  hotColdHoles,
  learnLitCounts,
  mergeLayouts,
  sameLitCounts,
  uniformHitRate,
  kellyFraction,
  litProbability,
  multiplierTable,
  multiplierVerdict,
  playStats,
  recommendBet,
  wilsonInterval,
} from "./stats";
import { mulberry32, percentile, simMultipliers, simulate } from "./simulate";

const empty12 = () => new Array<number>(12).fill(0);
const lit8 = [1, 2, 3, 4, 5, 6, 7, 8];
const base = { minBet: 5, maxBet: 0, kellyShare: 0.25 };

describe("hole model", () => {
  it("counts landings per hole and ignores out-of-range holes", () => {
    const c = holeCounts([{ landed_hole: 1 }, { landed_hole: 1 }, { landed_hole: 12 }, { landed_hole: 13 }], 12);
    expect(c[0]).toBe(2);
    expect(c[11]).toBe(1);
    expect(c.reduce((a, b) => a + b)).toBe(3);
  });

  it("is uniform with no data and sums to 1", () => {
    const p = holeProbabilities(empty12());
    p.forEach((x) => expect(x).toBeCloseTo(1 / 12, 12));
    const c = empty12();
    c[3] = 10;
    const q = holeProbabilities(c);
    expect(q[3]).toBeCloseTo(11 / 22, 12);
    expect(q.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
  });

  it("computes mean, sd and cautious estimate for lit holes", () => {
    const e = litProbability(empty12(), lit8);
    expect(e.mean).toBeCloseTo(8 / 12, 12);
    expect(e.sd).toBeCloseTo(Math.sqrt(((8 / 12) * (4 / 12)) / 13), 12);
    expect(e.lo).toBeCloseTo(e.mean - 1.28 * e.sd, 12);
    expect(litProbability(empty12(), []).lo).toBe(0);
    expect(litProbability(empty12(), [1, 1, 99]).mean).toBeCloseTo(1 / 12, 12);
  });
});

describe("bet advice", () => {
  it("break-even and Kelly", () => {
    expect(breakEven(4)).toBe(0.25);
    expect(kellyFraction(0.5, 2)).toBe(0);
    expect(kellyFraction(0.75, 2)).toBeCloseTo(0.5, 12);
    expect(kellyFraction(0.2, 10)).toBeCloseTo(1 / 9, 12);
  });

  it("spec example: 80 marbles, no data, ×2 with 8 lit holes → 5", () => {
    const { lo } = litProbability(empty12(), lit8);
    const advice = recommendBet({ ...base, inHand: 80, multiplier: 2, lo });
    expect(advice.bet).toBe(5);
    expect(advice.extra).toBe(0);
    expect(advice.hasEdge).toBe(false);
  });

  it("recommendation grows as data pushes the cautious estimate above break-even", () => {
    const bets = [0, 60, 240, 960].map((n) => {
      // every landing falls in the lit holes, spread evenly
      const counts = empty12();
      for (let i = 0; i < n; i++) counts[i % 8] += 1;
      const { lo } = litProbability(counts, lit8);
      return recommendBet({ ...base, inHand: 400, multiplier: 2, lo, kellyShare: 1 }).bet;
    });
    expect(bets[0]).toBe(5);
    for (let i = 1; i < bets.length; i++) expect(bets[i]).toBeGreaterThan(bets[i - 1]);
  });

  it("clamps to min, max and marbles in hand", () => {
    expect(recommendBet({ ...base, inHand: 1000, multiplier: 2, lo: 0.9, kellyShare: 1 }).bet).toBe(800);
    expect(recommendBet({ ...base, inHand: 1000, multiplier: 2, lo: 0.9, kellyShare: 1, maxBet: 50 }).bet).toBe(50);
    expect(recommendBet({ ...base, inHand: 30, multiplier: 2, lo: 0.51 }).bet).toBe(5);
    const short = recommendBet({ ...base, inHand: 3, multiplier: 2, lo: 0.2 });
    expect(short.bet).toBe(3);
    expect(short.canPlay).toBe(false);
  });

  it("smaller Kelly share never bets more", () => {
    const at = (kellyShare: number) => recommendBet({ ...base, inHand: 500, multiplier: 4, lo: 0.4, kellyShare }).bet;
    expect(at(0.25)).toBeLessThanOrEqual(at(0.5));
    expect(at(0.5)).toBeLessThanOrEqual(at(1));
    expect(at(1)).toBe(100);
  });
});

describe("verdicts", () => {
  it("Wilson interval", () => {
    const w = wilsonInterval(50, 100);
    expect(w.lo).toBeCloseTo(0.4189, 3);
    expect(w.hi).toBeCloseTo(0.5811, 3);
    expect(wilsonInterval(0, 0)).toEqual({ lo: 0, hi: 1 });
    expect(wilsonInterval(0, 40).lo).toBe(0);
  });

  it("classifies multipliers", () => {
    expect(multiplierVerdict(29, 29, 2)).toBe("insufficient");
    expect(multiplierVerdict(70, 100, 2)).toBe("profitable");
    expect(multiplierVerdict(30, 100, 2)).toBe("losing");
    expect(multiplierVerdict(50, 100, 2)).toBe("unclear");
  });

  it("builds the multiplier table and conclusion", () => {
    const rounds = [
      ...Array.from({ length: 70 }, () => ({ multiplier: 2, bet: 5, hit: true })),
      ...Array.from({ length: 30 }, () => ({ multiplier: 2, bet: 5, hit: false })),
      { multiplier: 10, bet: 5, hit: false },
    ];
    const rows = multiplierTable(rounds, [2, 4, 6, 8, 10]);
    expect(rows[0]).toMatchObject({ count: 100, hits: 70, hitRate: 0.7, breakEven: 0.5, avgReturn: 1.4, verdict: "profitable" });
    expect(rows[0].frequency).toBeCloseTo(100 / 101, 12);
    expect(rows[1]).toMatchObject({ count: 0, hitRate: null, avgReturn: null, verdict: "insufficient" });
    expect(conclusion(rows)).toBe("edge");
    expect(conclusion(multiplierTable([], [2, 4]))).toBe("insufficient");
    const losing = Array.from({ length: 100 }, (_, i) => ({ multiplier: 2, bet: 5, hit: i < 30 }));
    expect(conclusion(multiplierTable(losing, [2]))).toBe("losing");
    const even = Array.from({ length: 100 }, (_, i) => ({ multiplier: 2, bet: 5, hit: i < 50 }));
    expect(conclusion(multiplierTable(even, [2]))).toBe("no-edge");
  });

  it("play stats in marbles", () => {
    const s = playStats([
      { multiplier: 2, bet: 5, hit: true },
      { multiplier: 4, bet: 10, hit: false },
      { multiplier: 10, bet: 5, hit: true },
    ]);
    expect(s).toMatchObject({ rounds: 3, hits: 2, wagered: 20, returned: 60, net: 40, returnRate: 3 });
    expect(s.flatReturnRate).toBeCloseTo(4, 12);
    expect(playStats([]).returnRate).toBeNull();
    expect(cumulativeNet([{ multiplier: 2, bet: 5, hit: true }, { multiplier: 2, bet: 5, hit: false }])).toEqual([5, 0]);
  });
});

describe("chi-square", () => {
  it("is skipped below 60 rounds", () => {
    const c = empty12();
    c[0] = 59;
    expect(chiSquareUniform(c)).toBeNull();
  });

  it("accepts uniform data and rejects skewed data", () => {
    const uniform = new Array<number>(12).fill(10);
    expect(chiSquareUniform(uniform)).toMatchObject({ statistic: 0, df: 11, level: "uniform" });
    const skew = new Array<number>(12).fill(8);
    skew[0] = 32;
    const r = chiSquareUniform(skew);
    expect(r?.level).toBe("p01");
    expect(r?.critical05).toBe(19.68);
    expect(r?.critical01).toBe(24.72);
    expect(hotColdHoles(skew).hot).toEqual([1]);
    expect(hotColdHoles([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toEqual({ hot: [], cold: [] });
  });

  it("distinguishes the 5% and 1% thresholds", () => {
    // 120 landings, expected 10 per hole; statistic = Σ(d²)/10
    const c = [17, 3, 16, 4, 14, 6, 10, 10, 10, 10, 10, 10];
    const r = chiSquareUniform(c);
    expect(r?.statistic).toBeCloseTo(20.2, 10);
    expect(r?.level).toBe("p05");
  });
});

describe("monte carlo", () => {
  it("is deterministic for a seed", () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([0, 10], 0.1)).toBeCloseTo(1, 12);
  });

  const params = { startMarbles: 100, rounds: 100, trials: 400, minBet: 5, maxBet: 0, kellyShare: 0.25, seed: 42 };

  it("without a proven edge both strategies are identical minimum bets", () => {
    const r = simulate({ ...params, multipliers: [{ multiplier: 2, weight: 1, pTrue: 0.45, pLo: 0.4 }] });
    expect(r.advised).toEqual(r.flat);
    expect(r.flat.median).toBeLessThan(0);
    expect(r.flat.p10).toBeLessThanOrEqual(r.flat.median);
    expect(r.flat.median).toBeLessThanOrEqual(r.flat.p90);
    expect(r.flat.lossProbability).toBeGreaterThan(0.5);
  });

  it("with a real edge the advised strategy earns more at the median", () => {
    const r = simulate({ ...params, multipliers: [{ multiplier: 2, weight: 1, pTrue: 0.7, pLo: 0.65 }] });
    expect(r.advised.median).toBeGreaterThan(r.flat.median);
    expect(r.flat.ruinProbability).toBeLessThan(0.05);
  });

  it("derives cautious inputs from observed data", () => {
    const lit = { "2": 8, "10": 1 };
    const [unknown] = simMultipliers([{ multiplier: 4, count: 0, hits: 0 }], 12, lit);
    expect(unknown.pTrue).toBeCloseTo(0.25, 12);
    const [none] = simMultipliers([{ multiplier: 2, count: 0, hits: 0 }], 12, lit);
    expect(none.pTrue).toBeCloseTo(8 / 12, 12);
    expect(none.pLo * 2).toBeLessThan(1);
    expect(none.weight).toBe(1);
    const [some] = simMultipliers([{ multiplier: 10, count: 12, hits: 12 }], 12, lit);
    expect(some.pTrue).toBeCloseTo(13 / 24, 12);
    expect(some.pLo).toBeLessThan(some.pTrue);
  });
});

describe("machine layout", () => {
  const marked = (multiplier: number, size: number) => ({ multiplier, lit_holes: Array.from({ length: size }, (_, i) => i + 1) });

  it("fills in an unknown lit count from the first round", () => {
    expect(learnLitCounts({}, [marked(2, 4)])).toEqual({ "2": 4 });
    expect(learnLitCounts({ "4": 6 }, [marked(2, 4), marked(10, 1)])).toEqual({ "2": 4, "4": 6, "10": 1 });
  });

  it("takes the most frequent marked count, ties going to the latest", () => {
    expect(learnLitCounts({}, [marked(2, 3), marked(2, 4), marked(2, 4)])).toEqual({ "2": 4 });
    expect(learnLitCounts({}, [marked(2, 4), marked(2, 3)])).toEqual({ "2": 3 });
  });

  it("corrects a wrong stored value only after three matching rounds", () => {
    const wrong = { "2": 8 };
    expect(learnLitCounts(wrong, [marked(2, 4)])).toEqual({ "2": 8 });
    expect(learnLitCounts(wrong, [marked(2, 4), marked(2, 4)])).toEqual({ "2": 8 });
    expect(learnLitCounts(wrong, [marked(2, 4), marked(2, 4), marked(2, 4)])).toEqual({ "2": 4 });
    // one slip against a well-established count changes nothing
    expect(learnLitCounts({ "2": 4 }, [marked(2, 4), marked(2, 4), marked(2, 4), marked(2, 3)])).toEqual({ "2": 4 });
  });

  it("compares lit counts and computes the equal-odds hit rate", () => {
    expect(sameLitCounts({ "2": 4 }, { "2": 4 })).toBe(true);
    expect(sameLitCounts({ "2": 4 }, { "2": 4, "4": 2 })).toBe(false);
    expect(uniformHitRate(4, 10)).toBe(0.4);
    expect(uniformHitRate(undefined, 12)).toBeNull();
  });

  it("merges layouts across machines conservatively", () => {
    expect(mergeLayouts([])).toEqual({ holeCount: 12, litCounts: {} });
    expect(mergeLayouts([{ hole_count: 10, lit_counts: { "2": 4 } }])).toEqual({ holeCount: 10, litCounts: { "2": 4 } });
    const same: { hole_count: number; lit_counts: Record<string, number> }[] = [
      { hole_count: 12, lit_counts: { "2": 8, "4": 6 } },
      { hole_count: 12, lit_counts: { "2": 8, "4": 5 } },
      { hole_count: 12, lit_counts: {} },
    ];
    expect(mergeLayouts(same)).toEqual({ holeCount: 12, litCounts: { "2": 8 } });
    expect(mergeLayouts([{ hole_count: 12, lit_counts: { "2": 8 } }, { hole_count: 10, lit_counts: { "2": 8 } }])).toEqual({ holeCount: 12, litCounts: {} });
  });
});
