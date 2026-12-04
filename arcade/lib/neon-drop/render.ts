import { BALL_R, DROP_Y, FLOOR_Y, HEIGHT, LEFT, POCKET_TOP, POCKETS, RIGHT, TULIP_PEAK, tulipSwing, WIDTH } from "./board";
import type { NeonDrop } from "./game";

/** Palette: lacquered Mongolian red, turquoise and brass on a dark teal face. */
export const C = {
  face: "#0f1b1c",
  faceLight: "#173031",
  brass: "#d6a44a",
  brassDark: "#6e4614",
  turq: "#43d2c0",
  gold: "#ffd04f",
  lacquer: "#d0492f",
  cream: "#f3e9d2",
  dim: "#56696a",
};

const POCKET_COLOR = (mult: number): string =>
  mult >= 20 ? C.lacquer : mult >= 3 ? C.gold : mult >= 2 ? C.turq : mult >= 1 ? C.cream : C.dim;

const BALL_TINT: Record<number, string> = { 1: C.cream, 2: C.turq, 4: C.gold, 8: C.lacquer };

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
}

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  max: number;
}

/** Short-lived visual effects that sit on top of the physics. */
export class Fx {
  particles: Particle[] = [];
  floaters: Floater[] = [];
  shake = 0;
  flash = 0;
  flashColor = C.gold;
  pocketGlow = new Array<number>(POCKETS.length).fill(0);

  burst(x: number, y: number, color: string, count: number, speed: number, up = true): void {
    for (let i = 0; i < count; i++) {
      const a = up ? -Math.PI / 2 + (Math.random() - 0.5) * 2.2 : Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.75);
      const max = 0.45 + Math.random() * 0.6;
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, color, size: 1 + Math.random() * 2.2 });
    }
  }

  text(x: number, y: number, text: string, color: string, size = 15): void {
    // Stack instead of overlapping when two prizes land side by side.
    const near = this.floaters.filter((f) => Math.abs(f.x - x) < 34 && f.max - f.life < 0.5).length;
    this.floaters.push({ x, y: y - near * 15, text, color, size, life: 1.1, max: 1.1 });
  }

  update(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      p.vy += 420 * dt;
      p.vx *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const f of this.floaters) {
      f.life -= dt;
      f.y -= 34 * dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    this.shake = Math.max(0, this.shake - dt * 18);
    this.flash = Math.max(0, this.flash - dt * 2.4);
    this.pocketGlow = this.pocketGlow.map((g) => Math.max(0, g - dt * 1.6));
  }
}

