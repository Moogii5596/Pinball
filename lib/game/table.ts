/**
 * Marble board with space-pinball touches. The шаариг is shot up a launch lane by a spring, rides
 * the top arc, then falls through a pin field mixed with planets (bumpers) and kickers into one of
 * the holes at the bottom. Shot strength decides where it enters the field. Pure and seedable.
 */

export type Vec = { x: number; y: number };
export type Rng = () => number;

export const TABLE = { width: 320, height: 560, ballR: 6 } as const;
/** Fixed simulation step in seconds. Small enough that a ball at top speed cannot pass through a wall. */
export const STEP = 1 / 240;
/** A shot still going after this long is settled in the hole under the ball. */
const HARD_END_SECONDS = 30;
/** A ball that sits still this long is settled in the hole under it. */
const STALL_SECONDS = 1.5;

const GRAVITY = 900;
const MAX_SPEED = 1200;
const WALL_BOUNCE = 0.35;
const PIN_BOUNCE = 0.5;
const BUMPER_KICK = 180;
const KICKER_KICK = 220;
/** Below this the ball cannot clear the lane and falls back to the spring. */
const LAUNCH_MIN = 860;
const LAUNCH_MAX = 1200;

/** Inner wall of the launch lane. The playfield is left of it. */
export const LANE_X = 292;
const RIGHT_X = 318;
const LEFT_X = 2;
const LANE_FLOOR = 540;
export const PLUNGER_REST: Vec = { x: 305, y: LANE_FLOOR - TABLE.ballR - 0.5 };

export const HOLE_COUNT = 12;
export const SLOT_W = (LANE_X - LEFT_X) / HOLE_COUNT;
/** Dividers between holes start here; a ball below it is in a hole. */
export const SLOT_TOP = 500;

export type Segment = { a: Vec; b: Vec; kick?: number };

const ARC = { cx: 160, cy: 150, rx: 158, ry: 140, parts: 28 };
const ARC_POINTS: Vec[] = Array.from({ length: ARC.parts + 1 }, (_, i) => {
  const t = (Math.PI * i) / ARC.parts;
  return { x: ARC.cx + ARC.rx * Math.cos(t), y: ARC.cy - ARC.ry * Math.sin(t) };
});

export const WALLS: readonly Segment[] = [
  ...ARC_POINTS.slice(1).map((b, i) => ({ a: ARC_POINTS[i], b })),
  { a: { x: RIGHT_X, y: 150 }, b: { x: RIGHT_X, y: TABLE.height } },
  { a: { x: LANE_X, y: LANE_FLOOR }, b: { x: RIGHT_X, y: LANE_FLOOR } },
  { a: { x: LANE_X, y: 165 }, b: { x: LANE_X, y: TABLE.height } },
  { a: { x: LEFT_X, y: 150 }, b: { x: LEFT_X, y: TABLE.height } },
];

/** Sloped wings on both side walls, level with the odd pin rows: a ball sliding down a wall is
 * turned back into the pins instead of falling straight into an end hole. */
export const WINGS: readonly Segment[] = [278, 334, 390, 446].flatMap((y) => [
  { a: { x: LEFT_X, y: y - 6 }, b: { x: LEFT_X + 16, y: y + 6 } },
  { a: { x: LANE_X, y: y - 6 }, b: { x: LANE_X - 16, y: y + 6 } },
]);

/** Closes the top of the lane once the ball is out, so it cannot bounce back to the spring. */
export const LANE_GATE: Segment = { a: { x: LANE_X, y: 165 }, b: { x: LANE_X, y: 60 } };

/** Short walls between the holes. */
export const DIVIDERS: readonly Segment[] = Array.from({ length: HOLE_COUNT - 1 }, (_, i) => {
  const x = LEFT_X + (i + 1) * SLOT_W;
  return { a: { x, y: SLOT_TOP }, b: { x, y: TABLE.height } };
});

/** Slingshots on the sides of the pin field: they kick the ball back into the middle. */
export const KICKERS: readonly Segment[] = [
  { a: { x: 10, y: 330 }, b: { x: 30, y: 390 }, kick: KICKER_KICK },
  { a: { x: 284, y: 330 }, b: { x: 264, y: 390 }, kick: KICKER_KICK },
];

