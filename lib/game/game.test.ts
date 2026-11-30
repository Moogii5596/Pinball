import { describe, expect, it } from "vitest";
import { AIM_MAX, AIM_MIN, BOARD, holeAt, mulberry32, PINS, simulate, STEP } from "./physics";
import { applyOutcome, EMPTY_WALLET, GAME_MULTIPLIERS, litCount, newRound, parseWallet, settle, stakeError } from "./rules";

describe("physics", () => {
  it("replays the same shot from the same seed", () => {
    expect(simulate(150, 42)).toEqual(simulate(150, 42));
  });

  it("always lands in a real hole within a few seconds", () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 400; seed++) {
      const x = AIM_MIN + ((AIM_MAX - AIM_MIN) * (seed % 40)) / 39;
      const { hole, steps } = simulate(x, seed);
      expect(hole).toBeGreaterThanOrEqual(1);
      expect(hole).toBeLessThanOrEqual(BOARD.holeCount);
      expect(steps * STEP).toBeLessThan(10);
      seen.add(hole);
    }
    expect(seen.size).toBe(BOARD.holeCount);
  });

  it("scatters shots from one spot over several holes", () => {
    const holes = new Set(Array.from({ length: 200 }, (_, seed) => simulate(160, seed + 1).hole));
    expect(holes.size).toBeGreaterThanOrEqual(4);
  });

  it("maps x to holes and keeps pins inside the board", () => {
    expect(holeAt(0)).toBe(1);
    expect(holeAt(BOARD.width)).toBe(BOARD.holeCount);
    for (const p of PINS) {
      expect(p.x).toBeGreaterThan(BOARD.ballR * 2);
      expect(p.x).toBeLessThan(BOARD.width - BOARD.ballR * 2);
      expect(p.y).toBeLessThan(BOARD.slotTop);
    }
  });
});

describe("rules", () => {
  it("lights distinct holes, with 2–5 гантиг on each for a free shot", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const round = newRound(null, mulberry32(seed));
      expect(new Set(round.lit).size).toBe(litCount(null));
      for (const h of round.lit) {
        expect(round.rewards[h]).toBeGreaterThanOrEqual(2);
        expect(round.rewards[h]).toBeLessThanOrEqual(5);
      }
    }
  });

  it("lights fewer holes as the multiplier grows", () => {
    const counts = GAME_MULTIPLIERS.map((m) => newRound(m, mulberry32(m)).lit.length);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(counts.at(-1)).toBeGreaterThanOrEqual(1);
  });

  it("pays a free hit its hole reward and costs nothing on a miss", () => {
    const round = { lit: [3, 7], rewards: { 3: 2, 7: 5 } };
    expect(settle(round, null, 0, 7)).toEqual({ hit: true, delta: 5 });
    expect(settle(round, null, 0, 8)).toEqual({ hit: false, delta: 0 });
  });

  it("multiplies a staked hit and loses the stake on a miss", () => {
    const round = { lit: [4], rewards: {} };
    expect(settle(round, 4, 10, 4)).toEqual({ hit: true, delta: 30 });
    expect(settle(round, 4, 10, 5)).toEqual({ hit: false, delta: -10 });
  });

  it("refuses stakes the player cannot cover", () => {
    expect(stakeError(5, 10)).toBeNull();
    expect(stakeError(10, 10)).toBeNull();
    expect(stakeError(11, 10)).toMatch(/10 гантиг/);
    expect(stakeError(0, 10)).not.toBeNull();
    expect(stakeError(1, 0)).toMatch(/Үнэгүй/);
  });

  it("tracks the wallet and survives broken storage", () => {
    const w = applyOutcome(applyOutcome(EMPTY_WALLET, { hit: true, delta: 4 }), { hit: false, delta: -3 });
    expect(w).toEqual({ gantig: 1, shots: 2, hits: 1 });
    expect(parseWallet(JSON.stringify(w))).toEqual(w);
    expect(parseWallet("{oops")).toEqual(EMPTY_WALLET);
    expect(parseWallet('{"gantig":-5,"shots":"x"}')).toEqual(EMPTY_WALLET);
  });
});
