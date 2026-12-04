"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Card, Field, Modal, Notice, NumberInput, Segmented, Stat } from "@/components/ui";
import { fmtInt } from "@/lib/format";
import {
  applyOutcome,
  GAME_MULTIPLIERS,
  type GameMultiplier,
  loadWallet,
  newRound,
  type Round,
  saveWallet,
  settle,
  stakeError,
  type Wallet,
} from "@/lib/game/rules";
import {
  BUMPERS,
  DIVIDERS,
  HOLE_COUNT,
  holeCenterX,
  KICKERS,
  launch,
  LANE_GATE,
  LANE_X,
  mulberry32,
  newSim,
  PIN_R,
  PINS,
  PLUNGER_REST,
  type Sim,
  SLOT_TOP,
  SLOT_W,
  STEP,
  step,
  TABLE,
  WALLS,
  WINGS,
} from "@/lib/game/table";

type Mode = "free" | "stake";
/** What a shot was played for, fixed at launch. */
type Bet = { round: Round; multiplier: GameMultiplier | null; stake: number };

/** Seconds of holding the plunger for a full-power shot. */
const CHARGE_SECONDS = 1;
/** Seconds the result stays on the table before the next ball. */
const REST = 1.4;
/** Demo packs: no payment is wired up in this prototype. */
const PACKS = [50, 200, 500] as const;

const NEON = "#5ad1ff";
const DUCK = "#ffcf33";
const LED = "#ff3b5c";

const seed = () => Math.floor(Math.random() * 2 ** 32);

const STARS = (() => {
  const rng = mulberry32(2026);
  return Array.from({ length: 90 }, () => ({ x: rng() * TABLE.width, y: rng() * TABLE.height, r: rng() * 1.1 + 0.2, a: rng() * 0.6 + 0.2 }));
})();

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

type View = { sim: Sim; bet: Bet; charge: number; landedHole: number | null };

