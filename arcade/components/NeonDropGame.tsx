"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buzz, Sound } from "@/lib/audio";
import { HEIGHT, POCKET_TOP, POCKETS, WIDTH, type Mode } from "@/lib/neon-drop/board";
import { NeonDrop, ROUND_BALLS, type GameEvent } from "@/lib/neon-drop/game";
import { C, drawFrame, drawStatic, Fx, POCKET_COLOR, type Aim } from "@/lib/neon-drop/render";
import { loadBest, loadSettings, saveBest, saveSettings, type Settings } from "@/lib/settings";

const GAME_ID = "neon-drop";

interface Hud {
  score: number;
  ballsLeft: number;
  jackpots: number;
  best: number;
  finished: boolean;
  newBest: boolean;
}

const freshHud = (mode: Mode): Hud => ({
  score: 0,
  ballsLeft: mode === "calm" ? Infinity : ROUND_BALLS,
  jackpots: 0,
  best: loadBest(GAME_ID),
  finished: false,
  newBest: false,
});

export default function NeonDropGame() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<NeonDrop | null>(null);
  const aimRef = useRef<Aim>({ x: WIDTH / 2, visible: true });
  const [sound] = useState(() => new Sound());
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const settingsRef = useRef(settings);
  const [mode, setMode] = useState<Mode>("arcade");
  const [round, setRound] = useState(0);
  const [hud, setHud] = useState<Hud>(() => freshHud("arcade"));
  const [auto, setAuto] = useState(false);
  const [breakDue, setBreakDue] = useState(false);

  useEffect(() => {
    settingsRef.current = settings;
    sound.setEnabled(settings.sound);
    saveSettings(settings);
  }, [settings, sound]);

  useEffect(() => sound.setCalm(mode === "calm"), [mode, sound]);

  // One table per mode/round: physics, effects, input and the draw loop.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext("2d")!;
    const game = new NeonDrop(mode, (Date.now() ^ (round * 7919)) >>> 0);
    gameRef.current = game;
    const fx = new Fx();
    const calmMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let bg = drawStatic(1);
    let scale = 1;
    let raf = 0;
    let last = performance.now();
    let dragging = false;

    const layout = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const box = wrap.getBoundingClientRect();
      scale = Math.min(box.width / WIDTH, box.height / HEIGHT);
      const cssW = Math.floor(WIDTH * scale);
      const cssH = Math.floor(HEIGHT * scale);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
      bg = drawStatic(scale * dpr);
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(wrap);
    // Pocket labels use the display font: redraw once it has loaded.
    void document.fonts?.ready.then(layout);

    const onEvent = (e: GameEvent) => {
      const vib = settingsRef.current.vibrate;
      switch (e.type) {
        case "drop":
          sound.drop();
          if (vib) buzz(6);
          break;
        case "peg":
          sound.peg(e.x, e.speed);
          if (e.speed > 320) fx.burst(e.x, e.y, C.turq, 2, 90, false);
          break;
        case "knock":
          sound.knock(e.speed);
          break;
        case "gold":
          sound.gold(e.mult);
          fx.text(e.x, e.y - 12, `×${e.mult}`, C.gold, 14);
          fx.burst(e.x, e.y, C.gold, 16, 170, false);
          if (vib) buzz(14);
          break;
        case "land": {
          const color = POCKET_COLOR(POCKETS[e.pocket].mult);
          fx.pocketGlow[e.pocket] = 1;
          fx.text(e.x, POCKET_TOP - 10, `+${e.points}`, color, e.points >= 100 ? 19 : 14);
          fx.burst(e.x, e.y, color, Math.min(36, 5 + Math.round(e.points / 8)), 230);
          sound.land(POCKETS[e.pocket].mult, e.points);
          if (e.jackpot) {
            sound.jackpot();
            if (!calmMotion) {
              fx.shake = 1;
              fx.flash = 1;
            }
            fx.flashColor = C.lacquer;
            fx.text(WIDTH / 2, 300, "ЖЕКПОТ!", C.gold, 30);
            for (let i = 0; i < 5; i++) fx.burst(40 + i * 70, POCKET_TOP, i % 2 ? C.gold : C.lacquer, 20, 340);
            if (vib) buzz([40, 60, 40, 60, 140]);
          } else if (vib) {
            buzz(e.points >= 100 ? [18, 30, 18] : 9);
          }
          break;
        }
        case "tulip":
          sound.gate(e.open);
          break;
        case "end":
          sound.roundEnd();
          break;
      }
    };

    const syncHud = () => {
      const t = game.totals;
      setHud((h) => {
        if (h.score === t.score && h.ballsLeft === t.ballsLeft && h.finished === game.finished) return h;
        let best = h.best;
        let newBest = h.newBest;
        if (game.finished && mode === "arcade" && t.score > best) {
          best = t.score;
          newBest = true;
          saveBest(GAME_ID, best);
        }
        return { ...h, score: t.score, ballsLeft: t.ballsLeft, jackpots: t.jackpots, finished: game.finished, best, newBest };
      });
    };

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const events = game.update(dt);
      for (const e of events) onEvent(e);
      if (events.some((e) => e.type === "drop" || e.type === "land" || e.type === "end")) syncHud();
      fx.update(dt);
      drawFrame(ctx, bg, game, fx, aimRef.current, now / 1000);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const toLogical = (ev: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return ((ev.clientX - r.left) / r.width) * WIDTH;
    };
    const down = (ev: PointerEvent) => {
      sound.unlock();
      dragging = true;
      canvas.setPointerCapture(ev.pointerId);
      aimRef.current = { x: toLogical(ev), visible: true };
    };
    const move = (ev: PointerEvent) => {
      aimRef.current = { x: toLogical(ev), visible: true };
    };
    const up = (ev: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      aimRef.current = { x: toLogical(ev), visible: true };
      game.drop(aimRef.current.x);
    };
    const key = (ev: KeyboardEvent) => {
      const a = aimRef.current;
      if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
        ev.preventDefault();
        aimRef.current = { x: Math.max(0, Math.min(WIDTH, a.x + (ev.key === "ArrowLeft" ? -9 : 9))), visible: true };
      } else if (ev.key === " " || ev.key === "Enter" || ev.key === "ArrowDown") {
        ev.preventDefault();
        sound.unlock();
        game.drop(a.x);
      }
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("keydown", key);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("keydown", key);
    };
  }, [mode, round, sound]);

  // Calm mode can let the balls fall on their own, like rain on a window.
  useEffect(() => {
    if (mode !== "calm" || !auto) return;
    const id = setInterval(() => {
      const a = aimRef.current.x;
      gameRef.current?.drop(a + (Math.random() - 0.5) * 120);
    }, 1300);
    return () => clearInterval(id);
  }, [mode, auto]);

  // A gentle nudge to take a break. Counts only time the page is actually on screen.
  useEffect(() => {
    if (settings.reminderMin <= 0 || breakDue) return;
    let played = 0;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const gap = now - last;
      last = now;
      // A gap over five minutes means the phone slept or the tab was away: that was a break.
      if (document.visibilityState !== "visible" || gap > 5 * 60_000) return;
      played += gap;
      if (played >= settings.reminderMin * 60_000) setBreakDue(true);
    }, 1000);
    return () => clearInterval(id);
  }, [settings.reminderMin, breakDue]);

  const restart = (next: Mode = mode) => {
    sound.unlock();
    setMode(next);
    setHud(freshHud(next));
    setRound((r) => r + 1);
  };

  const dropNow = () => {
    sound.unlock();
    gameRef.current?.drop(aimRef.current.x);
  };

  return (
    <div className="play">
      <header className="play-top">
        <Link href="/" className="back">
          ← Танхим
        </Link>
        <h1>Неон унагаах</h1>
        <button
          type="button"
          className="icon-btn"
          aria-pressed={settings.sound}
          aria-label={settings.sound ? "Дуу унтраах" : "Дуу асаах"}
          onClick={() => {
            sound.unlock();
            setSettings((s) => ({ ...s, sound: !s.sound }));
          }}
        >
          {settings.sound ? "♪" : "∅"}
        </button>
      </header>

      <div className="hud" aria-live="polite">
        <div className="hud-score">
          <span>{mode === "calm" ? "Цуглуулсан" : "Оноо"}</span>
          <strong data-testid="score">{hud.score.toLocaleString("en-US")}</strong>
        </div>
        {mode === "arcade" ? (
          <div className="pips" aria-label={`${hud.ballsLeft} бөмбөг үлдсэн`}>
            {Array.from({ length: ROUND_BALLS }, (_, i) => (
              <i key={i} className={i < hud.ballsLeft ? "on" : ""} />
            ))}
          </div>
        ) : (
          <div className="calm-note">Амрах горим · бөмбөг дуусахгүй</div>
        )}
        <div className="hud-best">
          <span>Шилдэг</span>
          <strong>{hud.best.toLocaleString("en-US")}</strong>
        </div>
      </div>

      <div className="board-wrap" ref={wrapRef}>
        <div className="cabinet">
          <canvas
            ref={canvasRef}
            tabIndex={0}
            className="board"
            aria-label="Тоглоомын самбар. Дээд хэсэгт чирж онилоод, тавьж бөмбөг унагаана. Гараар: сумаар онилж, зайгаар унагаана."
          />
        </div>

        {hud.finished && (
          <div className="overlay" role="dialog" aria-label="Тойрог дууслаа">
            <p className="overlay-kicker">Тойрог дууслаа</p>
            <p className="overlay-score">{hud.score.toLocaleString("en-US")}</p>
            <p className="overlay-sub">
              {hud.newBest ? "Шинэ дээд амжилт!" : `Шилдэг: ${hud.best.toLocaleString("en-US")}`}
              {hud.jackpots > 0 ? ` · Жекпот ×${hud.jackpots}` : ""}
            </p>
            <button type="button" className="btn btn-primary" autoFocus onClick={() => restart()}>
              Дахин тоглох
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => restart("calm")}>
              Амрах горим руу
            </button>
          </div>
        )}

        {breakDue && (
          <div className="overlay overlay-soft" role="dialog" aria-label="Амрах сануулга">
            <p className="overlay-kicker">{settings.reminderMin} минут өнгөрлөө</p>
            <p className="overlay-sub">Нүдээ амрааж, ус уугаад ирэх үү? Тоглоом чинь энд хүлээж байна.</p>
            <button type="button" className="btn btn-primary" autoFocus onClick={() => setBreakDue(false)}>
              Үргэлжлүүлэх
            </button>
          </div>
        )}
      </div>

      <div className="controls">
        <div className="seg" role="group" aria-label="Горим">
          <button type="button" aria-pressed={mode === "arcade"} onClick={() => mode !== "arcade" && restart("arcade")}>
            Тоглолт
          </button>
          <button type="button" aria-pressed={mode === "calm"} onClick={() => mode !== "calm" && restart("calm")}>
            Амрах
          </button>
        </div>
        {mode === "calm" && (
          <button type="button" className="btn btn-ghost" aria-pressed={auto} onClick={() => setAuto((a) => !a)}>
            {auto ? "Бороо: асаалттай" : "Бороо: унтраалттай"}
          </button>
        )}
        <button type="button" className="btn btn-primary drop-btn" onClick={dropNow} disabled={hud.finished}>
          Унагаах
        </button>
      </div>
      <p className="hint">Дээд хэсэгт чирж онилоод, тавихад бөмбөг унана. Ижил цэгээс унагаавал ижил замаар явна (сумаар тэмдэглэгдэнэ). ×20 зөвхөн улаан хаалга нээлттэй үед ордог.</p>
    </div>
  );
}
