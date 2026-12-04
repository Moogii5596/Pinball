import { describe, expect, it } from "vitest";
import { applyOutcome, EMPTY_WALLET, GAME_MULTIPLIERS, litCount, newRound, parseWallet, settle, stakeError } from "./rules";
import {
  BUMPERS,
  HOLE_COUNT,
  holeAt,
  KICKERS,
  LANE_X,
  launch,
  newSim,
  PINS,
  PLUNGER_REST,
  type Sim,
  SLOT_TOP,
  step,
  TABLE,
  mulberry32,
} from "./table";

/** Runs a shot to its end. Fails if the ball ever leaves the table. */
function run(s: Sim): number | null {
  for (let i = 0; i < 240 * 40; i++) {
    const hole = step(s);
    const b = s.ball;
    if (b.x < 0 || b.x > TABLE.width || b.y < 0) throw new Error(`ball left the table at ${b.x},${b.y}`);
    if (hole !== null || s.phase !== "play") return hole;
  }
  return null;
}

function shot(seed: number, power: number): number | null {
  const s = newSim(seed);
  launch(s, power);
  return run(s);
}

describe("table", () => {
  it("keeps pins clear of planets and kickers, inside the playfield", () => {
    expect(PINS.length).toBeGreaterThan(60);
    for (const p of PINS) {
      expect(p.x).toBeLessThan(LANE_X);
      expect(p.y).toBeLessThan(SLOT_TOP);
      for (const b of BUMPERS) expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeGreaterThan(b.r + 15);
    }
    expect(KICKERS).toHaveLength(2);
  });

  it("maps x to holes", () => {
    expect(holeAt(0)).toBe(1);
    expect(holeAt(LANE_X - 1)).toBe(HOLE_COUNT);
  });

  it("sends a launched ball over the arc and into a hole", () => {
    const hole = shot(7, 1);
    expect(hole).toBeGreaterThanOrEqual(1);
    expect(hole).toBeLessThanOrEqual(HOLE_COUNT);
  });

  it("returns a weak shot to the spring to shoot again", () => {
    const s = newSim(3);
    launch(s, 0);
    s.ball.vy = -400;
    expect(run(s)).toBeNull();
    expect(s.phase).toBe("ready");
    expect(s.ball.x).toBe(PLUNGER_REST.x);
  });

  it("replays the same shot from the same seed and power", () => {
    expect(shot(99, 0.6)).toBe(shot(99, 0.6));
  });

  it("stays on the table, ends every shot and reaches every hole", () => {
    const holes = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      const hole = shot(seed, 0.1 + 0.9 * mulberry32(seed)());
      expect(hole).not.toBeNull();
      holes.add(hole!);
    }
    expect(holes.size).toBe(HOLE_COUNT);
  }, 30_000);
});

describe("rules", () => {
  it("lights distinct holes, with 2–5 гантиг on each for a free shot", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const round = newRound(null, mulberry32(seed));
      expect(new Set(round.lit).size).toBe(litCount(null));
      for (const h of round.lit) {
        expect(h).toBeGreaterThanOrEqual(1);
        expect(h).toBeLessThanOrEqual(HOLE_COUNT);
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
