import { payout } from "./stats";
import type { Round } from "./types";

/**
 * The card goal: a single hit that pays out at least `threshold` marbles earns a card.
 * Payouts are never added up across rounds.
 */

/** Smallest stake that reaches the card threshold if it hits (never below the minimum bet). */
export function cardBet(threshold: number, multiplier: number, minBet: number): number {
  return Math.max(minBet, Math.ceil(threshold / multiplier));
}

type CardRound = Pick<Round, "multiplier" | "bet" | "hit">;

export const isCard = (r: CardRound, threshold: number): boolean => r.hit && r.bet * r.multiplier >= threshold;

export interface CardCost {
  /** Expected number of rounds until the first hit: 1 / p. */
  attempts: number;
  /** Marbles staked over those rounds. */
  wagered: number;
  /** Marbles actually used up per card: staked minus what the winning round pays back. Negative = gain. */
  net: number;
}

/** Expected cost of one card when staking `bet` every time this multiplier comes up. */
export function cardCost(bet: number, multiplier: number, p: number): CardCost | null {
  if (!(p > 0) || p > 1) return null;
  const attempts = 1 / p;
  const wagered = bet * attempts;
  return { attempts, wagered, net: wagered - bet * multiplier };
}

export type CardVerdict = "profitable" | "unprofitable" | "unknown";

export interface CardPlanRow {
  multiplier: number;
  bet: number;
  /** Payout of a hit at that stake. */
  payout: number;
  /** False when the stake exceeds the maximum bet or the marbles in hand. */
  reachable: boolean;
  /** Probability of a hit, or null when this machine's lit holes for the multiplier are unknown. */
  p: number | null;
  cost: CardCost | null;
  costMnt: number | null;
  verdict: CardVerdict;
  cheapest: boolean;
}

export interface CardPlanInput {
  threshold: number;
  minBet: number;
  /** 0 = unlimited. */
  maxBet: number;
  /** Marbles in hand, or null to ignore affordability. */
  inHand: number | null;
  multipliers: readonly number[];
  /** Hit probability per multiplier on this machine (null = unknown). */
  probability: (multiplier: number) => number | null;
  avgCost: number | null;
  /** What one card is worth in ₮ (null = not set). */
  cardValueMnt: number | null;
}

/** Per-multiplier plan for card hunting; the cheapest expected card is flagged. */
export function cardPlan(input: CardPlanInput): CardPlanRow[] {
  const rows: CardPlanRow[] = input.multipliers.map((multiplier) => {
    const bet = cardBet(input.threshold, multiplier, input.minBet);
    const p = input.probability(multiplier);
    const cost = p === null ? null : cardCost(bet, multiplier, p);
    const costMnt = cost === null || input.avgCost === null ? null : cost.net * input.avgCost;
    const verdict: CardVerdict =
      costMnt === null || input.cardValueMnt === null ? "unknown" : costMnt < input.cardValueMnt ? "profitable" : "unprofitable";
    const reachable = (input.maxBet <= 0 || bet <= input.maxBet) && (input.inHand === null || bet <= input.inHand);
    return { multiplier, bet, payout: bet * multiplier, reachable, p, cost, costMnt, verdict, cheapest: false };
  });
  let best: CardPlanRow | null = null;
  for (const r of rows) {
    if (r.cost !== null && r.reachable && (best === null || r.cost.net < best.cost!.net)) best = r;
  }
  if (best) best.cheapest = true;
  return rows;
}

export interface CardStats {
  cards: number;
  /** Highest single-round payout. */
  bestPayout: number;
  /** Net marbles used up per card (0 when play was not at a loss); null with no cards. */
  marblesPerCard: number | null;
  /** Marbles staked per card; null with no cards. */
  wageredPerCard: number | null;
}

export function cardStats(rounds: readonly CardRound[], threshold: number): CardStats {
  let cards = 0;
  let bestPayout = 0;
  let wagered = 0;
  let returned = 0;
  for (const r of rounds) {
    const pay = payout(r);
    if (isCard(r, threshold)) cards++;
    if (pay > bestPayout) bestPayout = pay;
    wagered += r.bet;
    returned += pay;
  }
  return {
    cards,
    bestPayout,
    marblesPerCard: cards > 0 ? Math.max(0, wagered - returned) / cards : null,
    wageredPerCard: cards > 0 ? wagered / cards : null,
  };
}
