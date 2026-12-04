import { describe, expect, it } from "vitest";
import { applyOutcome, EMPTY_WALLET, GAME_MULTIPLIERS, litCount, newRound, parseWallet, settle, stakeError } from "./rules";
import {
  BUMPERS,
  type Ending,
  GATES,
  type Input,
  KICKERS,
  LANE_X,
  launch,
  mulberry32,
  newSim,
  PINS,
  PLUNGER_REST,
  type Sim,
  step,
  TABLE,
  WALLS,
} from "./table";

const IDLE: Input = { left: false, right: false };

/** Runs until the shot ends; `input` may change with time. Fails if the ball ever leaves the table. */
function run(s: Sim, input: (s: Sim) => Input = () => IDLE): Ending | null {
  for (let i = 0; i < 240 * 70; i++) {
    const end = step(s, input(s));
    const b = s.ball;
    if (b.x < 0 || b.x > TABLE.width || b.y < 0) throw new Error(`ball left the table at ${b.x},${b.y}`);
    if (end || s.phase === "ready") return end;
  }
  return null;
}

describe("table", () => {
  it("keeps pins clear of every other element", () => {
    expect(PINS.length).toBeGreaterThan(20);
    for (const p of PINS) {
      expect(p.x).toBeLessThan(LANE_X);
      for (const g of GATES) expect(Math.hypot(p.x - g.x, p.y - g.y)).toBeGreaterThan(19);
      for (const b of BUMPERS) expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeGreaterThan(b.r + 16);
    }
    expect(WALLS.length).toBeGreaterThan(10);
    expect(KICKERS).toHaveLength(2);
  });

  it("sends a full-power shot out of the lane and ends it with a gate or a drain", () => {
    const s = newSim(7);
    launch(s, 1);
    let leftLane = false;
    const end = run(s, (sim) => {
      if (sim.ball.x < LANE_X - 10) leftLane = true;
      return IDLE;
    });
    expect(leftLane).toBe(true);
    expect(end).not.toBeNull();
    expect(s.phase).toBe("done");
  });

  it("returns a weak shot to the plunger to shoot again", () => {
    const s = newSim(3);
    launch(s, 0);
    expect(run(s)).toBeNull();
    expect(s.phase).toBe("ready");
    expect(s.ball.x).toBe(PLUNGER_REST.x);
  });

  it("replays the same shot from the same seed and input", () => {
    const play = () => {
      const s = newSim(99);
      launch(s, 0.9);
      return [run(s, (sim) => ({ left: sim.steps % 300 < 40, right: sim.steps % 260 < 30 })), s.steps];
    };
    expect(play()).toEqual(play());
  });

  it("kicks the ball upward when a flipper fires under it", () => {
    const s = newSim(1);
    launch(s, 1);
    s.ball = { x: 112, y: 474, vx: 0, vy: 0 };
    let minVy = 0;
    for (let i = 0; i < 30; i++) {
      step(s, { left: true, right: false });
      minVy = Math.min(minVy, s.ball.vy);
    }
    expect(minVy).toBeLessThan(-250);
  });

  it("sinks a slow ball into the gate under it", () => {
    const s = newSim(1);
    launch(s, 1);
    s.ball = { x: GATES[4].x, y: GATES[4].y - 3, vx: 0, vy: 0 };
    expect(step(s, IDLE)).toEqual({ kind: "gate", gate: 5 });
  });

  it("stays on the table and ends every shot, whatever the player does", () => {
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = newSim(seed);
      const rng = mulberry32(seed * 31);
      launch(s, 0.75 + 0.25 * rng());
      let held: Input = IDLE;
      const end = run(s, () => {
        if (rng() < 0.02) held = { left: rng() < 0.5, right: rng() < 0.5 };
        return held;
      });
      if (end === null) {
        // Fell back to the plunger: a valid outcome too.
        expect(s.phase).toBe("ready");
        continue;
      }
      outcomes.add(end.kind === "gate" ? `gate ${end.gate}` : "drain");
    }
    expect(outcomes.has("drain")).toBe(true);
    expect([...outcomes].filter((o) => o.startsWith("gate")).length).toBeGreaterThanOrEqual(3);
  }, 30_000);
});

describe("rules", () => {
  it("lights distinct gates, with 2–5 гантиг on each for a free shot", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const round = newRound(null, mulberry32(seed));
      expect(new Set(round.lit).size).toBe(litCount(null));
      for (const g of round.lit) {
        expect(g).toBeGreaterThanOrEqual(1);
        expect(g).toBeLessThanOrEqual(GATES.length);
        expect(round.rewards[g]).toBeGreaterThanOrEqual(2);
        expect(round.rewards[g]).toBeLessThanOrEqual(5);
      }
    }
  });

  it("lights fewer gates as the multiplier grows", () => {
    const counts = GAME_MULTIPLIERS.map((m) => newRound(m, mulberry32(m)).lit.length);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(counts.at(-1)).toBeGreaterThanOrEqual(1);
  });

  it("pays a free hit its gate reward; a miss or a drain costs nothing", () => {
    const round = { lit: [3, 7], rewards: { 3: 2, 7: 5 } };
    expect(settle(round, null, 0, 7)).toEqual({ hit: true, delta: 5 });
    expect(settle(round, null, 0, 8)).toEqual({ hit: false, delta: 0 });
    expect(settle(round, null, 0, null)).toEqual({ hit: false, delta: 0 });
  });

  it("multiplies a staked hit and loses the stake on a miss or a drain", () => {
    const round = { lit: [4], rewards: {} };
    expect(settle(round, 4, 10, 4)).toEqual({ hit: true, delta: 30 });
    expect(settle(round, 4, 10, 5)).toEqual({ hit: false, delta: -10 });
    expect(settle(round, 4, 10, null)).toEqual({ hit: false, delta: -10 });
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
