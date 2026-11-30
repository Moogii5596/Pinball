/** Marble board physics: one шаариг falls through a field of pins into a row of holes. Pure and seedable. */

export const BOARD = {
  width: 320,
  height: 440,
  ballR: 6,
  pinR: 3,
  /** The ball is released here. */
  dropY: 30,
  /** Crossing this line means the ball is in a hole. */
  slotTop: 384,
  holeCount: 12,
} as const;

export const SLOT_W = BOARD.width / BOARD.holeCount;
/** Fixed simulation step in seconds. */
export const STEP = 1 / 120;

const GRAVITY = 900;
const BOUNCE = 0.5;
const MAX_SPEED = 650;
const PIN_ROWS = 9;
const ROW_GAP = 32;
const FIRST_ROW_Y = 90;
/** A ball still in play after this long is dropped into the hole below it. */
const MAX_STEPS = 15 / STEP;

export type Point = { x: number; y: number };
export type Ball = Point & { vx: number; vy: number; steps: number };
export type Rng = () => number;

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

/** Staggered rows. Even rows line up with the hole dividers; odd rows sit over the hole centres. */
export const PINS: readonly Point[] = Array.from({ length: PIN_ROWS }, (_, row) => {
  const y = FIRST_ROW_Y + row * ROW_GAP;
  return row % 2 === 0
    ? Array.from({ length: BOARD.holeCount - 1 }, (_, i) => ({ x: (i + 1) * SLOT_W, y }))
    : // No pins next to the walls: a ball could wedge between a wall and a pin.
      Array.from({ length: BOARD.holeCount - 2 }, (_, i) => ({ x: (i + 1.5) * SLOT_W, y }));
}).flat();

export const AIM_MIN = BOARD.ballR + 8;
export const AIM_MAX = BOARD.width - BOARD.ballR - 8;

export function dropBall(x: number, rng: Rng): Ball {
  return { x: Math.min(AIM_MAX, Math.max(AIM_MIN, x)), y: BOARD.dropY, vx: (rng() - 0.5) * 40, vy: 0, steps: 0 };
}

/** 1-based hole under the given x. */
export function holeAt(x: number): number {
  return Math.min(BOARD.holeCount, Math.max(1, Math.floor(x / SLOT_W) + 1));
}

export function holeCenterX(hole: number): number {
  return (hole - 0.5) * SLOT_W;
}

/** Advances the ball one step. Returns the hole it landed in, or null while it is still falling. */
export function step(ball: Ball, rng: Rng): number | null {
  ball.steps += 1;
  ball.vy += GRAVITY * STEP;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > MAX_SPEED) {
    ball.vx *= MAX_SPEED / speed;
    ball.vy *= MAX_SPEED / speed;
  }
  ball.x += ball.vx * STEP;
  ball.y += ball.vy * STEP;

  if (ball.x < BOARD.ballR) {
    ball.x = BOARD.ballR;
    ball.vx = Math.abs(ball.vx) * BOUNCE;
  } else if (ball.x > BOARD.width - BOARD.ballR) {
    ball.x = BOARD.width - BOARD.ballR;
    ball.vx = -Math.abs(ball.vx) * BOUNCE;
  }

  const reach = BOARD.ballR + BOARD.pinR;
  for (const pin of PINS) {
    const dx = ball.x - pin.x;
    const dy = ball.y - pin.y;
    if (Math.abs(dy) >= reach || Math.abs(dx) >= reach) continue;
    const dist = Math.hypot(dx, dy);
    if (dist >= reach) continue;
    // A dead-centre hit has no direction: pick a side.
    const nx = dist > 1e-6 ? dx / dist : rng() < 0.5 ? -1 : 1;
    const ny = dist > 1e-6 ? dy / dist : 0;
    ball.x = pin.x + nx * reach;
    ball.y = pin.y + ny * reach;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= (1 + BOUNCE) * vn * nx;
      ball.vy -= (1 + BOUNCE) * vn * ny;
      // Each pin deflects a little unpredictably, as a real one does.
      ball.vx += (rng() - 0.5) * 50;
    }
  }

  return ball.y >= BOARD.slotTop || ball.steps >= MAX_STEPS ? holeAt(ball.x) : null;
}

/** Runs a whole shot at once. Same x and seed always give the same hole. */
export function simulate(x: number, seed: number): { hole: number; steps: number } {
  const rng = mulberry32(seed);
  const ball = dropBall(x, rng);
  for (;;) {
    const hole = step(ball, rng);
    if (hole !== null) return { hole, steps: ball.steps };
  }
}
