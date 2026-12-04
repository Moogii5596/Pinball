/**
 * All sounds are synthesised on the fly with Web Audio: no files to download, and every hit
 * sounds a little different. Pitches come from a pentatonic scale, so any run of pegs is in tune.
 */

const PENTA = [0, 2, 4, 7, 9];

const noteHz = (step: number, base = 392): number => {
  const octave = Math.floor(step / PENTA.length);
  const degree = ((step % PENTA.length) + PENTA.length) % PENTA.length;
  return base * Math.pow(2, octave + PENTA[degree] / 12);
};

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private tone: BiquadFilterNode | null = null;
  private lastPeg = 0;
  enabled = true;
  calm = false;

  /** Browsers only allow audio after a user gesture: call this from one. */
  unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.tone = this.ctx.createBiquadFilter();
      this.tone.type = "lowpass";
      this.master = this.ctx.createGain();
      this.tone.connect(this.master).connect(this.ctx.destination);
      this.applyMood();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
  }

  setCalm(calm: boolean): void {
    this.calm = calm;
    this.applyMood();
  }

  private applyMood(): void {
    if (!this.ctx || !this.master || !this.tone) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.calm ? 0.32 : 0.55, t, 0.1);
    this.tone.frequency.setTargetAtTime(this.calm ? 2600 : 9000, t, 0.1);
  }

  private ready(): AudioContext | null {
    return this.enabled && this.ctx && this.ctx.state === "running" ? this.ctx : null;
  }

  private voice(type: OscillatorType, hz: number, at: number, peak: number, decay: number, glideTo?: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, at);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, at + decay);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    osc.connect(gain).connect(this.tone!);
    osc.start(at);
    osc.stop(at + decay + 0.05);
  }

  private click(at: number, peak: number, hz: number): void {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * 0.012);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    const src = ctx.createBufferSource();
    const band = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    band.type = "bandpass";
    band.frequency.value = hz;
    band.Q.value = 3;
    gain.gain.value = peak;
    src.buffer = buf;
    src.connect(band).connect(gain).connect(this.tone!);
    src.start(at);
  }

  /** Brass peg tink. Left of the table is low, right is high; harder hits are brighter. */
  peg(x: number, speed: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastPeg < 0.022) return;
    this.lastPeg = now;
    const loud = Math.min(1, speed / 420);
    const step = Math.round((x / 360) * 9);
    const hz = noteHz(step, this.calm ? 330 : 523) * (1 + (Math.random() - 0.5) * 0.008);
    this.voice("triangle", hz, now, 0.05 + loud * 0.16, this.calm ? 0.5 : 0.16);
    if (!this.calm) this.click(now, 0.05 + loud * 0.12, 3800);
  }

  /** Dull wooden knock for rails, walls and balls meeting. */
  knock(speed: number): void {
    const ctx = this.ready();
    if (!ctx || speed < 90) return;
    const loud = Math.min(1, speed / 500);
    this.click(ctx.currentTime, 0.06 + loud * 0.1, 900);
  }

  drop(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.click(now, 0.16, 1800);
    this.voice("sine", 180, now, 0.12, 0.09, 120);
  }

  /** A struck bell: two inharmonic partials, the way a real bell rings. */
  gold(mult: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const hz = noteHz(5 + Math.log2(mult) * 2, 523);
    this.voice("sine", hz, now, 0.22, 1.1);
    this.voice("sine", hz * 2.76, now, 0.07, 0.6);
    this.voice("sine", hz * 5.4, now, 0.025, 0.3);
  }

  /** Landing: a soft thud, then a chord that grows with the prize. */
  land(pocketMult: number, points: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.voice("sine", 140, now, 0.22, 0.18, 55);
    const rich = pocketMult >= 2 ? 3 : pocketMult >= 1 ? 2 : 1;
    const root = pocketMult < 1 ? -3 : Math.min(6, Math.round(Math.log2(Math.max(points, 10) / 10)) * 2);
    for (let i = 0; i < rich; i++) {
      this.voice("triangle", noteHz(root + i * 2, this.calm ? 262 : 330), now + 0.04 + i * 0.05, 0.09, this.calm ? 0.9 : 0.45);
    }
  }

  /** The tulip gate: a soft latch click, a little brighter when it opens. */
  gate(open: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.click(now, open ? 0.07 : 0.05, open ? 2600 : 1400);
    if (open) this.voice("sine", noteHz(7, 523), now, 0.035, 0.25);
  }

  jackpot(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 10; i++) {
      this.voice("square", noteHz(i, 392), now + i * 0.07, 0.06, 0.22);
      this.voice("sine", noteHz(i + 5, 392), now + i * 0.07, 0.08, 0.5);
    }
    this.voice("sine", noteHz(10, 392), now + 0.75, 0.18, 1.6);
    this.voice("sine", noteHz(12, 392), now + 0.75, 0.12, 1.6);
  }

  roundEnd(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 2, 4, 5].forEach((s, i) => this.voice("triangle", noteHz(s, 262), now + i * 0.12, 0.12, 0.7));
  }
}

export function buzz(pattern: number | number[]): void {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(pattern);
  } catch {
    // some browsers throw when called without a user gesture
  }
}
