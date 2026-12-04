import { addBall, createWorld, step, type Ball, type PhysicsEvent, type Rail, type World } from "../physics";
import { createRng } from "../rng";
import {
  BALL_R,
  buildPegs,
  buildRails,
  DROP_Y,
  HEIGHT,
  LEFT,
  MAX_MULT,
  pocketAt,
  pocketPoints,
  POCKETS,
  RIGHT,
  SCORE_LINE,
  tulipOpen,
  worldConfig,
  type Mode,
} from "./board";

export const STEP = 1 / 240;
export const ROUND_BALLS = 10;
export const MAX_IN_FLIGHT = 6;
export const GOLD_COUNT = 4;
/** Seconds a landed ball stays visible in its pocket. */
const LINGER = 1.4;
const GOLD_RELIGHT = 2.2;
/** Field pegs are the ones above the pockets; divider caps never turn gold. */
const FIELD_LIMIT_Y = 480;

export type GameEvent =
  | { type: "drop"; x: number }
  | { type: "peg"; peg: number; x: number; y: number; speed: number }
  | { type: "knock"; speed: number }
  | { type: "gold"; peg: number; x: number; y: number; mult: number }
  | { type: "land"; pocket: number; x: number; y: number; points: number; mult: number; jackpot: boolean }
  | { type: "tulip"; open: boolean }
  | { type: "end"; score: number };

export interface Totals {
  score: number;
  ballsLeft: number;
  landed: number;
  jackpots: number;
  best: { points: number; pocket: number } | null;
}

/** One Neon Drop table: arcade rounds of 10 balls, or endless calm play. */
export class NeonDrop {
  readonly mode: Mode;
  readonly world: World;
  readonly gold = new Set<number>();
  totals: Totals;
  /** Where the last ball was let go, so the player can find the same spot again. */
  lastDropX: number | null = null;
  finished = false;
  private acc = 0;
  private relight: number[] = [];
  private rng: () => number;
  private fieldPegs: number[];
  private tulip: Rail[];

  constructor(mode: Mode, seed: number) {
    this.mode = mode;
    this.rng = createRng(seed ^ 0x9e3779b9);
    this.world = createWorld(worldConfig(mode), buildPegs(), buildRails(), createRng(seed));
    this.tulip = this.world.rails.filter((r) => r.open !== undefined);
    this.fieldPegs = this.world.pegs.map((p, i) => (p.y < FIELD_LIMIT_Y ? i : -1)).filter((i) => i >= 0);
    this.totals = { score: 0, ballsLeft: mode === "calm" ? Infinity : ROUND_BALLS, landed: 0, jackpots: 0, best: null };
    for (let i = 0; i < GOLD_COUNT; i++) this.lightGold();
  }

  get inFlight(): number {
    return this.world.balls.filter((b) => !b.landed).length;
  }

  canDrop(): boolean {
    return !this.finished && this.totals.ballsLeft > 0 && this.inFlight < MAX_IN_FLIGHT;
  }

  /**
   * Drops a ball at x along the top rail, snapped to a whole pixel, straight down. No hidden
   * dice: the same spot gives the same path. What changes a result is visible on the table:
   * the tulip gate over the ×20, gold pegs, and other balls in flight.
   */
  drop(x: number): Ball | null {
    if (!this.canDrop()) return null;
    const cx = Math.round(Math.max(LEFT + BALL_R + 2, Math.min(RIGHT - BALL_R - 2, x)));
    const ball = addBall(this.world, cx, DROP_Y, BALL_R, 0, 25);
    this.lastDropX = cx;
    this.totals.ballsLeft -= 1;
    this.pending.push({ type: "drop", x: cx });
    return ball;
  }

  private pending: GameEvent[] = [];

  /** Advances by real elapsed time (seconds) in fixed physics steps. */
  update(elapsed: number): GameEvent[] {
    const out = this.pending;
    this.pending = [];
    this.acc += Math.min(elapsed, 0.1);
    const raw: PhysicsEvent[] = [];
    while (this.acc >= STEP) {
      this.acc -= STEP;
      raw.length = 0;
      const open = tulipOpen(this.world.time);
      if (this.tulip[0].open !== open) {
        for (const r of this.tulip) r.open = open;
        out.push({ type: "tulip", open });
      }
      step(this.world, STEP, raw);
      this.handle(raw, out);
      this.score(out);
    }
    this.tidy(out);
    return out;
  }

  private handle(raw: PhysicsEvent[], out: GameEvent[]): void {
    for (const e of raw) {
      if (e.type === "peg") {
        const peg = this.world.pegs[e.peg];
        out.push({ type: "peg", peg: e.peg, x: peg.x, y: peg.y, speed: e.speed });
        if (this.gold.has(e.peg)) {
          const ball = this.world.balls.find((b) => b.id === e.ball);
          if (ball && !ball.landed && ball.mult < MAX_MULT) {
            ball.mult *= 2;
            this.gold.delete(e.peg);
            this.relight.push(this.world.time + GOLD_RELIGHT);
            out.push({ type: "gold", peg: e.peg, x: peg.x, y: peg.y, mult: ball.mult });
          }
        }
      } else {
        out.push({ type: "knock", speed: e.speed });
      }
    }
  }

  private score(out: GameEvent[]): void {
    for (const b of this.world.balls) {
      if (b.landed || b.y < SCORE_LINE) continue;
      const pocket = pocketAt(b.x);
      const points = pocketPoints(pocket, b.mult);
      b.landed = true;
      b.landedAt = this.world.time;
      b.bin = pocket;
      const t = this.totals;
      t.score += points;
      t.landed += 1;
      if (POCKETS[pocket].jackpot) t.jackpots += 1;
      if (!t.best || points > t.best.points) t.best = { points, pocket };
      out.push({ type: "land", pocket, x: b.x, y: b.y, points, mult: b.mult, jackpot: POCKETS[pocket].jackpot });
    }
  }

  private tidy(out: GameEvent[]): void {
    const w = this.world;
    w.balls = w.balls.filter((b) => !(b.landed && w.time - b.landedAt > LINGER) && b.y < HEIGHT + 40);
    // A ball wedged somewhere for a long time gets a gentle shake, like tapping the cabinet.
    for (const b of w.balls) {
      if (!b.landed && Math.hypot(b.vx, b.vy) < 6 && w.time - b.lastContact < 0.05) {
        b.vx += (this.rng() - 0.5) * 60;
        b.vy -= 30;
      }
    }
    while (this.relight.length > 0 && this.relight[0] <= w.time) {
      this.relight.shift();
      this.lightGold();
    }
    if (!this.finished && this.mode === "arcade" && this.totals.ballsLeft === 0 && w.balls.every((b) => b.landed)) {
      this.finished = true;
      out.push({ type: "end", score: this.totals.score });
    }
  }

  /** Lights a random field peg that is not already gold and not right under a falling ball. */
  private lightGold(): void {
    const free = this.fieldPegs.filter((i) => {
      if (this.gold.has(i)) return false;
      const p = this.world.pegs[i];
      return !this.world.balls.some((b) => !b.landed && Math.abs(b.x - p.x) < 30 && p.y - b.y > 0 && p.y - b.y < 80);
    });
    if (free.length === 0) return;
    this.gold.add(free[Math.floor(this.rng() * free.length)]);
  }
}
