import { describe, expect, it } from "vitest";
import { driftSummary, multiplierDrift, placeRounds, trendWindows } from "./trend";

let clock = 0;
const mk = (session_id: string, multiplier: number, hit: boolean, seq?: number) => ({
  session_id, multiplier, hit, seq, at: new Date(2026, 5, 15, 12, 0, clock++).toISOString(),
});

/** One session: `earlyHits` of the first `half` rounds hit, `lateHits` of the last `half`. */
function session(id: string, multiplier: number, half: number, earlyHits: number, lateHits: number) {
  return [
    ...Array.from({ length: half }, (_, i) => mk(id, multiplier, i < earlyHits)),
    ...Array.from({ length: half }, (_, i) => mk(id, multiplier, i < lateHits)),
  ];
}

describe("placing rounds in their session", () => {
  it("uses the stored sequence, falling back to time, and splits each session in half", () => {
    const rounds = [mk("a", 2, true, 3), mk("a", 2, false, 1), mk("a", 4, true, 2), mk("b", 2, true), mk("b", 2, false)];
    const placed = placeRounds(rounds);
    const a = placed.filter((p) => p.sessionLength === 3);
    expect(a.map((p) => [p.position, p.hit, p.early])).toEqual([[1, false, true], [2, true, true], [3, true, false]]);
    const b = placed.filter((p) => p.sessionLength === 2);
    expect(b.map((p) => [p.position, p.hit, p.early])).toEqual([[1, true, true], [2, false, false]]);
  });

  it("orders by time when any round in the session lacks a sequence", () => {
    const first = mk("a", 2, true);
    const second = mk("a", 2, false, 1);
    expect(placeRounds([second, first]).map((p) => p.hit)).toEqual([true, false]);
  });
});

describe("windows by round number", () => {
  it("pools sessions and reports the rate expected from the multiplier mix", () => {
    // Rounds 1–10 are all ×2 (hit), rounds 11–20 all ×10 (miss): the drop is entirely the mix.
    const rounds = ["a", "b"].flatMap((id) => [
      ...Array.from({ length: 10 }, () => mk(id, 2, true)),
      ...Array.from({ length: 10 }, () => mk(id, 10, false)),
    ]);
    const w = trendWindows(placeRounds(rounds));
    expect(w).toEqual([
      { from: 1, to: 10, n: 20, hits: 20, rate: 1, expected: 1 },
      { from: 11, to: 20, n: 20, hits: 0, rate: 0, expected: 0 },
    ]);
  });
});

describe("early vs late within a multiplier", () => {
  it("does not mistake a changing multiplier mix for drift", () => {
    // ×2 early (hits 70%), ×10 late (hits 10%), each steady within itself.
    const rounds = ["a", "b", "c", "d"].flatMap((id) => [
      ...Array.from({ length: 20 }, (_, i) => mk(id, 2, i % 10 < 7)),
      ...Array.from({ length: 20 }, (_, i) => mk(id, 10, i % 10 < 1)),
    ]);
    const rows = multiplierDrift(placeRounds(rounds), [2, 10]);
    // every ×2 round is early and every ×10 round is late: nothing to compare within a multiplier
    expect(rows.map((r) => r.verdict)).toEqual(["insufficient", "insufficient"]);
    expect(driftSummary(rows).verdict).toBe("insufficient");
  });

  it("needs 15 rounds in each half", () => {
    const rows = multiplierDrift(placeRounds(session("a", 2, 14, 14, 0)), [2]);
    expect(rows[0]).toMatchObject({ verdict: "insufficient", z: null, early: { n: 14, hits: 14 }, late: { n: 14, hits: 0 } });
    expect(rows[0].diff).toBe(-1);
  });

  it("finds no drift when early and late are alike", () => {
    const rows = multiplierDrift(placeRounds(session("a", 2, 40, 26, 25)), [2]);
    expect(rows[0].verdict).toBe("none");
    const s = driftSummary(rows);
    expect(s).toMatchObject({ verdict: "none", level: "none", multipliersUsed: [2] });
  });

  it("flags a significant drop within the same multiplier", () => {
    // ×2: 30/40 early vs 14/40 late
    const rows = multiplierDrift(placeRounds(session("a", 2, 40, 30, 14)), [2, 4]);
    expect(rows[0].verdict).toBe("late-lower");
    expect(rows[0].z).toBeLessThan(-1.96);
    expect(rows[0].diff).toBeCloseTo(-0.4, 10);
    expect(rows[1].verdict).toBe("insufficient");
    const s = driftSummary(rows);
    expect(s.verdict).toBe("late-lower");
    expect(s.level).toBe("p01");
    expect(s.multipliersUsed).toEqual([2]);
  });

  it("combines multipliers: small consistent drops add up, opposite ones cancel", () => {
    const drop = (m: number, id: string) => session(id, m, 40, 24, 16);
    const consistent = multiplierDrift(placeRounds([...drop(2, "a"), ...drop(4, "b"), ...drop(6, "c")]), [2, 4, 6]);
    expect(consistent.every((r) => r.verdict === "none")).toBe(true); // each alone is not significant
    expect(driftSummary(consistent).verdict).toBe("late-lower"); // together they are
    const opposite = multiplierDrift(placeRounds([...session("a", 2, 40, 24, 16), ...session("b", 4, 40, 16, 24)]), [2, 4]);
    expect(driftSummary(opposite).verdict).toBe("none");
    const rise = multiplierDrift(placeRounds(session("a", 2, 40, 10, 30)), [2]);
    expect(driftSummary(rise).verdict).toBe("late-higher");
  });
});
