"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Card, Field, Modal, Notice, NumberInput, Segmented, Stat } from "@/components/ui";
import { fmtInt } from "@/lib/format";
import { AIM_MAX, AIM_MIN, type Ball, BOARD, dropBall, holeCenterX, mulberry32, PINS, type Rng, SLOT_W, STEP, step } from "@/lib/game/physics";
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
} from "@/lib/game/rules";

type Mode = "free" | "stake";
type Sim = { phase: "aim" | "fall" | "rest"; t: number; ball: Ball | null; rng: Rng; landed: number | null };

/** Seconds the aim marker takes to cross the board once. */
const SWEEP = 1.3;
/** Seconds the landed ball stays on show before the next shot. */
const REST = 1.2;
/** Demo packs: no payment is wired up in this prototype. */
const PACKS = [50, 200, 500] as const;

const INK = "#17203a";
const DUCK = "#ffcf33";
const LED = "#d9261c";

const seed = () => Math.floor(Math.random() * 2 ** 32);

function aimX(t: number): number {
  const p = (t / SWEEP) % 2;
  return AIM_MIN + (AIM_MAX - AIM_MIN) * (p < 1 ? p : 2 - p);
}

function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = DUCK;
  ctx.beginPath();
  ctx.arc(x, y, BOARD.ballR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.arc(x - 2, y - 2, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function draw(ctx: CanvasRenderingContext2D, sim: Sim, round: Round, label: (hole: number) => string) {
  const { width, height, slotTop, holeCount } = BOARD;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let hole = 1; hole <= holeCount; hole++) {
    const x = (hole - 1) * SLOT_W;
    const lit = round.lit.includes(hole);
    const landed = sim.landed === hole;
    if (lit) {
      ctx.shadowColor = LED;
      ctx.shadowBlur = 10;
      ctx.fillStyle = LED;
      ctx.fillRect(x + 2, slotTop + 2, SLOT_W - 4, height - slotTop - 4);
      ctx.shadowBlur = 0;
    } else if (landed) {
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fillRect(x + 2, slotTop + 2, SLOT_W - 4, height - slotTop - 4);
    }
    ctx.fillStyle = lit ? "#ffffff" : "rgba(232,241,250,0.45)";
    ctx.font = `${lit ? "bold 12px" : "10px"} system-ui, sans-serif`;
    ctx.fillText(lit ? label(hole) : String(hole), x + SLOT_W / 2, height - 14);
  }
  ctx.fillStyle = "rgba(232,241,250,0.5)";
  for (let i = 1; i < holeCount; i++) ctx.fillRect(i * SLOT_W - 1, slotTop, 2, height - slotTop);

  ctx.fillStyle = "#e8f1fa";
  for (const pin of PINS) {
    ctx.beginPath();
    ctx.arc(pin.x, pin.y, BOARD.pinR, 0, Math.PI * 2);
    ctx.fill();
  }

  if (sim.phase === "aim") {
    const x = aimX(sim.t);
    ctx.strokeStyle = "rgba(255,207,51,0.35)";
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(x, BOARD.dropY + BOARD.ballR + 4);
    ctx.lineTo(x, 80);
    ctx.stroke();
    ctx.setLineDash([]);
    drawBall(ctx, x, BOARD.dropY);
  } else if (sim.phase === "fall" && sim.ball) {
    drawBall(ctx, sim.ball.x, sim.ball.y);
  } else if (sim.landed !== null) {
    drawBall(ctx, holeCenterX(sim.landed), slotTop + 16);
  }
}

export function MarbleGame() {
  const [wallet, setWallet] = useState(loadWallet);
  const [mode, setMode] = useState<Mode>("free");
  const [multiplier, setMultiplier] = useState<GameMultiplier>(2);
  const [stakeText, setStakeText] = useState("1");
  const [round, setRound] = useState<Round>(() => newRound(null, Math.random));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ hit: boolean; text: string } | null>(null);
  const [shop, setShop] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sim = useRef<Sim>({ phase: "aim", t: 0, ball: null, rng: Math.random, landed: null });

  const staked = mode === "stake";
  const stake = staked ? Number(stakeText || "0") : 0;
  const error = staked ? stakeError(stake, wallet.gantig) : null;
  const activeMultiplier = staked ? multiplier : null;

  function updateWallet(next: typeof wallet) {
    setWallet(next);
    saveWallet(next);
  }

  function reroll(nextMode: Mode, nextMultiplier: GameMultiplier) {
    setRound(newRound(nextMode === "stake" ? nextMultiplier : null, Math.random));
  }

  function shoot() {
    const s = sim.current;
    if (s.phase !== "aim" || error) return;
    s.rng = mulberry32(seed());
    s.ball = dropBall(aimX(s.t), s.rng);
    s.phase = "fall";
    setBusy(true);
    setResult(null);
  }

  function land(hole: number) {
    const outcome = settle(round, activeMultiplier, stake, hole);
    updateWallet(applyOutcome(wallet, outcome));
    const text = !staked
      ? outcome.hit
        ? `Оносон! +${outcome.delta} гантиг`
        : "Оносонгүй. Шаариг үнэгүй, дахин цохиорой."
      : outcome.hit
        ? `Оносон! ×${multiplier} → +${fmtInt(outcome.delta)} гантиг`
        : `Алдсан −${fmtInt(stake)} гантиг`;
    setResult({ hit: outcome.hit, text });
  }

  function next() {
    reroll(mode, multiplier);
    setBusy(false);
  }

  // The animation loop outlives renders, so it reaches the current state through this ref.
  const live = useRef({ round, activeMultiplier, land, next });
  useEffect(() => {
    live.current = { round, activeMultiplier, land, next };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = BOARD.width * dpr;
    canvas.height = BOARD.height * dpr;
    ctx.scale(dpr, dpr);

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const frame = (now: number) => {
      const s = sim.current;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      s.t += dt;
      if (s.phase === "fall" && s.ball) {
        acc += dt;
        while (acc >= STEP) {
          acc -= STEP;
          const hole = step(s.ball, s.rng);
          if (hole !== null) {
            s.phase = "rest";
            s.landed = hole;
            s.t = 0;
            acc = 0;
            live.current.land(hole);
            break;
          }
        }
      } else if (s.phase === "rest" && s.t >= REST) {
        s.phase = "aim";
        s.landed = null;
        s.ball = null;
        s.t = 0;
        live.current.next();
      }
      const { round: r, activeMultiplier: m } = live.current;
      draw(ctx, s, r, (hole) => (m === null ? `+${r.rewards[hole] ?? ""}` : `×${m}`));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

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
        aria-label={`Шаарагтай самбар. Ассан нүх: ${round.lit.join(", ")}`}
        onPointerDown={shoot}
        className="mx-auto touch-manipulation rounded-2xl shadow-sm"
        // Short enough that the board and the shoot button fit on one phone screen.
        style={{ aspectRatio: `${BOARD.width} / ${BOARD.height}`, width: `min(100%, calc(55dvh * ${BOARD.width} / ${BOARD.height}))` }}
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
          <Segmented
            label="Цохилтын төрөл"
            value={mode}
            onChange={(v) => {
              if (busy) return;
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
                  if (busy) return;
                  setMultiplier(v);
                  reroll(mode, v);
                }}
                options={GAME_MULTIPLIERS.map((m) => ({ value: m, label: `×${m}` }))}
              />
              <Field label="Нэмэх гантиг" hint={`${round.lit.length} нүх ассан. Онвол ×${multiplier}, алдвал нэмсэн гантиг хасагдана.`}>
                {(id) => <NumberInput id={id} value={stakeText} onChange={(v) => setStakeText(v.replace("-", ""))} disabled={busy} />}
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
            <p className="text-sm text-foreground/70">Ассан нүхэнд оруулбал дээр нь бичсэн 2–5 гантиг авна. Алдсан ч юу ч хасагдахгүй.</p>
          )}
          <Button variant="primary" onClick={shoot} disabled={busy || error !== null} className="min-h-14 text-lg">
            {busy ? "Шаариг унаж байна…" : "Цохих"}
          </Button>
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
