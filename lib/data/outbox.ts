import Dexie, { type Table } from "dexie";
import { applyDeletions } from "./cascade";
import { emptyTables, opSize, type Repository, type RowOf, type Tables, type WriteOp } from "./repository";

interface OutboxRow {
  seq?: number;
  userId: string;
  op: WriteOp;
}

interface CacheRow {
  userId: string;
  tables: Tables;
}

class OutboxDb extends Dexie {
  ops!: Table<OutboxRow, number>;
  cache!: Table<CacheRow, string>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({ ops: "++seq, userId", cache: "userId" });
  }
}

/** Applies one queued write to an in-memory snapshot. Upserts replace by id, so replays are harmless. */
export function applyOp(tables: Tables, op: WriteOp): Tables {
  if (op.kind === "clear") return emptyTables();
  if (op.kind === "remove") return applyDeletions(tables, [{ table: op.table, ids: op.ids }]);
  const ids = new Set(op.rows.map((r) => r.id));
  const kept = (tables[op.table] as { id: string }[]).filter((r) => !ids.has(r.id));
  return { ...tables, [op.table]: [...kept, ...op.rows] };
}

/** Fills fields that rows saved by an older version of the app do not have. */
export function normalize(tables: Tables): Tables {
  return {
    ...tables,
    machines: tables.machines.map((m) => ({ ...m, hole_count: m.hole_count ?? 12, lit_counts: m.lit_counts ?? {} })),
  };
}

export const applyOps = (tables: Tables, ops: readonly WriteOp[]): Tables => normalize(ops.reduce(applyOp, tables));

export interface FlushResult {
  pending: number;
  error: string | null;
}

/**
 * Durable write queue (IndexedDB). Every write goes here first and is sent to the server in order.
 * A failed write stays queued and is retried; because rows are upserted by id a retry cannot duplicate.
 */
export class Outbox {
  private db: OutboxDb;
  private running: Promise<FlushResult> | null = null;
  private again = false;

  constructor(
    private userId: string,
    private repo: Repository,
    dbName = "pinball-outbox",
  ) {
    this.db = new OutboxDb(dbName);
  }

  async add(ops: WriteOp[]): Promise<void> {
    if (ops.some((o) => o.kind === "clear")) await this.db.ops.where("userId").equals(this.userId).delete();
    await this.db.ops.bulkAdd(ops.map((op) => ({ userId: this.userId, op })));
  }

  private rows(): Promise<OutboxRow[]> {
    return this.db.ops.where("userId").equals(this.userId).sortBy("seq");
  }

  async pendingOps(): Promise<WriteOp[]> {
    return (await this.rows()).map((r) => r.op);
  }

  async pendingCount(): Promise<number> {
    return (await this.rows()).reduce((a, r) => a + opSize(r.op), 0);
  }

  async readCache(): Promise<Tables | null> {
    return (await this.db.cache.get(this.userId))?.tables ?? null;
  }

  async writeCache(tables: Tables): Promise<void> {
    await this.db.cache.put({ userId: this.userId, tables });
  }

  /** Sends queued writes in order. Stops at the first failure and keeps the rest. */
  flush(): Promise<FlushResult> {
    if (this.running) {
      // Something may have been queued after the running pass looked: go round once more.
      this.again = true;
      return this.running;
    }
    const loop = async (): Promise<FlushResult> => {
      let result: FlushResult;
      do {
        this.again = false;
        result = await this.run();
      } while (this.again && result.error === null);
      return result;
    };
    this.running = loop().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<FlushResult> {
    for (;;) {
      const [head] = await this.db.ops.where("userId").equals(this.userId).limit(1).sortBy("seq");
      if (!head || head.seq === undefined) return { pending: 0, error: null };
      const op = head.op;
      try {
        if (op.kind === "upsert") await this.repo.upsert(op.table, op.rows as RowOf<typeof op.table>[]);
        else if (op.kind === "remove") await this.repo.remove(op.table, op.ids);
        else await this.repo.clearAll();
      } catch (e) {
        return { pending: await this.pendingCount(), error: e instanceof Error ? e.message : String(e) };
      }
      await this.db.ops.delete(head.seq);
      // Keep the offline snapshot in step with what the server now has.
      const cached = await this.readCache();
      if (cached) await this.writeCache(applyOp(cached, op));
    }
  }

  close(): void {
    this.db.close();
  }
}
