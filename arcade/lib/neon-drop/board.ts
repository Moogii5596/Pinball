import type { Peg, Rail, WorldConfig } from "../physics";

/**
 * The Neon Drop board, in logical pixels (portrait 360 × 640; the canvas scales it).
 * Laid out by hand: a staggered peg field, then nine pockets of uneven width, with a narrow
 * ×20 pocket in the middle that is hard but fair to reach.
 */

export const WIDTH = 360;
export const HEIGHT = 640;
export const LEFT = 12;
export const RIGHT = 348;
export const BALL_R = 6.5;
export const PEG_R = 3.6;
export const DROP_Y = 72;
export const BASE_POINTS = 10;
export const MAX_MULT = 8;

const ROWS = 11;
const ROW_GAP = 31;
const COL_GAP = 33.6; // (RIGHT − LEFT) / 10
const FIRST_ROW_Y = 128;

export const POCKET_TOP = 500;
export const FLOOR_Y = 612;
/** A ball whose centre passes this line is committed to its pocket. */
export const SCORE_LINE = POCKET_TOP + 26;

export interface Pocket {
  from: number;
  to: number;
  mult: number;
  label: string;
  /** The rare top prize. */
  jackpot: boolean;
}

const WIDTHS: [number, number][] = [
  [38, 3],
  [38, 1],
  [36, 0.5],
  [42, 2],
  [28, 20],
  [42, 2],
  [36, 0.5],
  [38, 1],
  [38, 3],
];

export const POCKETS: Pocket[] = (() => {
  let x = LEFT;
  return WIDTHS.map(([w, mult]) => {
    const p = { from: x, to: x + w, mult, label: mult === 0.5 ? "½" : `×${mult}`, jackpot: mult >= 20 };
    x += w;
    return p;
  });
})();

export function pocketAt(x: number): number {
  for (let i = 0; i < POCKETS.length; i++) if (x < POCKETS[i].to) return i;
  return POCKETS.length - 1;
}

/**
 * The ×20 mouth has a tulip gate, the classic pachinko kind: two lacquered flaps that open
 * for a moment and close again. Closed, they form a little roof that rolls balls off to the ×2
 * pockets either side. You can see it working, so a missed jackpot never feels rigged, and no
 * aim point can win it every time.
 */
export const TULIP_PERIOD = 2.4;
export const TULIP_OPEN = 0.6;
export const TULIP_PEAK = 488;

export function tulipOpen(time: number): boolean {
  return time % TULIP_PERIOD < TULIP_OPEN;
}

/** 0 = shut, 1 = wide open, with a quick swing in between (for drawing). */
export function tulipSwing(time: number): number {
  const t = time % TULIP_PERIOD;
  const swing = 0.12;
  if (t < swing) return t / swing;
  if (t < TULIP_OPEN - swing) return 1;
  if (t < TULIP_OPEN) return (TULIP_OPEN - t) / swing;
  return 0;
}

export function buildPegs(): Peg[] {
  const pegs: Peg[] = [];
  for (let row = 0; row < ROWS; row++) {
    const y = FIRST_ROW_Y + row * ROW_GAP;
    const odd = row % 2 === 1;
    // Even rows: 10 pegs in the lanes; odd rows sit between them and lose the two wall-side ones.
    const count = odd ? 9 : 10;
    for (let k = 0; k < count; k++) {
      const x = odd ? LEFT + COL_GAP * (k + 1) : LEFT + COL_GAP * (k + 0.5);
      pegs.push({ x, y, r: PEG_R, hitAt: -1, hitSpeed: 0 });
    }
  }
  // Brass caps on the pocket dividers, so a ball can sit on the fence for a breath before choosing.
  for (const p of POCKETS.slice(0, -1)) pegs.push({ x: p.to, y: POCKET_TOP, r: 3, hitAt: -1, hitSpeed: 0 });
  return pegs;
}

export function buildRails(): Rail[] {
  const rails: Rail[] = POCKETS.slice(0, -1).map((p) => ({ ax: p.to, ay: POCKET_TOP, bx: p.to, by: FLOOR_Y, r: 1.6 }));
  rails.push({ ax: LEFT, ay: FLOOR_Y + 1, bx: RIGHT, by: FLOOR_Y + 1, r: 1 });
  // The tulip's two flaps (closed at the start); the game opens and shuts them.
  const jp = POCKETS.find((p) => p.jackpot)!;
  const mid = (jp.from + jp.to) / 2;
  rails.push({ ax: jp.from, ay: POCKET_TOP, bx: mid, by: TULIP_PEAK, r: 1.8, open: false });
  rails.push({ ax: jp.to, ay: POCKET_TOP, bx: mid, by: TULIP_PEAK, r: 1.8, open: false });
  // Short angled guides at the top corners keep balls off the walls' dead lanes.
  rails.push({ ax: LEFT, ay: 104, bx: LEFT + 16, by: 116, r: 1.5 });
  rails.push({ ax: RIGHT, ay: 104, bx: RIGHT - 16, by: 116, r: 1.5 });
  return rails;
}

export type Mode = "arcade" | "calm";

export function worldConfig(mode: Mode): WorldConfig {
  const calm = mode === "calm";
  return {
    gravity: calm ? 560 : 860,
    pegBounce: 0.48,
    railBounce: 0.32,
    wallBounce: 0.55,
    ballBounce: 0.72,
    grip: 0.985,
    air: calm ? 0.82 : 0.9,
    maxSpeed: calm ? 520 : 760,
    left: LEFT,
    right: RIGHT,
  };
}

/** Points for a ball landing in a pocket: base × the ball's gold multiplier × the pocket. */
export function pocketPoints(pocket: number, ballMult: number): number {
  return Math.round(BASE_POINTS * Math.min(ballMult, MAX_MULT) * POCKETS[pocket].mult);
}
