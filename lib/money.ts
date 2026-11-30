import { roundNet } from "./stats";
import type { MarbleTransaction, Round, Session } from "./types";

/**
 * Ledger rules
 * - A transaction with a session acts on that session's marbles in hand.
 * - A transaction without a session acts on the stored balance
 *   (e.g. buying marbles and leaving them at the centre, or spending stored marbles on a prize).
 * - `deposit` moves marbles hand → stored, `withdraw` moves stored → hand; both need a session.
 * - The stored balance is one number for all centres; center_id only records where it happened.
 */

type Tx = Pick<MarbleTransaction, "id" | "type" | "marbles" | "amount_mnt" | "session_id" | "at">;
type Rd = Pick<Round, "session_id" | "multiplier" | "bet" | "hit" | "at">;

export const NO_PRICE_MESSAGE = "Багцын үнээ тохируулна уу";

export interface Delta {
  hand: number;
  stored: number;
}

/** Effect of one transaction on the in-hand and stored balances. */
export function txDelta(tx: Pick<Tx, "type" | "marbles" | "session_id">): Delta {
  const inSession = tx.session_id !== null;
  const m = tx.marbles;
  switch (tx.type) {
    case "buy":
      return inSession ? { hand: m, stored: 0 } : { hand: 0, stored: m };
    case "deposit":
      return { hand: -m, stored: m };
    case "withdraw":
      return { hand: m, stored: -m };
    case "spend":
      return inSession ? { hand: -m, stored: 0 } : { hand: 0, stored: -m };
    case "adjust":
      return inSession ? { hand: m, stored: 0 } : { hand: 0, stored: m };
  }
}

export interface Balances {
  /** Marbles in hand across all sessions (non-zero only while a session is active). */
  hand: number;
  /** Stored marbles, valid at every centre. */
  stored: number;
  bought: number;
  paidMnt: number;
  spent: number;
  adjusted: number;
  /** Net marbles won or lost at the machine. */
  playNet: number;
}

export function balances(txs: readonly Tx[], rounds: readonly Rd[]): Balances {
  const b: Balances = { hand: 0, stored: 0, bought: 0, paidMnt: 0, spent: 0, adjusted: 0, playNet: 0 };
  for (const tx of txs) {
    const d = txDelta(tx);
    b.hand += d.hand;
    b.stored += d.stored;
    if (tx.type === "buy") {
      b.bought += tx.marbles;
      b.paidMnt += tx.amount_mnt ?? 0;
    } else if (tx.type === "spend") b.spent += tx.marbles;
    else if (tx.type === "adjust") b.adjusted += tx.marbles;
  }
  for (const r of rounds) b.playNet += roundNet(r);
  b.hand += b.playNet;
  return b;
}

/** Marbles in hand for one session. */
export function sessionHand(sessionId: string, txs: readonly Tx[], rounds: readonly Rd[]): number {
  let hand = 0;
  for (const tx of txs) if (tx.session_id === sessionId) hand += txDelta(tx).hand;
  for (const r of rounds) if (r.session_id === sessionId) hand += roundNet(r);
  return hand;
}

/** Money paid for marbles during one session. */
export function sessionPaidMnt(sessionId: string, txs: readonly Tx[]): number {
  let paid = 0;
  for (const tx of txs) {
    if (tx.session_id === sessionId && tx.type === "buy") paid += tx.amount_mnt ?? 0;
  }
  return paid;
}

/** Weighted average cost of one marble over every purchase; null when nothing was bought. */
export function averageCost(txs: readonly Pick<Tx, "type" | "marbles" | "amount_mnt">[]): number | null {
  let paid = 0;
  let bought = 0;
  for (const tx of txs) {
    if (tx.type === "buy") {
      paid += tx.amount_mnt ?? 0;
      bought += tx.marbles;
    }
  }
  return bought > 0 ? paid / bought : null;
}

export function valueMnt(marbles: number, avgCost: number | null): number | null {
  return avgCost === null ? null : marbles * avgCost;
}

/** (ended − started − added mid-session) marbles × average cost. */
export function sessionResultMnt(
  startMarbles: number,
  addedMarbles: number,
  endMarbles: number,
  avgCost: number | null,
): number | null {
  return valueMnt(endMarbles - startMarbles - addedMarbles, avgCost);
}

export interface SessionFlow {
  /** Marbles brought in by the first top-up (buy and/or withdraw at the start). */
  start: number;
  /** Marbles added later during the session. */
  added: number;
  /** Marbles left at the end: deposited + spent, or still in hand if active. */
  end: number;
  /** end − start − added. Equals the play net plus in-session adjustments. */
  net: number;
}

