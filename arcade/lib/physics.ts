/**
 * A small 2D physics world for falling balls: round pegs, capsule-shaped rails and two side walls.
 *
 * Hand-tuned rather than general-purpose: balls lose a little energy on every hit, roll off peg
 * tops instead of balancing there, and never move fast enough to pass through a peg (fixed small
 * steps plus a speed cap). Everything is deterministic for a given seed.
 */

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** Previous positions, newest last, for the motion trail. */
  trail: { x: number; y: number }[];
  /** Simulation time when the ball last touched something (for "settled" checks). */
  lastContact: number;
  /** Game data carried by the ball. */
  mult: number;
  landed: boolean;
  landedAt: number;
  bin: number;
}

export interface Peg {
  x: number;
  y: number;
  r: number;
  /** Simulation time of the last hit, -1 if never: drives the flash and wobble. */
  hitAt: number;
  hitSpeed: number;
}

/** A line segment with thickness (a capsule): dividers, floors, deflectors. */
export interface Rail {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
  /** A rail that can swing out of the way (a gate). Absent means always solid. */
  open?: boolean;
}

/** A turning cross of brass arms (a pachinko windmill). Arms are capsules from the hub. */
export interface Spinner {
  x: number;
  y: number;
  /** Arm length from the hub. */
  len: number;
  arms: number;
  /** Arm thickness (capsule radius). */
  r: number;
  angle: number;
  /** Radians per second; positive turns clockwise on screen. */
  omega: number;
  hitAt: number;
}

export interface WorldConfig {
  gravity: number;
  /** Bounciness: share of the approach speed kept after a hit. */
  pegBounce: number;
  railBounce: number;
  wallBounce: number;
  ballBounce: number;
  /** Share of sliding speed kept on contact (1 = frictionless). */
  grip: number;
  /** Per-second share of speed kept in free flight. */
  air: number;
  maxSpeed: number;
  left: number;
  right: number;
}

export type PhysicsEvent =
  | { type: "peg"; peg: number; ball: number; speed: number }
  | { type: "rail"; ball: number; speed: number }
  | { type: "wall"; ball: number; speed: number }
  | { type: "spinner"; ball: number; speed: number }
  | { type: "balls"; a: number; b: number; speed: number };

export interface World {
  config: WorldConfig;
  time: number;
  balls: Ball[];
  pegs: Peg[];
  rails: Rail[];
  spinners: Spinner[];
  rng: () => number;
  nextId: number;
  /** Alternates the roll-off side for a ball landing exactly on a peg top. */
  tie: number;
}

/** Speeds below this make no sound or flash (rolling contact). */
export const QUIET_SPEED = 40;
const TRAIL = 7;

export function createWorld(config: WorldConfig, pegs: Peg[], rails: Rail[], rng: () => number, spinners: Spinner[] = []): World {
  return { config, time: 0, balls: [], pegs, rails, spinners, rng, nextId: 1, tie: 0 };
}

export function addBall(world: World, x: number, y: number, r: number, vx = 0, vy = 0): Ball {
  const ball: Ball = {
    id: world.nextId++,
    x,
    y,
    vx,
    vy,
    r,
    trail: [],
    lastContact: world.time,
    mult: 1,
    landed: false,
    landedAt: -1,
    bin: -1,
  };
  world.balls.push(ball);
  return ball;
}

/** Pushes a ball out of a contact and bounces it. Returns the approach speed (0 if separating). */
function resolve(world: World, ball: Ball, nx: number, ny: number, depth: number, bounce: number): number {
  ball.x += nx * depth;
  ball.y += ny * depth;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn >= 0) return 0;
  const tx = ball.vx - vn * nx;
  const ty = ball.vy - vn * ny;
  const g = world.config.grip;
  ball.vx = tx * g - vn * bounce * nx;
  ball.vy = ty * g - vn * bounce * ny;
  ball.lastContact = world.time;
  return -vn;
}

function hitCircle(world: World, ball: Ball, cx: number, cy: number, cr: number, bounce: number): number {
  const dx = ball.x - cx;
  const dy = ball.y - cy;
  const min = ball.r + cr;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return -1;
  const d = Math.sqrt(d2) || 1e-6;
  const nx = dx / d;
  const ny = dy / d;
  const speed = resolve(world, ball, nx, ny, min - d, bounce);
  // A ball landing almost dead-centre on top of a peg would balance there. Real ones never do:
  // they roll off the side they were already leaning to. No dice involved, so the same drop
  // always takes the same path.
  if (ny < -0.94 && Math.abs(ball.vx) < 18) {
    const side = dx > 1e-9 ? 1 : dx < -1e-9 ? -1 : (world.tie++ % 2 === 0 ? 1 : -1);
    ball.vx += side * 30;
  }
  return speed;
}

