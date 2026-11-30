import { describe, expect, it } from "vitest";
import {
  averageCost,
  balances,
  canWithdraw,
  formatMnt,
  formatMntOrHint,
  ledger,
  moneySummary,
  monthlySummary,
  NO_PRICE_MESSAGE,
  sessionFlow,
  sessionHand,
  sessionPaidMnt,
  sessionResultMnt,
  validateLedger,
  valueMnt,
} from "./money";
import type { MarbleTransaction, Round, TransactionType } from "./types";

let seq = 0;
const t = (minute: number) => new Date(2026, 5, 15, 12, minute).toISOString();

function tx(
  type: TransactionType,
  marbles: number,
  minute: number,
  opts: Partial<MarbleTransaction> = {},
): MarbleTransaction {
  return {
    id: `tx${++seq}`,
    center_id: "A",
    session_id: "s1",
    at: t(minute),
    type,
    marbles,
    amount_mnt: null,
    package_id: null,
    note: null,
    ...opts,
  };
}

function round(bet: number, multiplier: number, hit: boolean, minute: number, session_id = "s1"): Round {
  return { id: `r${++seq}`, session_id, at: t(minute), multiplier, lit_holes: [1], landed_hole: hit ? 1 : 2, bet, hit };
}

/** hand + stored = bought + play net − spent ± adjustments */
function expectInvariant(txs: MarbleTransaction[], rounds: Round[]) {
  const b = balances(txs, rounds);
  expect(b.hand + b.stored).toBe(b.bought + b.playNet - b.spent + b.adjusted);
}

describe("average cost and valuation", () => {
  it("is the weighted average over all purchases at every centre", () => {
    const txs = [
      tx("buy", 100, 0, { amount_mnt: 15000, center_id: "A" }),
      tx("buy", 300, 1, { amount_mnt: 30000, center_id: "B" }),
    ];
    expect(averageCost(txs)).toBe(112.5);
    expect(valueMnt(40, 112.5)).toBe(4500);
  });

  it("never divides by zero when nothing was bought", () => {
    expect(averageCost([])).toBeNull();
    expect(averageCost([tx("adjust", 50, 0, { session_id: null })])).toBeNull();
    expect(valueMnt(10, null)).toBeNull();
    expect(sessionResultMnt(100, 0, 150, null)).toBeNull();
    expect(moneySummary([], []).totalNetMnt).toBeNull();
    expect(formatMntOrHint(null)).toBe(NO_PRICE_MESSAGE);
  });

  it("formats ₮ with thousands separators", () => {
    expect(formatMnt(1950)).toBe("1,950 ₮");
    expect(formatMnt(1234567.6)).toBe("1,234,568 ₮");
    expect(formatMnt(-2500)).toBe("-2,500 ₮");
  });

  it("session result = (end − start − added) × average cost", () => {
    expect(sessionResultMnt(100, 50, 120, 150)).toBe(-4500);
  });
});