export function sessionFlow(
  session: Pick<Session, "id" | "started_at">,
  txs: readonly Tx[],
  rounds: readonly Rd[],
): SessionFlow {
  const mine = txs.filter((t) => t.session_id === session.id);
  const firstRoundAt = rounds
    .filter((r) => r.session_id === session.id)
    .reduce<string | null>((min, r) => (min === null || r.at < min ? r.at : min), null);
  let start = 0;
  let added = 0;
  let out = 0;
  for (const tx of mine) {
    if (tx.type === "buy" || tx.type === "withdraw") {
      if (firstRoundAt === null || tx.at <= firstRoundAt) start += tx.marbles;
      else added += tx.marbles;
    } else if (tx.type === "deposit" || tx.type === "spend") out += tx.marbles;
  }
  const end = out + sessionHand(session.id, txs, rounds);
  return { start, added, end, net: end - start - added };
}

export interface MoneySummary {
  paidMnt: number;
  bought: number;
  avgCost: number | null;
  stored: number;
  storedValueMnt: number | null;
  hand: number;
  handValueMnt: number | null;
  spent: number;
  spentValueMnt: number | null;
  /** (stored + in-hand value) − total paid. */
  totalNetMnt: number | null;
}

export function moneySummary(txs: readonly Tx[], rounds: readonly Rd[]): MoneySummary {
  const b = balances(txs, rounds);
  const avgCost = averageCost(txs);
  const storedValueMnt = valueMnt(b.stored, avgCost);
  const handValueMnt = valueMnt(b.hand, avgCost);
  return {
    paidMnt: b.paidMnt,
    bought: b.bought,
    avgCost,
    stored: b.stored,
    storedValueMnt,
    hand: b.hand,
    handValueMnt,
    spent: b.spent,
    spentValueMnt: valueMnt(b.spent, avgCost),
    totalNetMnt:
      storedValueMnt === null || handValueMnt === null ? null : storedValueMnt + handValueMnt - b.paidMnt,
  };
}

export interface LedgerRow<T extends Tx> {
  tx: T;
  /** Stored balance right after this transaction. */
  storedAfter: number;
  /** Stored + in-hand marbles right after this transaction. */
  totalAfter: number;
}

const byTime = <T extends { at: string }>(a: T, b: T): number => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);

/** Transactions in time order with running balances. */
export function ledger<T extends Tx>(txs: readonly T[], rounds: readonly Rd[]): LedgerRow<T>[] {
  const sortedTx = [...txs].sort(byTime);
  const sortedRounds = [...rounds].sort(byTime);
  let stored = 0;
  let hand = 0;
  let ri = 0;
  return sortedTx.map((tx) => {
    while (ri < sortedRounds.length && sortedRounds[ri].at <= tx.at) hand += roundNet(sortedRounds[ri++]);
    const d = txDelta(tx);
    stored += d.stored;
    hand += d.hand;
    return { tx, storedAfter: stored, totalAfter: stored + hand };
  });
}

export type LedgerIssue =
  | { kind: "stored-negative"; txId: string; storedAfter: number }
  | { kind: "needs-session"; txId: string }
  | { kind: "buy-without-amount"; txId: string };

/** Checks that the ledger never takes out more than is stored and that rows are well formed. */
export function validateLedger(txs: readonly Tx[]): LedgerIssue[] {
  const issues: LedgerIssue[] = [];
  let stored = 0;
  for (const tx of [...txs].sort(byTime)) {
    if ((tx.type === "deposit" || tx.type === "withdraw") && tx.session_id === null) {
      issues.push({ kind: "needs-session", txId: tx.id });
    }
    if (tx.type === "buy" && tx.amount_mnt === null) issues.push({ kind: "buy-without-amount", txId: tx.id });
    stored += txDelta(tx).stored;
    if (stored < 0) issues.push({ kind: "stored-negative", txId: tx.id, storedAfter: stored });
  }
  return issues;
}

/** True when `marbles` can be taken from the stored balance. */
export function canWithdraw(marbles: number, txs: readonly Tx[]): boolean {
  const stored = txs.reduce((acc, tx) => acc + txDelta(tx).stored, 0);
  return marbles > 0 && marbles <= stored;
}

export interface MonthRow {
  /** YYYY-MM in local time. */
  month: string;
  paidMnt: number;
  sessions: number;
  netMarbles: number;
}

export function monthKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthlySummary(
  sessions: readonly Pick<Session, "id" | "started_at">[],
  txs: readonly Tx[],
  rounds: readonly Rd[],
): MonthRow[] {
  const rows = new Map<string, MonthRow>();
  const row = (month: string): MonthRow => {
    let r = rows.get(month);
    if (!r) rows.set(month, (r = { month, paidMnt: 0, sessions: 0, netMarbles: 0 }));
    return r;
  };
  for (const s of sessions) row(monthKey(s.started_at)).sessions += 1;
  for (const tx of txs) if (tx.type === "buy") row(monthKey(tx.at)).paidMnt += tx.amount_mnt ?? 0;
  for (const r of rounds) row(monthKey(r.at)).netMarbles += roundNet(r);
  return [...rows.values()].sort((a, b) => (a.month < b.month ? -1 : 1));
}

const mntFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** "1,950 ₮" with thousands separators. */
export function formatMnt(amount: number): string {
  return `${mntFormat.format(Math.round(amount))} ₮`;
}

export function formatMntOrHint(amount: number | null): string {
  return amount === null ? NO_PRICE_MESSAGE : formatMnt(amount);
}
