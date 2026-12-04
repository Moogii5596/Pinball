/**
 * Space pinball table: the шаариг is shot up a launch lane by a spring, then falls through
 * planets (bumpers), kickers and a field of pins. Two flippers keep it alive. The shot ends when
 * the ball sinks into a gate (a portal) or drains between the flippers. Pure and seedable.
 */

export type Vec = { x: number; y: number };
export type Rng = () => number;

export const TABLE = { width: 320, height: 560, ballR: 6 } as const;
/** Fixed simulation step in seconds. Small enough that a ball at top speed cannot pass through a wall. */
export const STEP = 1 / 240;
/** Flippers work this long after launch; then they drop and the ball drains. */
export const FUEL_SECONDS = 45;
const HARD_END_SECONDS = 60;
/** A ball that sits still this long with no flipper held is counted as drained. */
const STALL_SECONDS = 2;

const GRAVITY = 620;
const MAX_SPEED = 1000;
const WALL_BOUNCE = 0.35;
const PIN_BOUNCE = 0.5;
const FLIPPER_BOUNCE = 0.25;
const BUMPER_KICK = 320;
const KICKER_KICK = 260;
const LAUNCH_MIN = 380;
const LAUNCH_MAX = 1000;

/** Inner wall of the launch lane. The playfield is left of it. */
export const LANE_X = 292;
const RIGHT_X = 318;
const LEFT_X = 2;
const LANE_FLOOR = 540;
export const PLUNGER_REST: Vec = { x: 305, y: LANE_FLOOR - TABLE.ballR - 0.5 };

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
  { a: { x: LANE_X, y: 165 }, b: { x: LANE_X, y: LANE_FLOOR } },
  { a: { x: LEFT_X, y: 150 }, b: { x: LEFT_X, y: 410 } },
  // Inlane slopes that feed the flippers.
  // They end at the flipper pivots so no notch is left for the ball to rest in.
  { a: { x: LEFT_X, y: 410 }, b: { x: 86, y: 476 } },
  { a: { x: LANE_X, y: 410 }, b: { x: 206, y: 476 } },
];

/** Slingshots above the flippers: they kick the ball away. */
export const KICKERS: readonly Segment[] = [
  { a: { x: 34, y: 372 }, b: { x: 64, y: 432 }, kick: KICKER_KICK },
  { a: { x: 258, y: 372 }, b: { x: 228, y: 432 }, kick: KICKER_KICK },
];

export type Bumper = Vec & { r: number; hue: number };
/** Planets. */
export const BUMPERS: readonly Bumper[] = [
  { x: 107, y: 150, r: 15, hue: 25 },
  { x: 187, y: 150, r: 15, hue: 180 },
  { x: 147, y: 210, r: 13, hue: 320 },
];

/** Portals the ball can sink into. Index + 1 is the gate number. */
export const GATES: readonly Vec[] = [
  { x: 55, y: 215 },
  { x: 239, y: 215 },
  { x: 147, y: 88 },
  { x: 72, y: 300 },
  { x: 147, y: 292 },
  { x: 222, y: 300 },
  { x: 107, y: 372 },
  { x: 187, y: 372 },
];
export const GATE_R = 10;
const GATE_CAPTURE = 7;
const GATE_MAX_SPEED = 600;

export const PIN_R = 2.5;

function distToSegment(p: Vec, s: Segment): number {
  const abx = s.b.x - s.a.x;
  const aby = s.b.y - s.a.y;
  const t = Math.max(0, Math.min(1, ((p.x - s.a.x) * abx + (p.y - s.a.y) * aby) / (abx * abx + aby * aby)));
  return Math.hypot(p.x - (s.a.x + abx * t), p.y - (s.a.y + aby * t));
}

/** Staggered pin field, kept clear of gates, planets and kickers. */
export const PINS: readonly Vec[] = Array.from({ length: 7 }, (_, row) => {
  const y = 250 + row * 25;
  const offset = row % 2 === 0 ? 22 : 34.5;
  return Array.from({ length: 11 }, (_, i) => ({ x: offset + i * 25, y }));
})
  .flat()
  .filter(
    (p) =>
      p.x < LANE_X - 14 &&
      GATES.every((g) => Math.hypot(p.x - g.x, p.y - g.y) > 19) &&
      BUMPERS.every((b) => Math.hypot(p.x - b.x, p.y - b.y) > b.r + 16) &&
      KICKERS.every((k) => distToSegment(p, k) > 16) &&
      WALLS.every((w) => distToSegment(p, w) > 16),
  );

export type Side = "left" | "right";
export type Flipper = { pivot: Vec; length: number; rest: number; up: number; angle: number; omega: number };
const FLIPPER_LEN = 48;
export const FLIPPER_R = 5;
const FLIP_UP_SPEED = 22;
const FLIP_DOWN_SPEED = 12;

function flippers(): Record<Side, Flipper> {
  return {
    left: { pivot: { x: 86, y: 476 }, length: FLIPPER_LEN, rest: 0.5, up: -0.45, angle: 0.5, omega: 0 },
    right: { pivot: { x: 206, y: 476 }, length: FLIPPER_LEN, rest: Math.PI - 0.5, up: Math.PI + 0.45, angle: Math.PI - 0.5, omega: 0 },
  };
}

export function flipperTip(f: Flipper): Vec {
  return { x: f.pivot.x + f.length * Math.cos(f.angle), y: f.pivot.y + f.length * Math.sin(f.angle) };
}

