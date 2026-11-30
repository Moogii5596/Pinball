import { describe, expect, it } from "vitest";
import { cardBet, cardCost, cardPlan, cardStats, isCard } from "./cards";

describe("card goal", () => {
  it("stake that reaches the threshold: threshold / multiplier, rounded up, never below the minimum", () => {
    expect([2, 4, 6, 8, 10].map((m) => cardBet(50, m, 5))).toEqual([25, 13, 9, 7, 5]);
    expect(cardBet(30, 10, 5)).toBe(5);
    expect(cardBet(51, 2, 5)).toBe(26);
  });

  it("counts a card only for a single hit that pays the threshold", () => {
    expect(isCard({ multiplier: 2, bet: 25, hit: true }, 50)).toBe(true);
    expect(isCard({ multiplier: 2, bet: 24, hit: true }, 50)).toBe(false);
    expect(isCard({ multiplier: 10, bet: 5, hit: false }, 50)).toBe(false);
  });

  it("expected cost of a card", () => {
    // ×10 at 5 marbles with a 1-in-12 hole: 12 rounds, 60 staked, 50 back → 10 net.
    const c = cardCost(5, 10, 1 / 12)!;
    expect(c.attempts).toBeCloseTo(12, 10);
    expect(c.wagered).toBeCloseTo(60, 10);
    expect(c.net).toBeCloseTo(10, 10);
    // A favourable hole makes the card free on average.
    expect(cardCost(5, 10, 0.2)!.net).toBeCloseTo(-25, 10);
    expect(cardCost(5, 10, 0)).toBeNull();
  });

  const plan = (over: Partial<Parameters<typeof cardPlan>[0]> = {}) =>
    cardPlan({
      threshold: 50, minBet: 5, maxBet: 0, inHand: null, multipliers: [2, 4, 6, 8, 10],
      probability: (m) => ({ 2: 8, 4: 6, 6: 4, 8: 2, 10: 1 })[m]! / 12,
      avgCost: 150, cardValueMnt: 3000, ...over,
    });

  it("plans each multiplier and flags the cheapest", () => {
    const rows = plan();
    expect(rows.map((r) => r.bet)).toEqual([25, 13, 9, 7, 5]);
    expect(rows.map((r) => r.payout)).toEqual([50, 52, 54, 56, 50]);
    // uniform holes: net = bet(1/p − m) → 2: −12.5, 4: −26, 6: −27, 8: −14, 10: 10
    expect(rows.map((r) => Math.round(r.cost!.net * 10) / 10)).toEqual([-12.5, -26, -27, -14, 10]);
    expect(rows.filter((r) => r.cheapest).map((r) => r.multiplier)).toEqual([6]);
    expect(rows[4].costMnt).toBeCloseTo(1500, 6);
    expect(rows[4].verdict).toBe("profitable");
    expect(plan({ cardValueMnt: 1000 })[4].verdict).toBe("unprofitable");
  });

  it("handles unknown probabilities, missing prices and unreachable stakes", () => {
    const rows = plan({ probability: (m) => (m === 10 ? 1 / 12 : null), avgCost: null, inHand: 20, maxBet: 10 });
    expect(rows[0]).toMatchObject({ p: null, cost: null, verdict: "unknown", reachable: false });
    expect(rows[2]).toMatchObject({ bet: 9, reachable: true });
    expect(rows[4]).toMatchObject({ costMnt: null, verdict: "unknown", cheapest: true });
    expect(plan({ cardValueMnt: null })[4].verdict).toBe("unknown");
    expect(plan({ probability: () => null }).some((r) => r.cheapest)).toBe(false);
  });

  it("report statistics come from rounds only", () => {
    const rounds = [
      { multiplier: 2, bet: 25, hit: true }, // card, pays 50
      { multiplier: 10, bet: 5, hit: false },
      { multiplier: 10, bet: 8, hit: true }, // card, pays 80
      { multiplier: 4, bet: 5, hit: true }, // pays 20, no card
      { multiplier: 2, bet: 120, hit: false },
    ];
    // staked 163, returned 150 → 13 net over 2 cards
    expect(cardStats(rounds, 50)).toEqual({ cards: 2, bestPayout: 80, marblesPerCard: 6.5, wageredPerCard: 81.5 });
    expect(cardStats(rounds, 60).cards).toBe(1);
    expect(cardStats([], 50)).toEqual({ cards: 0, bestPayout: 0, marblesPerCard: null, wageredPerCard: null });
    expect(cardStats([{ multiplier: 10, bet: 5, hit: true }], 50).marblesPerCard).toBe(0);
  });
});