export type Bumper = Vec & { r: number; hue: number };
/** Planets above the field and two moons inside it. */
export const BUMPERS: readonly Bumper[] = [
  { x: 97, y: 150, r: 15, hue: 25 },
  { x: 197, y: 150, r: 15, hue: 180 },
  { x: 147, y: 205, r: 13, hue: 320 },
  { x: 90, y: 395, r: 8, hue: 50 },
  { x: 204, y: 395, r: 8, hue: 260 },
];

export const PIN_R = 2.5;

function distToSegment(p: Vec, s: Segment): number {
  const abx = s.b.x - s.a.x;
  const aby = s.b.y - s.a.y;
  const t = Math.max(0, Math.min(1, ((p.x - s.a.x) * abx + (p.y - s.a.y) * aby) / (abx * abx + aby * aby)));
  return Math.hypot(p.x - (s.a.x + abx * t), p.y - (s.a.y + aby * t));
}

/** Staggered rows: even rows line up with the dividers, odd rows sit over the hole centres. */
export const PINS: readonly Vec[] = Array.from({ length: 9 }, (_, row) => {
  const y = 250 + row * 28;
  return row % 2 === 0
    ? Array.from({ length: HOLE_COUNT - 1 }, (_, i) => ({ x: LEFT_X + (i + 1) * SLOT_W, y }))
    : Array.from({ length: HOLE_COUNT - 2 }, (_, i) => ({ x: LEFT_X + (i + 1.5) * SLOT_W, y }));
})
  .flat()
  .filter(
    (p) =>
      BUMPERS.every((b) => Math.hypot(p.x - b.x, p.y - b.y) > b.r + 15) &&
      KICKERS.every((k) => distToSegment(p, k) > 15) &&
      WALLS.every((w) => distToSegment(p, w) > 15),
  );

export type Ball = Vec & { vx: number; vy: number };
export type Phase = "ready" | "play" | "done";

export type Sim = {
  phase: Phase;
  ball: Ball;
  /** Seconds since launch. */
  time: number;
  steps: number;
  /** Where the ball was when it last moved, to spot a ball wedged in place. */
  anchor: Vec & { step: number };
  /** The ball has left the lane, and the lane gate is shut. */
  exited: boolean;
  rng: Rng;
  /** 1-based hole the ball landed in, once done. */
  hole: number | null;
  /** Sim time of each bumper's and kicker's last hit, for the flash. */
  bumperHits: number[];
  kickerHits: number[];
};

/** Small deterministic generator so a shot can be replayed from its seed. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newSim(seed: number): Sim {
  return {
    phase: "ready",
    ball: { ...PLUNGER_REST, vx: 0, vy: 0 },
    time: 0,
    steps: 0,
    anchor: { ...PLUNGER_REST, step: 0 },
    exited: false,
    rng: mulberry32(seed),
    hole: null,
    bumperHits: BUMPERS.map(() => -1),
    kickerHits: KICKERS.map(() => -1),
  };
}

/** Shoots the ball from the spring. `power` is 0–1; a weak shot falls back to the spring. */
export function launch(s: Sim, power: number): void {
  if (s.phase !== "ready") return;
  const p = Math.max(0, Math.min(1, power));
  s.ball = { ...PLUNGER_REST, vx: 0, vy: -(LAUNCH_MIN + (LAUNCH_MAX - LAUNCH_MIN) * p) };
  s.phase = "play";
}

/** 1-based hole under the given x. */
export function holeAt(x: number): number {
  return Math.min(HOLE_COUNT, Math.max(1, Math.floor((x - LEFT_X) / SLOT_W) + 1));
}

export function holeCenterX(hole: number): number {
  return LEFT_X + (hole - 0.5) * SLOT_W;
}

function bounce(b: Ball, nx: number, ny: number, e: number, kick: number) {
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
  }
  if (kick) {
    b.vx += nx * kick;
    b.vy += ny * kick;
  }
}

function hitCircle(b: Ball, cx: number, cy: number, r: number, e: number, kick: number, rng: Rng): boolean {
  const reach = r + TABLE.ballR;
  const dx = b.x - cx;
  const dy = b.y - cy;
  if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) return false;
  const d = Math.hypot(dx, dy);
  if (d >= reach) return false;
  // A dead-centre hit has no direction: pick a side.
  const nx = d > 1e-6 ? dx / d : rng() < 0.5 ? -1 : 1;
  const ny = d > 1e-6 ? dy / d : 0;
  b.x = cx + nx * reach;
  b.y = cy + ny * reach;
  bounce(b, nx, ny, e, kick);
  // Pins deflect a little unpredictably, as real ones do.
  if (!kick) b.vx += (rng() - 0.5) * 40;
  return true;
}

