import { describe, expect, it } from "vitest";
import { BALL_R, buildPegs, LEFT, pocketAt, pocketPoints, POCKETS, RIGHT, TULIP_OPEN, TULIP_PERIOD, tulipOpen, tulipSwing } from "./board";
import { GOLD_COUNT, NeonDrop, ROUND_BALLS, type GameEvent } from "./game";

/** Plays until the table is quiet or the time runs out. */
function play(game: NeonDrop, seconds: number, events: GameEvent[] = []) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    events.push(...game.update(1 / 60));
    if (game.finished) break;
  }
  return events;
}

describe("board", () => {
  it("pockets cover the table edge to edge", () => {
    expect(POCKETS[0].from).toBe(LEFT);
    expect(POCKETS.at(-1)!.to).toBe(RIGHT);
    for (let i = 1; i < POCKETS.length; i++) expect(POCKETS[i].from).toBe(POCKETS[i - 1].to);
    expect(POCKETS.filter((p) => p.jackpot)).toHaveLength(1);
    expect(pocketAt(LEFT + 1)).toBe(0);
    expect(pocketAt(180)).toBe(4);
    expect(pocketAt(RIGHT - 1)).toBe(8);
  });

  it("a ball always fits between neighbouring pegs", () => {
    const pegs = buildPegs();
    for (let i = 0; i < pegs.length; i++) {
      for (let j = i + 1; j < pegs.length; j++) {
        const gap = Math.hypot(pegs[i].x - pegs[j].x, pegs[i].y - pegs[j].y) - pegs[i].r - pegs[j].r;
        expect(gap).toBeGreaterThan(2 * BALL_R + 2);
      }
    }
  });

  it("scores base × gold multiplier × pocket", () => {
    expect(pocketPoints(4, 1)).toBe(200);
    expect(pocketPoints(4, 8)).toBe(1600);
    expect(pocketPoints(2, 2)).toBe(10);
    expect(pocketPoints(0, 64)).toBe(240); // gold multiplier is capped at ×8
  });
});

describe("aiming", () => {
  /** Drops one ball at x and plays until it lands; returns its pocket. */
  const landing = (game: NeonDrop, x: number) => {
    game.drop(x);
    const events = play(game, 8);
    return events.flatMap((e) => (e.type === "land" ? [e.pocket] : []))[0];
  };

  it("the same spot gives the same pocket, every time and in every game", () => {
    // Spots whose path stays clear of the tulip gate (the gate is the one moving part).
    const spots = [30, 60, 75, 100, 250, 290, 330].filter((x) => ![3, 4, 5].includes(landing(new NeonDrop("arcade", 1), x)));
    expect(spots.length).toBeGreaterThanOrEqual(4);
    for (const x of spots) {
      const first = landing(new NeonDrop("arcade", 1), x);
      const game = new NeonDrop("arcade", 99);
      for (let i = 0; i < 5; i++) expect(landing(game, x)).toBe(first);
      expect(landing(new NeonDrop("calm", 5), x)).toBeGreaterThanOrEqual(0);
    }
  });

  it("drops snap to whole pixels, so a hair's difference does not count", () => {
    const a = new NeonDrop("arcade", 1);
    const b = new NeonDrop("arcade", 1);
    expect(landing(a, 100.2)).toBe(landing(b, 99.8));
    expect(a.lastDropX).toBe(100);
  });

  it("the tulip gate opens for a short window each cycle", () => {
    expect(tulipOpen(0.1)).toBe(true);
    expect(tulipOpen(TULIP_OPEN + 0.01)).toBe(false);
    expect(tulipOpen(TULIP_PERIOD + 0.1)).toBe(true);
    expect(tulipSwing(TULIP_OPEN / 2)).toBe(1);
    expect(tulipSwing(TULIP_PERIOD - 0.01)).toBe(0);
  });
});

describe("arcade round", () => {
  it("plays ten balls, every one lands, and the score adds up", () => {
    const game = new NeonDrop("arcade", 42);
    expect(game.gold.size).toBe(GOLD_COUNT);
    const events: GameEvent[] = [];
    for (let i = 0; i < ROUND_BALLS; i++) {
      while (!game.canDrop()) play(game, 0.1, events);
      expect(game.drop(30 + i * 30)).not.toBeNull();
      play(game, 0.4, events);
    }
    expect(game.drop(100)).toBeNull();
    play(game, 20, events);
    expect(game.finished).toBe(true);
    const lands = events.filter((e) => e.type === "land");
    expect(lands).toHaveLength(ROUND_BALLS);
    expect(game.totals.score).toBe(lands.reduce((a, e) => a + (e.type === "land" ? e.points : 0), 0));
    expect(events.filter((e) => e.type === "end")).toHaveLength(1);
    expect(events.some((e) => e.type === "peg")).toBe(true);
  });

  it("limits balls in flight", () => {
    const game = new NeonDrop("arcade", 1);
    for (let i = 0; i < 6; i++) expect(game.drop(60 + i * 40)).not.toBeNull();
    expect(game.drop(300)).toBeNull();
  });

  it("gold pegs double a ball, then light up again somewhere", () => {
    let doubled = 0;
    for (let seed = 1; seed <= 30 && doubled === 0; seed++) {
      const game = new NeonDrop("calm", seed);
      const events: GameEvent[] = [];
      for (let i = 0; i < 12; i++) {
        while (!game.canDrop()) play(game, 0.1, events);
        game.drop(LEFT + 15 + ((i * 29) % 300));
        play(game, 0.5, events);
      }
      play(game, 6, events);
      const golds = events.filter((e) => e.type === "gold");
      doubled += golds.length;
      if (golds.length > 0) {
        expect(golds[0].type === "gold" && golds[0].mult).toBe(2);
        expect(game.gold.size).toBe(GOLD_COUNT);
      }
    }
    expect(doubled).toBeGreaterThan(0);
  });

  it("calm mode never runs out of balls", () => {
    const game = new NeonDrop("calm", 3);
    for (let i = 0; i < 40; i++) {
      while (!game.canDrop()) play(game, 0.1);
      expect(game.drop(180)).not.toBeNull();
      play(game, 0.3);
    }
    expect(game.totals.ballsLeft).toBe(Infinity);
    expect(game.finished).toBe(false);
  });

  it("no ball gets stuck, and the jackpot is rare but reachable", () => {
    const pockets = new Array<number>(POCKETS.length).fill(0);
    let dropped = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const game = new NeonDrop("calm", seed);
      const events: GameEvent[] = [];
      for (let i = 0; i < 25; i++) {
        while (!game.canDrop()) play(game, 0.1, events);
        game.drop(LEFT + 10 + ((seed * 37 + i * 53) % 316));
        dropped++;
        play(game, 0.35, events);
      }
      play(game, 12, events);
      expect(game.world.balls.filter((b) => !b.landed)).toHaveLength(0);
      for (const e of events) if (e.type === "land") pockets[e.pocket]++;
    }
    expect(pockets.reduce((a, b) => a + b)).toBe(dropped);
    const jackpotRate = pockets[4] / dropped;
    // tuned by hand to about 2–3%: rare enough to feel special
    expect(jackpotRate).toBeGreaterThan(0.008);
    expect(jackpotRate).toBeLessThan(0.06);
  });
});