function hitRail(world: World, ball: Ball, rail: Rail): number {
  if (rail.open) return -1;
  const ex = rail.bx - rail.ax;
  const ey = rail.by - rail.ay;
  const len2 = ex * ex + ey * ey;
  let t = len2 > 0 ? ((ball.x - rail.ax) * ex + (ball.y - rail.ay) * ey) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return hitCircle(world, ball, rail.ax + ex * t, rail.ay + ey * t, rail.r, world.config.railBounce);
}

/**
 * Ball against a turning arm. The arm's surface is moving, so the bounce is worked out on the
 * velocity relative to it: a fast arm flings the ball, a slow one barely nudges it.
 */
function hitSpinner(world: World, ball: Ball, sp: Spinner): number {
  let best = -1;
  for (let k = 0; k < sp.arms; k++) {
    const a = sp.angle + (k * Math.PI * 2) / sp.arms;
    const ex = Math.cos(a) * sp.len;
    const ey = Math.sin(a) * sp.len;
    const len2 = sp.len * sp.len;
    let t = ((ball.x - sp.x) * ex + (ball.y - sp.y) * ey) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = sp.x + ex * t;
    const cy = sp.y + ey * t;
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    const min = ball.r + sp.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2) || 1e-6;
    const nx = dx / d;
    const ny = dy / d;
    // Surface velocity at the contact point: ω × r.
    const sx = -sp.omega * (cy - sp.y);
    const sy = sp.omega * (cx - sp.x);
    ball.x += nx * (min - d);
    ball.y += ny * (min - d);
    const rvx = ball.vx - sx;
    const rvy = ball.vy - sy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) continue;
    const g = world.config.grip;
    const tx = rvx - vn * nx;
    const ty = rvy - vn * ny;
    const bounce = world.config.railBounce + 0.15;
    ball.vx = sx + tx * g - vn * bounce * nx;
    ball.vy = sy + ty * g - vn * bounce * ny;
    ball.lastContact = world.time;
    best = Math.max(best, -vn);
  }
  return best;
}

/** Advances the world by one fixed step. Collision events are appended to `events`. */
export function step(world: World, dt: number, events: PhysicsEvent[]): void {
  const c = world.config;
  world.time += dt;
  const air = Math.pow(c.air, dt);

  for (const sp of world.spinners) sp.angle += sp.omega * dt;

  for (const b of world.balls) {
    b.vy += c.gravity * dt;
    b.vx *= air;
    b.vy *= air;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > c.maxSpeed) {
      b.vx *= c.maxSpeed / speed;
      b.vy *= c.maxSpeed / speed;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }

  for (const b of world.balls) {
    for (let i = 0; i < world.pegs.length; i++) {
      const p = world.pegs[i];
      if (Math.abs(p.y - b.y) > b.r + p.r || Math.abs(p.x - b.x) > b.r + p.r) continue;
      const s = hitCircle(world, b, p.x, p.y, p.r, c.pegBounce);
      if (s > QUIET_SPEED) {
        p.hitAt = world.time;
        p.hitSpeed = s;
        events.push({ type: "peg", peg: i, ball: b.id, speed: s });
      }
    }
    for (const rail of world.rails) {
      const s = hitRail(world, b, rail);
      if (s > QUIET_SPEED) events.push({ type: "rail", ball: b.id, speed: s });
    }
    for (const sp of world.spinners) {
      if (Math.abs(sp.y - b.y) > sp.len + b.r + sp.r || Math.abs(sp.x - b.x) > sp.len + b.r + sp.r) continue;
      const s = hitSpinner(world, b, sp);
      if (s > QUIET_SPEED * 0.5) {
        sp.hitAt = world.time;
        events.push({ type: "spinner", ball: b.id, speed: s });
      }
    }
    if (b.x - b.r < c.left) {
      const s = resolve(world, b, 1, 0, c.left - (b.x - b.r), c.wallBounce);
      if (s > QUIET_SPEED) events.push({ type: "wall", ball: b.id, speed: s });
    } else if (b.x + b.r > c.right) {
      const s = resolve(world, b, -1, 0, b.x + b.r - c.right, c.wallBounce);
      if (s > QUIET_SPEED) events.push({ type: "wall", ball: b.id, speed: s });
    }
  }

  // Ball against ball, equal masses.
  const balls = world.balls;
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i];
      const b = balls[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-6;
      const nx = dx / d;
      const ny = dy / d;
      const push = (min - d) / 2;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel >= 0) continue;
      const j2 = (-(1 + c.ballBounce) * rel) / 2;
      a.vx -= j2 * nx;
      a.vy -= j2 * ny;
      b.vx += j2 * nx;
      b.vy += j2 * ny;
      a.lastContact = b.lastContact = world.time;
      if (-rel > QUIET_SPEED) events.push({ type: "balls", a: a.id, b: b.id, speed: -rel });
    }
  }

  for (const b of world.balls) {
    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > TRAIL) b.trail.shift();
  }
}