function grain(size: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 14;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Everything that never moves, drawn once at device resolution. */
export function drawStatic(scale: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.round(WIDTH * scale);
  c.height = Math.round(HEIGHT * scale);
  const ctx = c.getContext("2d")!;
  ctx.scale(scale, scale);

  // Face: dark teal with a warm lamp glow from above, then film grain.
  ctx.fillStyle = C.face;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const lamp = ctx.createRadialGradient(WIDTH / 2, 150, 20, WIDTH / 2, 260, 380);
  lamp.addColorStop(0, "rgba(67,210,192,0.10)");
  lamp.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = ctx.createPattern(grain(96), "repeat")!;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Painted header on the glass: the Alkhan hammer band and the table's name.
  ctx.strokeStyle = hexA(C.brass, 0.45);
  ctx.lineWidth = 1.1;
  for (let x = LEFT + 6; x < RIGHT - 18; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, 20);
    ctx.lineTo(x, 12);
    ctx.lineTo(x + 10, 12);
    ctx.lineTo(x + 10, 18);
    ctx.lineTo(x + 5, 18);
    ctx.lineTo(x + 5, 15);
    ctx.moveTo(x + 10, 12);
    ctx.lineTo(x + 15, 12);
    ctx.lineTo(x + 15, 20);
    ctx.stroke();
  }
  line(ctx, LEFT + 6, 20.5, RIGHT - 9, 20.5);
  ctx.font = "800 13px Unbounded, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = hexA(C.gold, 0.85);
  ctx.shadowColor = hexA(C.lacquer, 0.9);
  ctx.shadowBlur = 8;
  ctx.fillText("НЕОН УНАГААХ", WIDTH / 2, 40);
  ctx.shadowBlur = 0;

  // Launch rail: a recessed brass groove the shuttle slides along.
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  roundRect(ctx, LEFT + 2, DROP_Y - 11, RIGHT - LEFT - 4, 22, 11);
  ctx.fill();
  ctx.strokeStyle = "rgba(214,164,74,0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Hand-painted lane numbers on the face, very faint, like wear marks on an old cabinet.
  ctx.font = "500 7px 'JetBrains Mono', monospace";
  ctx.fillStyle = "rgba(243,233,210,0.10)";
  ctx.textAlign = "center";
  for (let k = 0; k < 10; k++) ctx.fillText(String(k + 1), LEFT + 33.6 * (k + 0.5), 104);

  // Pockets.
  for (const p of POCKETS) {
    const color = POCKET_COLOR(p.mult);
    const g = ctx.createLinearGradient(0, POCKET_TOP, 0, FLOOR_Y);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, hexA(color, p.jackpot ? 0.32 : 0.16));
    ctx.fillStyle = g;
    ctx.fillRect(p.from, POCKET_TOP, p.to - p.from, FLOOR_Y - POCKET_TOP);

    ctx.save();
    ctx.translate((p.from + p.to) / 2, FLOOR_Y - 28);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (p.jackpot) {
      // Narrow mouth: a small "×", a big "20" and a painted star above.
      ctx.font = "800 12px Unbounded, sans-serif";
      ctx.fillText("20", 2.5, 2);
      ctx.font = "800 7px Unbounded, sans-serif";
      ctx.fillText("×", -10, 1);
      star(ctx, 0, -18, 4.2, C.gold);
    } else {
      ctx.font = `800 ${p.mult < 1 ? 15 : 13}px Unbounded, sans-serif`;
      ctx.globalAlpha = p.mult < 1 ? 0.75 : 1;
      ctx.fillText(p.label, 0, 0);
    }
    ctx.restore();
  }

  // Dividers: brass rods with a highlight down one side.
  for (const p of POCKETS.slice(0, -1)) {
    ctx.strokeStyle = C.brassDark;
    ctx.lineWidth = 3.2;
    line(ctx, p.to, POCKET_TOP, p.to, FLOOR_Y);
    ctx.strokeStyle = hexA(C.brass, 0.8);
    ctx.lineWidth = 1;
    line(ctx, p.to - 0.6, POCKET_TOP + 2, p.to - 0.6, FLOOR_Y);
  }
  ctx.strokeStyle = C.brassDark;
  ctx.lineWidth = 2.5;
  line(ctx, LEFT, FLOOR_Y + 1, RIGHT, FLOOR_Y + 1);
  line(ctx, LEFT, 104, LEFT + 16, 116);
  line(ctx, RIGHT, 104, RIGHT - 16, 116);

  // Side walls.
  ctx.fillStyle = "#0a1213";
  ctx.fillRect(0, 0, LEFT, HEIGHT);
  ctx.fillRect(RIGHT, 0, WIDTH - RIGHT, HEIGHT);
  ctx.strokeStyle = hexA(C.brass, 0.4);
  ctx.lineWidth = 1;
  line(ctx, LEFT - 0.5, 0, LEFT - 0.5, HEIGHT);
  line(ctx, RIGHT + 0.5, 0, RIGHT + 0.5, HEIGHT);
  return c;
}

export interface Aim {
  x: number;
  visible: boolean;
}

