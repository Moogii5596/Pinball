/**
 * Game rules. Шаариг (the ball) is free and unlimited. Гантиг is the score:
 * a free shot that sinks into a lit gate earns 2–5, and a player may add гантиг to a shot
 * to multiply them on a hit or lose them on a miss. A drain is a miss. Гантиг never converts back to money.
 */
import { GATES, type Rng } from "./table";

export const GAME_MULTIPLIERS = [2, 4, 6, 8, 10] as const;
export type GameMultiplier = (typeof GAME_MULTIPLIERS)[number];

export const FREE_REWARD_MIN = 2;
export const FREE_REWARD_MAX = 5;
const FREE_LIT = 3;
/** Lit gates out of 8: the higher the multiplier, the fewer gates win. */
const STAKE_LIT: Record<GameMultiplier, number> = { 2: 4, 4: 2, 6: 1, 8: 1, 10: 1 };

export type Round = {
  /** 1-based lit gates, ascending. */
  lit: number[];
  /** Free shots only: гантиг earned per lit gate. */
  rewards: Record<number, number>;
};

export function litCount(multiplier: GameMultiplier | null): number {
  return multiplier === null ? FREE_LIT : STAKE_LIT[multiplier];
}

/** Lights random gates for the next shot. `multiplier` is null for a free shot. */
export function newRound(multiplier: GameMultiplier | null, rng: Rng): Round {
  const holes = Array.from({ length: GATES.length }, (_, i) => i + 1);
  for (let i = holes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [holes[i], holes[j]] = [holes[j], holes[i]];
  }
  const lit = holes.slice(0, litCount(multiplier)).sort((a, b) => a - b);
  const rewards: Record<number, number> = {};
  if (multiplier === null) {
    for (const h of lit) rewards[h] = FREE_REWARD_MIN + Math.floor(rng() * (FREE_REWARD_MAX - FREE_REWARD_MIN + 1));
  }
  return { lit, rewards };
}

export type Outcome = { hit: boolean; /** Change in гантиг. */ delta: number };

/** `stake` 0 with a null multiplier is a free shot. `gate` is null when the ball drained. */
export function settle(round: Round, multiplier: GameMultiplier | null, stake: number, gate: number | null): Outcome {
  const hit = gate !== null && round.lit.includes(gate);
  if (multiplier === null) return { hit, delta: hit && gate !== null ? (round.rewards[gate] ?? 0) : 0 };
  return { hit, delta: hit ? stake * (multiplier - 1) : -stake };
}

/** Why a stake cannot be played, or null when it can. */
export function stakeError(stake: number, gantig: number): string | null {
  if (!Number.isInteger(stake) || stake < 1) return "Нэмэх гантигийн тоогоо оруулна уу.";
  if (stake > gantig) return gantig === 0 ? "Гантиг алга. Үнэгүй цохиж цуглуулаарай." : `Танд ${gantig} гантиг л байна.`;
  return null;
}

export type Wallet = { gantig: number; shots: number; hits: number };

export const EMPTY_WALLET: Wallet = { gantig: 0, shots: 0, hits: 0 };
const WALLET_KEY = "pinball-game-wallet-v1";

const count = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0);

export function parseWallet(raw: string | null): Wallet {
  if (!raw) return EMPTY_WALLET;
  try {
    const v = JSON.parse(raw) as Partial<Wallet> | null;
    return { gantig: count(v?.gantig), shots: count(v?.shots), hits: count(v?.hits) };
  } catch {
    return EMPTY_WALLET;
  }
}

export function loadWallet(): Wallet {
  try {
    return parseWallet(localStorage.getItem(WALLET_KEY));
  } catch {
    return EMPTY_WALLET;
  }
}

export function saveWallet(w: Wallet): void {
  try {
    localStorage.setItem(WALLET_KEY, JSON.stringify(w));
  } catch {
    // Storage full or blocked: the score still lives for this visit.
  }
}

export function applyOutcome(w: Wallet, o: Outcome): Wallet {
  return { gantig: Math.max(0, w.gantig + o.delta), shots: w.shots + 1, hits: w.hits + (o.hit ? 1 : 0) };
}