function draw(ctx: CanvasRenderingContext2D, v: View) {
  const { sim, bet } = v;
  const { width, height } = TABLE;

  const bg = ctx.createRadialGradient(width / 2, height * 0.35, 20, width / 2, height / 2, height * 0.75);
  bg.addColorStop(0, "#2a1d5c");
  bg.addColorStop(0.55, "#121a3f");
  bg.addColorStop(1, "#05070f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  for (const s of STARS) {
    ctx.globalAlpha = s.a;
    ctx.fillStyle = "#ffffff";
    circle(ctx, s.x, s.y, s.r);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Walls glow like a neon hull.
  ctx.lineCap = "round";
  ctx.strokeStyle = NEON;
  ctx.lineWidth = 3;
  ctx.shadowColor = NEON;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  for (const w of [...WALLS, ...WINGS, ...(sim.exited ? [LANE_GATE] : [])]) {
    ctx.moveTo(w.a.x, w.a.y);
    ctx.lineTo(w.b.x, w.b.y);
  }
  ctx.stroke();

  // Kickers flash when they fire.
  KICKERS.forEach((k, i) => {
    const hot = sim.time - sim.kickerHits[i] < 0.12 && sim.kickerHits[i] >= 0;
    ctx.strokeStyle = hot ? "#ffffff" : "#ff5ad8";
    ctx.shadowColor = "#ff5ad8";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(k.a.x, k.a.y);
    ctx.lineTo(k.b.x, k.b.y);
    ctx.stroke();
  });
  ctx.shadowBlur = 0;

  // Holes along the bottom: lit ones pay.
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let hole = 1; hole <= HOLE_COUNT; hole++) {
    const x = holeCenterX(hole) - SLOT_W / 2;
    const lit = bet.round.lit.includes(hole);
    const landed = v.landedHole === hole;
    if (lit) {
      ctx.shadowColor = LED;
      ctx.shadowBlur = 12;
      ctx.fillStyle = LED;
      ctx.fillRect(x + 2, SLOT_TOP + 2, SLOT_W - 4, height - SLOT_TOP - 4);
      ctx.shadowBlur = 0;
    } else if (landed) {
      ctx.fillStyle = "rgba(255,255,255,0.2)";
      ctx.fillRect(x + 2, SLOT_TOP + 2, SLOT_W - 4, height - SLOT_TOP - 4);
    }
    if (landed && lit) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, SLOT_TOP + 2, SLOT_W - 4, height - SLOT_TOP - 4);
    }
    ctx.fillStyle = lit ? "#ffffff" : "rgba(200,215,255,0.5)";
    ctx.font = `${lit ? "bold 11px" : "10px"} system-ui, sans-serif`;
    const label = !lit ? String(hole) : bet.multiplier === null ? `+${bet.round.rewards[hole] ?? ""}` : `×${bet.multiplier}`;
    ctx.fillText(label, holeCenterX(hole), height - 12);
  }
  ctx.strokeStyle = "rgba(90,209,255,0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const d of DIVIDERS) {
    ctx.moveTo(d.a.x, d.a.y);
    ctx.lineTo(d.b.x, d.b.y);
  }
  ctx.stroke();

  // Pins are little asteroids.
  ctx.fillStyle = "#c9d4f2";
  for (const p of PINS) {
    circle(ctx, p.x, p.y, PIN_R);
    ctx.fill();
  }

  // Planets.
  BUMPERS.forEach((p, i) => {
    const hot = sim.bumperHits[i] >= 0 && sim.time - sim.bumperHits[i] < 0.12;
    const fill = ctx.createRadialGradient(p.x - p.r * 0.4, p.y - p.r * 0.4, 1, p.x, p.y, p.r);
    fill.addColorStop(0, hot ? "#ffffff" : `hsl(${p.hue} 90% 75%)`);
    fill.addColorStop(1, `hsl(${p.hue} 70% 35%)`);
    ctx.shadowColor = `hsl(${p.hue} 90% 60%)`;
    ctx.shadowBlur = hot ? 24 : 10;
    ctx.fillStyle = fill;
    circle(ctx, p.x, p.y, p.r);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = `hsla(${p.hue} 90% 80% / 0.8)`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.r * 1.6, p.r * 0.45, -0.35, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Launch spring, squeezed while charging.
  const springTop = PLUNGER_REST.y + TABLE.ballR + 1 + v.charge * 12;
  ctx.fillStyle = "#8892b0";
  ctx.fillRect(LANE_X + 4, springTop, TABLE.width - LANE_X - 10, 4);
  if (v.charge > 0) {
    ctx.fillStyle = v.charge >= 1 ? LED : DUCK;
    ctx.fillRect(LANE_X - 9, PLUNGER_REST.y - 120 * v.charge, 5, 120 * v.charge);
  }

  // The шаариг: a steel ball.
  {
    const b = v.landedHole ? { x: holeCenterX(v.landedHole), y: SLOT_TOP + 22 } : sim.ball;
    const ball = ctx.createRadialGradient(b.x - 2, b.y - 2, 0.5, b.x, b.y, TABLE.ballR);
    ball.addColorStop(0, "#ffffff");
    ball.addColorStop(1, "#7b8299");
    ctx.fillStyle = ball;
    circle(ctx, b.x, b.y, TABLE.ballR);
    ctx.fill();
  }
}

export function MarbleGame() {
  const [wallet, setWallet] = useState<Wallet>(loadWallet);
  const [mode, setMode] = useState<Mode>("free");
  const [multiplier, setMultiplier] = useState<GameMultiplier>(2);
  const [stakeText, setStakeText] = useState("1");
  const [round, setRound] = useState<Round>(() => newRound(null, Math.random));
  const [phase, setPhase] = useState<"ready" | "play">("ready");
  const [result, setResult] = useState<{ hit: boolean; text: string } | null>(null);
  const [shop, setShop] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sim = useRef<Sim>(newSim(seed()));
  const chargeStart = useRef<number | null>(null);
  const bet = useRef<Bet>({ round, multiplier: null, stake: 0 });

  const staked = mode === "stake";
  const stake = staked ? Number(stakeText || "0") : 0;
  const error = staked ? stakeError(stake, wallet.gantig) : null;
  const ready = phase === "ready";

  function updateWallet(next: Wallet) {
    setWallet(next);
    saveWallet(next);
  }

  function reroll(nextMode: Mode, nextMultiplier: GameMultiplier) {
    const r = newRound(nextMode === "stake" ? nextMultiplier : null, Math.random);
    setRound(r);
    bet.current = { round: r, multiplier: nextMode === "stake" ? nextMultiplier : null, stake: 0 };
  }

  function startCharge() {
    if (sim.current.phase !== "ready" || error || chargeStart.current !== null) return;
    chargeStart.current = performance.now();
  }

  function releaseCharge() {
    if (chargeStart.current === null) return;
    const power = Math.min(1, (performance.now() - chargeStart.current) / 1000 / CHARGE_SECONDS);
    chargeStart.current = null;
    if (sim.current.phase !== "ready" || error) return;
    bet.current = { round, multiplier: staked ? multiplier : null, stake };
    launch(sim.current, power);
    setPhase("play");
    setResult(null);
  }

  function end(hole: number) {
    const b = bet.current;
    const outcome = settle(b.round, b.multiplier, b.stake, hole);
    updateWallet(applyOutcome(wallet, outcome));
    const text =
      b.multiplier === null
        ? outcome.hit
          ? `${hole}-р нүх. Оносон! +${outcome.delta} гантиг`
          : `${hole}-р нүх. Оносонгүй. Шаариг үнэгүй, дахин цохиорой.`
        : outcome.hit
          ? `${hole}-р нүх. Оносон! ×${b.multiplier} → +${fmtInt(outcome.delta)} гантиг`
          : `${hole}-р нүх. Алдсан −${fmtInt(b.stake)} гантиг`;
    setResult({ hit: outcome.hit, text });
  }

  function next() {
    sim.current = newSim(seed());
    reroll(mode, multiplier);
    setPhase("ready");
  }

  // The animation loop outlives renders, so it reaches the current handlers through this ref.
  const live = useRef({ end, next, releaseCharge, startCharge });
  useEffect(() => {
    live.current = { end, next, releaseCharge, startCharge };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = TABLE.width * dpr;
    canvas.height = TABLE.height * dpr;
    ctx.scale(dpr, dpr);

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let doneFor = 0;
    let landedHole: number | null = null;
    const frame = (now: number) => {
      const s = sim.current;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (s.phase === "play") {
        acc += dt;
        while (acc >= STEP) {
          acc -= STEP;
          const hole = step(s);
          if (hole !== null) {
            acc = 0;
            doneFor = 0;
            landedHole = hole;
            live.current.end(hole);
            break;
          }
          // step() can put the ball back on the plunger; TypeScript cannot see that change.
          if ((s.phase as Sim["phase"]) === "ready") {
            // A weak shot came back to the plunger.
            acc = 0;
            setPhase("ready");
            break;
          }
        }
      } else if (s.phase === "done") {
        doneFor += dt;
        if (doneFor >= REST) {
          landedHole = null;
          live.current.next();
        }
      }
      const charge = chargeStart.current === null ? 0 : Math.min(1, (now - chargeStart.current) / 1000 / CHARGE_SECONDS);
      draw(ctx, { sim: sim.current, bet: bet.current, charge, landedHole });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Keyboard: hold space or ↓ to shoot.
  useEffect(() => {
    const plunger = (e: KeyboardEvent) =>
      (e.key === " " || e.key === "ArrowDown") && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement);
    const down = (e: KeyboardEvent) => {
      if (!plunger(e)) return;
      e.preventDefault();
      if (!e.repeat) live.current.startCharge();
    };
    const up = (e: KeyboardEvent) => {
      if (!plunger(e)) return;
      e.preventDefault();
      live.current.releaseCharge();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  // Touch: holding anywhere on the table works the spring too.
  function pointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    startCharge();
  }

  return (
    <>
      <Card>
        <div className="flex items-center justify-between gap-3">
          <Stat label="Гантиг (оноо)" value={fmtInt(wallet.gantig)} sub={`${fmtInt(wallet.shots)} цохилт · ${fmtInt(wallet.hits)} оносон`} />
          <Stat label="Шаариг" value="∞" sub="үнэгүй" />
          <Button onClick={() => setShop(true)}>Гантиг авах</Button>
        </div>
      </Card>

      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`Сансрын хадаастай самбар. Ассан нүх: ${round.lit.join(", ")}`}
        onPointerDown={pointerDown}
        onPointerUp={releaseCharge}
        onPointerCancel={releaseCharge}
        onContextMenu={(e) => e.preventDefault()}
        className="mx-auto touch-none select-none rounded-2xl shadow-sm"
        // Short enough that the table and the controls fit on one phone screen.
        style={{ aspectRatio: `${TABLE.width} / ${TABLE.height}`, width: `min(100%, calc(58dvh * ${TABLE.width} / ${TABLE.height}))` }}
      />

      <div role="status" className="min-h-10">
        {result && (
          <p
            className={`rounded-xl border-l-4 px-3 py-2 text-sm font-semibold ${
              result.hit ? "border-duck bg-duck/20" : "border-foreground/20 bg-foreground/5"
            }`}
          >
            {result.text}
          </p>
        )}
      </div>

      <Card>
        <div className="flex flex-col gap-3">
          <Button
            variant="primary"
            disabled={!ready || error !== null}
            onPointerDown={startCharge}
            onPointerUp={releaseCharge}
            onPointerCancel={releaseCharge}
            onPointerLeave={releaseCharge}
            onContextMenu={(e) => e.preventDefault()}
            className="min-h-14 touch-none select-none text-lg"
          >
            {ready ? "Цохих (дарж байгаад тав)" : "Шаариг явж байна…"}
          </Button>
          <p className="text-xs text-foreground/60">
            Удаан дарах тусам шаариг хүчтэй гарч, самбарын зүүн тал руу ордог. Сул цохивол баруун тал руу унана. Гар: зай эсвэл ↓.
          </p>
          <Segmented
            label="Цохилтын төрөл"
            value={mode}
            onChange={(v) => {
              if (!ready) return;
              setMode(v);
              reroll(v, multiplier);
            }}
            options={[
              { value: "free", label: "Үнэгүй цохилт" },
              { value: "stake", label: "Гантиг нэмэх" },
            ]}
          />
          {staked ? (
            <>
              <Segmented
                label="Үржүүлэгч"
                value={multiplier}
                onChange={(v) => {
                  if (!ready) return;
                  setMultiplier(v);
                  reroll(mode, v);
                }}
                options={GAME_MULTIPLIERS.map((m) => ({ value: m, label: `×${m}` }))}
              />
              <Field label="Нэмэх гантиг" hint={`${round.lit.length} нүх ассан. Онвол ×${multiplier}, алдвал нэмсэн гантиг хасагдана.`}>
                {(id) => <NumberInput id={id} value={stakeText} onChange={(v) => setStakeText(v.replace("-", ""))} disabled={!ready} />}
              </Field>
              {error ? (
                <Notice tone="warn">{error}</Notice>
              ) : (
                <p className="text-sm text-foreground/70">
                  Онвол +{fmtInt(stake * (multiplier - 1))} гантиг · алдвал −{fmtInt(stake)} гантиг
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-foreground/70">
              Ассан нүхэнд оруулбал дээр нь бичсэн 2–5 гантиг авна. Алдсан ч юу ч хасагдахгүй.
            </p>
          )}
        </div>
      </Card>

      {shop && (
        <Modal title="Гантиг авах" onClose={() => setShop(false)}>
          <Notice tone="info">Загвар хувилбар: төлбөр холбогдоогүй тул гантиг шууд нэмэгдэнэ.</Notice>
          <div className="grid grid-cols-3 gap-2">
            {PACKS.map((n) => (
              <Button
                key={n}
                onClick={() => {
                  updateWallet({ ...wallet, gantig: wallet.gantig + n });
                  setShop(false);
                }}
              >
                {n} гантиг
              </Button>
            ))}
          </div>
          <p className="text-xs text-foreground/60">
            Гантиг авах нь заавал биш: шаариг үргэлж үнэгүй. Гантиг бол зөвхөн тоглоомын оноо бөгөөд мөнгө, бараагаар солих, бусдад шилжүүлэх
            боломжгүй.
          </p>
        </Modal>
      )}
    </>
  );
}