export function drawFrame(ctx: CanvasRenderingContext2D, bg: HTMLCanvasElement, game: NeonDrop, fx: Fx, aim: Aim, now: number): void {
  const w = game.world;
  ctx.save();
  if (fx.shake > 0) ctx.translate((Math.random() - 0.5) * fx.shake * 5, (Math.random() - 0.5) * fx.shake * 5);
  ctx.drawImage(bg, 0, 0, WIDTH, HEIGHT);

  // Pocket glow when something lands.
  POCKETS.forEach((p, i) => {
    const g = fx.pocketGlow[i];
    if (g <= 0) return;
    ctx.fillStyle = hexA(POCKET_COLOR(p.mult), 0.28 * g);
    ctx.fillRect(p.from + 1.5, POCKET_TOP, p.to - p.from - 3, FLOOR_Y - POCKET_TOP);
  });

  // The tulip gate over ×20: two lacquered flaps. Shut they make a roof; open they swing up.
  const jp = POCKETS.find((p) => p.jackpot)!;
  const swing = tulipSwing(w.time);
  const mid = (jp.from + jp.to) / 2;
  const half = mid - jp.from;
  const flapLen = Math.hypot(half, POCKET_TOP - TULIP_PEAK);
  const shut = Math.atan2(TULIP_PEAK - POCKET_TOP, half);
  const up = -Math.PI / 2 + 0.25;
  const ang = shut + (up - shut) * swing;
  if (swing > 0) {
    ctx.fillStyle = hexA(C.lacquer, 0.22 * swing);
    ctx.fillRect(jp.from + 1.5, POCKET_TOP, jp.to - jp.from - 3, FLOOR_Y - POCKET_TOP);
  }
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    const px = side < 0 ? jp.from : jp.to;
    const ex = px + side * -1 * Math.cos(ang) * flapLen;
    const ey = POCKET_TOP + Math.sin(ang) * flapLen;
    if (swing > 0.5) glow(ctx, C.lacquer, 10);
    ctx.strokeStyle = C.lacquer;
    ctx.lineWidth = 4;
    line(ctx, px, POCKET_TOP, ex, ey);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = hexA(C.gold, 0.7);
    ctx.lineWidth = 1;
    line(ctx, px, POCKET_TOP, ex, ey);
  }
  ctx.lineCap = "butt";

  // Marquee bulbs over the jackpot: they chase while the gate is shut and all light up when open.
  for (let i = 0; i < 4; i++) {
    const on = swing > 0.5 || Math.floor(now * 7) % 4 === i;
    const x = jp.from + 4 + i * ((jp.to - jp.from - 8) / 3);
    ctx.beginPath();
    ctx.arc(x, POCKET_TOP + 14, 1.6, 0, Math.PI * 2);
    ctx.fillStyle = on ? C.gold : hexA(C.gold, 0.2);
    if (on) glow(ctx, C.gold, 6);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Pegs.
  w.pegs.forEach((p, i) => {
    const since = p.hitAt < 0 ? 9 : w.time - p.hitAt;
    const hit = Math.max(0, 1 - since / 0.22);
    const wob = hit > 0 ? Math.sin(since * 70) * hit * Math.min(1, p.hitSpeed / 300) * 0.9 : 0;
    const x = p.x + wob;
    const isGold = game.gold.has(i);
    if (isGold) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 5 + i);
      ctx.beginPath();
      ctx.arc(x, p.y, p.r + 5 + pulse * 3, 0, Math.PI * 2);
      ctx.fillStyle = hexA(C.gold, 0.12 + pulse * 0.12);
      ctx.fill();
      sparkle(ctx, x, p.y, 7 + pulse * 3, hexA(C.gold, 0.6));
    }
    if (hit > 0) {
      ctx.beginPath();
      ctx.arc(x, p.y, p.r + 6 * (1 - hit) + 2, 0, Math.PI * 2);
      ctx.strokeStyle = hexA(C.turq, hit * 0.8);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(x - p.r * 0.4, p.y - p.r * 0.5, 0.2, x, p.y, p.r);
    g.addColorStop(0, isGold ? "#fff3c4" : "#ffe6a8");
    g.addColorStop(0.45, isGold ? C.gold : C.brass);
    g.addColorStop(1, C.brassDark);
    ctx.beginPath();
    ctx.arc(x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    if (hit > 0.3 || isGold) glow(ctx, isGold ? C.gold : C.turq, 8);
    ctx.fill();
    ctx.shadowBlur = 0;
  });

  // A small notch on the rail where the last ball was let go, to find the same spot again.
  if (game.lastDropX !== null) {
    ctx.fillStyle = hexA(C.turq, 0.7);
    ctx.beginPath();
    ctx.moveTo(game.lastDropX, DROP_Y + 9);
    ctx.lineTo(game.lastDropX - 3.5, DROP_Y + 14);
    ctx.lineTo(game.lastDropX + 3.5, DROP_Y + 14);
    ctx.closePath();
    ctx.fill();
  }

  // Shuttle and a faint guide line where the next ball will fall (snapped like the drop).
  aim = { ...aim, x: Math.round(Math.max(LEFT + BALL_R + 2, Math.min(RIGHT - BALL_R - 2, aim.x))) };
  if (aim.visible && game.canDrop()) {
    ctx.setLineDash([2, 5]);
    ctx.strokeStyle = hexA(C.cream, 0.18);
    ctx.lineWidth = 1;
    line(ctx, aim.x, DROP_Y + 10, aim.x, DROP_Y + 44);
    ctx.setLineDash([]);
    ctx.fillStyle = hexA(C.brass, 0.9);
    roundRect(ctx, aim.x - 13, DROP_Y - 9, 26, 18, 9);
    ctx.fill();
    drawBall(ctx, aim.x, DROP_Y, 1, 1);
  }

  // Balls.
  for (const b of w.balls) {
    const tint = BALL_TINT[Math.min(8, b.mult)] ?? C.lacquer;
    b.trail.forEach((t, i) => {
      const a = (i / b.trail.length) * 0.22;
      ctx.beginPath();
      ctx.arc(t.x, t.y, BALL_R * (0.45 + (i / b.trail.length) * 0.4), 0, Math.PI * 2);
      ctx.fillStyle = hexA(tint, a);
      ctx.fill();
    });
    const fade = b.landed ? Math.max(0, 1 - Math.max(0, w.time - b.landedAt - 0.9) / 0.5) : 1;
    drawBall(ctx, b.x, b.y, b.mult, fade);
  }

  for (const p of fx.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const f of fx.floaters) {
    const t = f.life / f.max;
    ctx.globalAlpha = Math.min(1, t * 2.5);
    ctx.font = `700 ${f.size}px 'JetBrains Mono', monospace`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(10,14,14,0.85)";
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;

  if (fx.flash > 0) {
    ctx.fillStyle = hexA(fx.flashColor, fx.flash * 0.25);
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
  ctx.restore();
}

function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, mult: number, alpha: number): void {
  const tint = BALL_TINT[Math.min(8, mult)] ?? C.lacquer;
  ctx.globalAlpha = alpha;
  if (mult > 1) {
    glow(ctx, tint, 10 + mult);
  }
  const g = ctx.createRadialGradient(x - 2.2, y - 2.6, 0.5, x, y, BALL_R);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.35, mult > 1 ? mix(tint) : "#efe6d2");
  g.addColorStop(1, mult > 1 ? tint : "#8d8574");
  ctx.beginPath();
  ctx.arc(x, y, BALL_R, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  if (mult > 1) {
    ctx.font = "800 6px Unbounded, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(15,20,20,0.85)";
    ctx.fillText(String(mult), x + 0.3, y + 0.6);
  }
  ctx.globalAlpha = 1;
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.8;
  line(ctx, x - r, y, x + r, y);
  line(ctx, x, y - r, x, y + r);
}

function glow(ctx: CanvasRenderingContext2D, color: string, blur: number): void {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

function line(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number): void {
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
}

function mix(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const m = (c: number) => Math.round(c + (255 - c) * 0.45);
  return `rgb(${m((n >> 16) & 255)},${m((n >> 8) & 255)},${m(n & 255)})`;
}

export { POCKET_COLOR };
