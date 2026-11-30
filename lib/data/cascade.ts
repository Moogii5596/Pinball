import type { TableName, Tables } from "./repository";

export interface Deletion {
  table: TableName;
  ids: string[];
}

const ids = (rows: { id: string }[]): string[] => rows.map((r) => r.id);

/** Rows to delete (children first) when sessions are removed. */
export function sessionDeletions(tables: Tables, sessionIds: string[]): Deletion[] {
  const set = new Set(sessionIds);
  return [
    { table: "rounds" as const, ids: ids(tables.rounds.filter((r) => set.has(r.session_id))) },
    {
      table: "marble_transactions" as const,
      ids: ids(tables.marble_transactions.filter((t) => t.session_id !== null && set.has(t.session_id))),
    },
    { table: "sessions" as const, ids: sessionIds },
  ].filter((d) => d.ids.length > 0);
}

export function machineDeletions(tables: Tables, machineIds: string[]): Deletion[] {
  const set = new Set(machineIds);
  return [
    ...sessionDeletions(tables, ids(tables.sessions.filter((s) => set.has(s.machine_id)))),
    { table: "lit_patterns" as const, ids: ids(tables.lit_patterns.filter((p) => set.has(p.machine_id))) },
    { table: "machines" as const, ids: machineIds },
  ].filter((d) => d.ids.length > 0);
}

/** Null when the centre still has ledger rows outside its own sessions (delete is refused). */
export function centerDeletions(tables: Tables, centerId: string): Deletion[] | null {
  const machineIds = ids(tables.machines.filter((m) => m.center_id === centerId));
  const dels = machineDeletions(tables, machineIds);
  const removedTx = new Set(dels.filter((d) => d.table === "marble_transactions").flatMap((d) => d.ids));
  const blocked = tables.marble_transactions.some((t) => t.center_id === centerId && !removedTx.has(t.id));
  if (blocked) return null;
  return [...dels, { table: "centers", ids: [centerId] }];
}

export function applyDeletions(tables: Tables, dels: Deletion[]): Tables {
  const next = { ...tables };
  for (const d of dels) {
    const gone = new Set(d.ids);
    (next[d.table] as { id: string }[]) = (next[d.table] as { id: string }[]).filter((r) => !gone.has(r.id));
  }
  return next;
}
