import { describe, expect, it } from "vitest";
import { addBall, createWorld, step, type PhysicsEvent, type WorldConfig } from "./physics";
import { createRng } from "./rng";

const config: WorldConfig = {
  gravity: 800, pegBounce: 0.5, railBounce: 0.3, wallBounce: 0.5, ballBounce: 0.7, grip: 0.98, air: 1, maxSpeed: 800, left: 0, right: 200,
};
const DT = 1 / 240;
const run = (seconds: number, world: ReturnType<typeof createWorld>, events: PhysicsEvent[] = []) => {
  for (let t = 0; t < seconds; t += DT) step(world, DT, events);
  return events;
};

describe("physics world", () => {
  it("falls under gravity", () => {
    const w = createWorld(config, [], [], createRng(1));
    const b = addBall(w, 100, 0, 5);
    run(0.5, w);
    // ½gt² = 100 px; semi-implicit Euler runs a step or two ahead
    expect(b.y).toBeGreaterThan(99);
    expect(b.y).toBeLessThan(103);
    expect(Math.abs(b.vy - 400)).toBeLessThan(5);
  });

  it("bounces off a peg, loses energy and reports the hit", () => {
    const w = createWorld(config, [{ x: 100, y: 100, r: 4, hitAt: -1, hitSpeed: 0 }], [], createRng(1));
    const b = addBall(w, 103, 0, 5);
    const events = run(0.6, w);
    const hit = events.find((e) => e.type === "peg");
    expect(hit).toBeDefined();
    expect(w.pegs[0].hitAt).toBeGreaterThan(0);
    // pushed to the right of the peg and never inside it
    expect(b.x).toBeGreaterThan(103);
    expect(Math.hypot(b.x - 100, b.y - 100)).toBeGreaterThanOrEqual(9 - 1e-6);
  });

  it("never balances on top of a peg", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = createWorld(config, [{ x: 100, y: 100, r: 4, hitAt: -1, hitSpeed: 0 }], [], createRng(seed));
      const b = addBall(w, 100, 60, 5);
      run(1.5, w);
      expect(b.y).toBeGreaterThan(200);
    }
  });

  it("cannot pass through a peg even at top speed", () => {
    const w = createWorld({ ...config, gravity: 0 }, [{ x: 100, y: 100, r: 3, hitAt: -1, hitSpeed: 0 }], [], createRng(1));
    const b = addBall(w, 100, 20, 5, 0, 800);
    run(0.3, w);
    expect(b.vy).toBeLessThan(0);
    expect(b.y).toBeLessThan(100);
  });

  it("stays between the walls and settles on a floor rail", () => {
    const w = createWorld(config, [], [{ ax: 0, ay: 300, bx: 200, by: 300, r: 1 }], createRng(1));
    const b = addBall(w, 10, 0, 5, -500, 0);
    run(4, w);
    expect(b.x).toBeGreaterThanOrEqual(5 - 1e-6);
    expect(b.x).toBeLessThanOrEqual(195 + 1e-6);
    expect(b.y).toBeCloseTo(294, 0);
    expect(Math.abs(b.vy)).toBeLessThan(10);
  });

  it("balls knock into each other and conserve momentum sideways", () => {
    const w = createWorld({ ...config, gravity: 0 }, [], [], createRng(1));
    const a = addBall(w, 50, 50, 5, 200, 0);
    const b = addBall(w, 100, 50, 5, 0, 0);
    const events = run(0.4, w);
    expect(events.some((e) => e.type === "balls")).toBe(true);
    expect(a.vx + b.vx).toBeCloseTo(200, 6);
    expect(b.vx).toBeGreaterThan(a.vx);
  });

  it("a closed gate rail blocks, an open one lets the ball through", () => {
    const gate = { ax: 80, ay: 100, bx: 120, by: 100, r: 1, open: false };
    const shut = createWorld(config, [], [gate], createRng(1));
    const a = addBall(shut, 100, 50, 5);
    run(1, shut);
    expect(a.y).toBeLessThan(100);
    const openWorld = createWorld(config, [], [{ ...gate, open: true }], createRng(1));
    const b = addBall(openWorld, 100, 50, 5);
    run(1, openWorld);
    expect(b.y).toBeGreaterThan(100);
  });

  it("a turning arm flings the ball the way it turns", () => {
    // The ball meets the arm when it lies flat; the right half of the arm is swinging upward.
    const bounceUp = (omega: number) => {
      const arrival = (100 - 6 - 60) / 200;
      const sp = { x: 100, y: 100, len: 20, arms: 2, r: 2, angle: -omega * arrival, omega, hitAt: -1 };
      const w = createWorld({ ...config, gravity: 0 }, [], [], createRng(1), [sp]);
      const b = addBall(w, 112, 60, 4, 0, 200);
      const events = run(0.3, w);
      expect(events.some((e) => e.type === "spinner")).toBe(true);
      return -b.vy;
    };
    expect(bounceUp(-4)).toBeGreaterThan(bounceUp(0));
  });

  it("is deterministic for a seed", () => {
    const sim = (seed: number) => {
      const pegs = Array.from({ length: 30 }, (_, i) => ({ x: 20 + (i % 6) * 32 + (Math.floor(i / 6) % 2) * 16, y: 60 + Math.floor(i / 6) * 30, r: 3, hitAt: -1, hitSpeed: 0 }));
      const w = createWorld(config, pegs, [], createRng(seed));
      const b = addBall(w, 101, 0, 5);
      run(1.2, w);
      return [b.x, b.y];
    };
    expect(sim(7)).toEqual(sim(7));
  });
});