describe("ledger", () => {
  const scenario = () => {
    const txs = [
      tx("buy", 100, 0, { amount_mnt: 15000 }),
      tx("buy", 50, 10, { amount_mnt: 7500 }),
      tx("deposit", 100, 30),
      tx("spend", 35, 30, { note: "шагнал" }),
    ];
    const rounds = [round(5, 2, true, 1), round(10, 4, false, 2), round(5, 10, false, 11), round(5, 2, true, 12)];
    return { txs, rounds };
  };

  it("derives balances from transactions and rounds", () => {
    const { txs, rounds } = scenario();
    // play net: +5 −10 −5 +5 = −5 → 150 − 5 = 145 = 100 deposited + 35 spent + 10 in hand
    expect(sessionHand("s1", txs, rounds)).toBe(10);
    expect(sessionPaidMnt("s1", txs)).toBe(22500);
    expect(balances(txs, rounds)).toMatchObject({ hand: 10, stored: 100, bought: 150, paidMnt: 22500, spent: 35, playNet: -5 });
    expectInvariant(txs, rounds);
  });

  it("holds the invariant after every single event", () => {
    const { txs, rounds } = scenario();
    const more = [...txs, tx("adjust", -3, 40, { session_id: null, note: "тоолж шалгав" }), tx("adjust", 2, 41)];
    for (let i = 0; i <= more.length; i++) {
      for (let j = 0; j <= rounds.length; j++) expectInvariant(more.slice(0, i), rounds.slice(0, j));
    }
  });

  it("splits a session into start, added and end marbles", () => {
    const { txs, rounds } = scenario();
    const flow = sessionFlow({ id: "s1", started_at: t(0) }, txs, rounds);
    expect(flow).toEqual({ start: 100, added: 50, end: 145, net: -5 });
    expect(sessionResultMnt(flow.start, flow.added, flow.end, averageCost(txs))).toBe(-750);
  });

  it("values stored and in-hand marbles against money paid", () => {
    const { txs, rounds } = scenario();
    const m = moneySummary(txs, rounds);
    expect(m.avgCost).toBe(150);
    expect(m.storedValueMnt).toBe(15000);
    expect(m.handValueMnt).toBe(1500);
    expect(m.spentValueMnt).toBe(5250);
    expect(m.totalNetMnt).toBe(15000 + 1500 - 22500);
  });

  it("stores at one centre and withdraws at another", () => {
    const txs = [
      tx("buy", 200, 0, { amount_mnt: 30000, center_id: "A", session_id: "s1" }),
      tx("deposit", 200, 5, { center_id: "A", session_id: "s1" }),
      tx("withdraw", 120, 20, { center_id: "B", session_id: "s2" }),
    ];
    expect(validateLedger(txs)).toEqual([]);
    expect(balances(txs, []).stored).toBe(80);
    expect(sessionHand("s1", txs, [])).toBe(0);
    expect(sessionHand("s2", txs, [])).toBe(120);
    expectInvariant(txs, []);
  });

  it("refuses to withdraw more than is stored", () => {
    const txs = [tx("buy", 50, 0, { amount_mnt: 5000 }), tx("deposit", 50, 1)];
    expect(canWithdraw(50, txs)).toBe(true);
    expect(canWithdraw(51, txs)).toBe(false);
    expect(canWithdraw(0, txs)).toBe(false);
    const bad = [...txs, tx("withdraw", 60, 2, { session_id: "s2" })];
    expect(validateLedger(bad)).toEqual([{ kind: "stored-negative", txId: bad[2].id, storedAfter: -10 }]);
  });

  it("flags malformed rows", () => {
    const a = tx("deposit", 5, 0, { session_id: null });
    const b = tx("buy", 5, 1);
    expect(validateLedger([a, b])).toEqual([
      { kind: "needs-session", txId: a.id },
      { kind: "buy-without-amount", txId: b.id },
    ]);
  });

  it("treats session-less transactions as acting on the stored balance", () => {
    const txs = [
      tx("buy", 100, 0, { amount_mnt: 10000, session_id: null }),
      tx("spend", 30, 1, { session_id: null }),
      tx("adjust", -5, 2, { session_id: null, note: "засвар" }),
    ];
    expect(balances(txs, [])).toMatchObject({ hand: 0, stored: 65 });
    expectInvariant(txs, []);
  });

  it("recomputes balances when a transaction is edited or deleted", () => {
    const { txs, rounds } = scenario();
    const edited = txs.map((x) => (x.type === "deposit" ? { ...x, marbles: 60 } : x));
    expect(balances(edited, rounds)).toMatchObject({ stored: 60, hand: 50 });
    expectInvariant(edited, rounds);
    const deleted = txs.filter((x) => x.type !== "spend");
    expect(balances(deleted, rounds)).toMatchObject({ stored: 100, hand: 45, spent: 0 });
    expectInvariant(deleted, rounds);
    const fewerRounds = rounds.slice(1);
    expect(balances(txs, fewerRounds).hand).toBe(5);
  });

  it("lists running balances in time order", () => {
    const { txs, rounds } = scenario();
    const rows = ledger([...txs].reverse(), rounds);
    expect(rows.map((r) => r.tx.type)).toEqual(["buy", "buy", "spend", "deposit"]);
    expect(rows.map((r) => r.totalAfter)).toEqual([100, 145, 110, 110]);
    expect(rows[3].storedAfter).toBe(100);
  });
});

describe("monthly summary", () => {
  it("groups money paid, sessions and marble net by month", () => {
    const june = new Date(2026, 5, 15, 12).toISOString();
    const july = new Date(2026, 6, 15, 12).toISOString();
    const rows = monthlySummary(
      [
        { id: "s1", started_at: june },
        { id: "s2", started_at: june },
        { id: "s3", started_at: july },
      ],
      [tx("buy", 100, 0, { amount_mnt: 15000, at: june }), tx("buy", 100, 0, { amount_mnt: 12000, at: july })],
      [{ ...round(5, 2, true, 0), at: june }, { ...round(5, 2, false, 0), at: july }],
    );
    expect(rows).toEqual([
      { month: "2026-06", paidMnt: 15000, sessions: 2, netMarbles: 5 },
      { month: "2026-07", paidMnt: 12000, sessions: 1, netMarbles: -5 },
    ]);
  });
});