export type Ball = Vec & { vx: number; vy: number };
export type Phase = "ready" | "play" | "done";
export type Ending = { kind: "gate"; gate: number } | { kind: "drain" };

export type Sim = {
  phase: Phase;
  ball: Ball;
  flippers: Record<Side, Flipper>;
  /** Seconds since launch. */
  time: number;
  steps: number;
  /** Steps in a row the ball has sat still with no flipper held. */
  stillSteps: number;
  rng: Rng;
  ending: Ending | null;
  /** Sim time of each planet's last hit, for the flash. */
  bumperHits: number[];
  kickerHits: number[];
};

export type Input = { left: boolean; right: boolean };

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
    flippers: flippers(),
    time: 0,
    steps: 0,
    stillSteps: 0,
    rng: mulberry32(seed),
    ending: null,
    bumperHits: BUMPERS.map(() => -1),
    kickerHits: KICKERS.map(() => -1),
  };
}

/** Shoots the ball from the plunger. `power` is 0–1; a weak shot falls back to the plunger. */
export function launch(s: Sim, power: number): void {
  if (s.phase !== "ready") return;
  const p = Math.max(0, Math.min(1, power));
  s.ball = { ...PLUNGER_REST, vx: 0, vy: -(LAUNCH_MIN + (LAUNCH_MAX - LAUNCH_MIN) * p) };
  s.phase = "play";
}

export const hasFuel = (s: Sim): boolean => s.time < FUEL_SECONDS;

/** Pushes the ball out of a surface that moves with velocity (svx, svy) at the contact point. */
function bounce(b: Ball, nx: number, ny: number, svx: number, svy: number, e: number, kick: number) {
  const rvn = (b.vx - svx) * nx + (b.vy - svy) * ny;
  if (rvn < 0) {
    b.vx -= (1 + e) * rvn * nx;
    b.vy -= (1 + e) * rvn * ny;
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
  bounce(b, nx, ny, 0, 0, e, kick);
  // Pins deflect a little unpredictably, as real ones do.
  if (!kick) b.vx += (rng() - 0.5) * 30;
  return true;
}

function hitSegment(
  b: Ball,
  a: Vec,
  c: Vec,
  radius: number,
  e: number,
  kick: number,
  surface?: (p: Vec) => Vec,
): boolean {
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
  const v = surface ? surface({ x: px, y: py }) : { x: 0, y: 0 };
  bounce(b, nx, ny, v.x, v.y, e, kick);
  return true;
}

function moveFlipper(f: Flipper, up: boolean) {
  const target = up ? f.up : f.rest;
  const speed = (up ? FLIP_UP_SPEED : FLIP_DOWN_SPEED) * STEP;
  const delta = Math.max(-speed, Math.min(speed, target - f.angle));
  f.angle += delta;
  f.omega = delta / STEP;
}

/** Advances one step. Returns how the shot ended, or null while it goes on. */
export function step(s: Sim, input: Input): Ending | null {
  if (s.phase !== "play") return null;
  s.steps += 1;
  s.time = s.steps * STEP;
  const fuel = hasFuel(s);
  moveFlipper(s.flippers.left, fuel && input.left);
  moveFlipper(s.flippers.right, fuel && input.right);

  const b = s.ball;
  b.vy += GRAVITY * STEP;
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > MAX_SPEED) {
    b.vx *= MAX_SPEED / speed;
    b.vy *= MAX_SPEED / speed;
  }
  b.x += b.vx * STEP;
  b.y += b.vy * STEP;

  for (const w of WALLS) hitSegment(b, w.a, w.b, 0, WALL_BOUNCE, 0);
  KICKERS.forEach((k, i) => {
    if (hitSegment(b, k.a, k.b, 2, WALL_BOUNCE, k.kick ?? 0)) s.kickerHits[i] = s.time;
  });
  BUMPERS.forEach((p, i) => {
    if (hitCircle(b, p.x, p.y, p.r, PIN_BOUNCE, BUMPER_KICK, s.rng)) s.bumperHits[i] = s.time;
  });
  for (const p of PINS) hitCircle(b, p.x, p.y, PIN_R, PIN_BOUNCE, 0, s.rng);
  for (const f of Object.values(s.flippers)) {
    hitSegment(b, f.pivot, flipperTip(f), FLIPPER_R, FLIPPER_BOUNCE, 0, (p) => ({
      x: -f.omega * (p.y - f.pivot.y),
      y: f.omega * (p.x - f.pivot.x),
    }));
  }

  // Back on the plunger: ready to shoot again.
  if (b.x > LANE_X && b.y > PLUNGER_REST.y - 4 && Math.abs(b.vy) < 40) {
    s.ball = { ...PLUNGER_REST, vx: 0, vy: 0 };
    s.phase = "ready";
    s.steps = 0;
    s.time = 0;
    return null;
  }

  s.stillSteps = !input.left && !input.right && Math.hypot(b.vx, b.vy) < 8 ? s.stillSteps + 1 : 0;

  let ending: Ending | null = null;
  if (Math.hypot(b.vx, b.vy) < GATE_MAX_SPEED) {
    const gate = GATES.findIndex((g) => Math.hypot(b.x - g.x, b.y - g.y) < GATE_CAPTURE);
    if (gate >= 0) ending = { kind: "gate", gate: gate + 1 };
  }
  if (!ending && (b.y > TABLE.height + TABLE.ballR || s.time >= HARD_END_SECONDS || s.stillSteps * STEP >= STALL_SECONDS)) {
    ending = { kind: "drain" };
  }
  if (ending) {
    s.phase = "done";
    s.ending = ending;
  }
  return ending;
}