function hitSegment(b: Ball, a: Vec, c: Vec, radius: number, e: number, kick: number, rng: Rng): boolean {
  const abx = c.x - a.x;
  const aby = c.y - a.y;
  const len2 = abx * abx + aby * aby;
  const t = Math.max(0, Math.min(1, ((b.x - a.x) * abx + (b.y - a.y) * aby) / len2));
  const px = a.x + abx * t;
  const py = a.y + aby * t;
  const dx = b.x - px;
  const dy = b.y - py;
  const reach = TABLE.ballR + radius;
  if (Math.abs(dx) >= reach || Math.abs(dy) >= reach) return false;
  const d = Math.hypot(dx, dy);
  if (d >= reach) return false;
  let nx: number;
  let ny: number;
  if (d > 1e-6) {
    nx = dx / d;
    ny = dy / d;
  } else {
    const len = Math.sqrt(len2);
    nx = aby / len;
    ny = -abx / len;
  }
  b.x = px + nx * reach;
  b.y = py + ny * reach;
  bounce(b, nx, ny, e, kick);
  // A ball balanced on a divider top tips to one side.
  if (!kick && t === 0 && Math.abs(nx) < 0.05) b.vx += (rng() < 0.5 ? -1 : 1) * 20;
  return true;
}

/** Advances one step. Returns the hole the ball landed in, or null while it is still going. */
export function step(s: Sim): number | null {
  if (s.phase !== "play") return null;
  s.steps += 1;
  s.time = s.steps * STEP;

  const b = s.ball;
  b.vy += GRAVITY * STEP;
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > MAX_SPEED) {
    b.vx *= MAX_SPEED / speed;
    b.vy *= MAX_SPEED / speed;
  }
  b.x += b.vx * STEP;
  b.y += b.vy * STEP;

  for (const w of WALLS) hitSegment(b, w.a, w.b, 0, WALL_BOUNCE, 0, s.rng);
  for (const w of DIVIDERS) hitSegment(b, w.a, w.b, 0, WALL_BOUNCE, 0, s.rng);
  for (const w of WINGS) hitSegment(b, w.a, w.b, 0, WALL_BOUNCE, 0, s.rng);
  if (!s.exited && b.x < LANE_X - TABLE.ballR - 2) s.exited = true;
  if (s.exited) hitSegment(b, LANE_GATE.a, LANE_GATE.b, 0, WALL_BOUNCE, 0, s.rng);
  KICKERS.forEach((k, i) => {
    if (hitSegment(b, k.a, k.b, 2, WALL_BOUNCE, k.kick ?? 0, s.rng)) s.kickerHits[i] = s.time;
  });
  BUMPERS.forEach((p, i) => {
    if (hitCircle(b, p.x, p.y, p.r, PIN_BOUNCE, BUMPER_KICK, s.rng)) s.bumperHits[i] = s.time;
  });
  for (const p of PINS) hitCircle(b, p.x, p.y, PIN_R, PIN_BOUNCE, 0, s.rng);

  // Back on the spring: ready to shoot again.
  if (b.x > LANE_X && b.y > PLUNGER_REST.y - 4 && Math.abs(b.vy) < 40) {
    s.ball = { ...PLUNGER_REST, vx: 0, vy: 0 };
    s.phase = "ready";
    s.steps = 0;
    s.time = 0;
    s.anchor = { ...PLUNGER_REST, step: 0 };
    return null;
  }

  if (Math.hypot(b.x - s.anchor.x, b.y - s.anchor.y) > 4) s.anchor = { x: b.x, y: b.y, step: s.steps };
  const stalled = (s.steps - s.anchor.step) * STEP >= STALL_SECONDS;
  const inPlayfield = b.x < LANE_X;
  if (
    inPlayfield &&
    (b.y > SLOT_TOP + TABLE.ballR + 4 || s.time >= HARD_END_SECONDS || stalled)
  ) {
    s.phase = "done";
    s.hole = holeAt(b.x);
    return s.hole;
  }
  return null;
}
