import { describe, expect, it } from "vitest";
import { makeBackup, parseBackup } from "./backup";
import { applyDeletions, centerDeletions, sessionDeletions } from "./cascade";
import { emptyTables, type Tables } from "./repository";
import { toCsv } from "../format";

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = "2026-06-15T04:00:00.000Z";

function sample(): Tables {
  return {
    ...emptyTables(),
    centers: [{ id: u(1), name: "Төв салбар" }],
    machines: [{ id: u(2), center_id: u(1), name: "№3", hole_count: 12, lit_counts: { "2": 8 } }],
    sessions: [{ id: u(3), machine_id: u(2), started_at: at, ended_at: null, stop_limit: null, stop_limit_unit: null }],
    rounds: [{ id: u(4), session_id: u(3), at, multiplier: 2, lit_holes: [1, 2], landed_hole: 1, bet: 5, hit: true }],
    marble_transactions: [
      { id: u(5), center_id: u(1), session_id: u(3), at, type: "buy", marbles: 100, amount_mnt: 15000, package_id: null, note: null },
    ],
  };
}

describe("backup", () => {
  it("round-trips and drops user_id", () => {
    const tables = sample();
    tables.centers[0].user_id = "someone-else";
    const r = parseBackup(JSON.stringify(makeBackup(tables)));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.tables.rounds).toEqual(tables.rounds);
      expect(r.tables.centers[0].user_id).toBeUndefined();
    }
  });

  it("reads older backups without a per-machine layout", () => {
    const old = JSON.parse(JSON.stringify(makeBackup(sample())));
    delete old.tables.machines[0].hole_count;
    delete old.tables.machines[0].lit_counts;
    old.tables.settings = [{ id: u(9), min_bet: 5, max_bet: 0, kelly_fraction: 0.25, hole_count: 12, lit_counts: { "2": 8 } }];
    const r = parseBackup(JSON.stringify(old));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.tables.machines[0]).toMatchObject({ hole_count: 12, lit_counts: {} });
      expect(r.tables.settings[0]).toEqual({
        id: u(9), min_bet: 5, max_bet: 0, kelly_fraction: 0.25, card_threshold: 50, bet_mode: "protect", card_value_mnt: null,
      });
    }
  });

  it("rejects bad JSON, wrong shapes and broken references", () => {
    expect(parseBackup("{").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: "x" })).ok).toBe(false);
    const bad = sample();
    bad.rounds[0].bet = -1;
    expect(parseBackup(JSON.stringify(makeBackup(bad))).ok).toBe(false);
    const orphan = sample();
    orphan.rounds[0].session_id = u(99);
    expect(parseBackup(JSON.stringify(makeBackup(orphan))).ok).toBe(false);
  });
});

describe("cascade deletes", () => {
  it("removes a session with its rounds and transactions", () => {
    const t = sample();
    const next = applyDeletions(t, sessionDeletions(t, [u(3)]));
    expect(next.sessions).toEqual([]);
    expect(next.rounds).toEqual([]);
    expect(next.marble_transactions).toEqual([]);
    expect(next.machines).toHaveLength(1);
  });

  it("refuses to delete a centre that still has ledger rows elsewhere", () => {
    const t = sample();
    expect(centerDeletions(t, u(1))).not.toBeNull();
    t.marble_transactions.push({
      id: u(6), center_id: u(1), session_id: null, at, type: "spend", marbles: 5, amount_mnt: null, package_id: null, note: null,
    });
    expect(centerDeletions(t, u(1))).toBeNull();
  });
});

describe("csv", () => {
  it("starts with a BOM and escapes cells", () => {
    const csv = toCsv(["нэр", "тоо"], [['a,"b"', 5], [null, true]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"a,""b""",5\r\n,true\r\n');
  });
});
