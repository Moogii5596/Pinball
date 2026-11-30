import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { applyOps, Outbox } from "./outbox";
import { emptyTables, type Repository, type Tables, type WriteOp } from "./repository";
import type { Round } from "../types";

let n = 0;
const round = (id: string, bet = 5): Round => ({
  id, session_id: "s1", at: "2026-06-15T04:00:00.000Z", multiplier: 2, lit_holes: [1], landed_hole: 1, bet, hit: true,
});

/** In-memory server that upserts by id, with a switch to simulate lost connectivity. */
function fakeServer() {
  const tables: Tables = emptyTables();
  const state = { online: true, calls: 0, failAfterWrite: false };
  const repo: Repository = {
    async loadAll() {
      return tables;
    },
    async upsert(table, rows) {
      state.calls++;
      if (!state.online) throw new Error("offline");
      const ids = new Set(rows.map((r) => r.id));
      (tables[table] as { id: string }[]) = [...(tables[table] as { id: string }[]).filter((r) => !ids.has(r.id)), ...rows];
      if (state.failAfterWrite) throw new Error("timeout after write");
    },
    async remove(table, ids) {
      if (!state.online) throw new Error("offline");
      (tables[table] as { id: string }[]) = (tables[table] as { id: string }[]).filter((r) => !ids.includes(r.id));
    },
    async clearAll() {
      if (!state.online) throw new Error("offline");
      Object.assign(tables, emptyTables());
    },
  };
  return { tables, state, repo };
}

const box = (repo: Repository, user = "u1") => new Outbox(user, repo, `test-outbox-${++n}`);

describe("outbox", () => {
  it("keeps rounds recorded offline and syncs them once, without duplicates", async () => {
    const server = fakeServer();
    const outbox = box(server.repo);
    server.state.online = false;
    await outbox.add([{ kind: "upsert", table: "rounds", rows: [round("a")] }]);
    await outbox.add([{ kind: "upsert", table: "rounds", rows: [round("b")] }]);
    expect(await outbox.flush()).toEqual({ pending: 2, error: "offline" });
    expect(server.tables.rounds).toHaveLength(0);

    server.state.online = true;
    expect(await outbox.flush()).toEqual({ pending: 0, error: null });
    expect(await outbox.flush()).toEqual({ pending: 0, error: null });
    expect(server.tables.rounds.map((r) => r.id).sort()).toEqual(["a", "b"]);
  });

  it("does not duplicate when the server saved a write but the reply was lost", async () => {
    const server = fakeServer();
    const outbox = box(server.repo);
    await outbox.add([{ kind: "upsert", table: "rounds", rows: [round("a")] }]);
    server.state.failAfterWrite = true;
    expect((await outbox.flush()).pending).toBe(1);
    expect(server.tables.rounds).toHaveLength(1);
    server.state.failAfterWrite = false;
    expect((await outbox.flush()).pending).toBe(0);
    expect(server.tables.rounds).toHaveLength(1);
  });

  it("survives a restart and keeps order", async () => {
    const server = fakeServer();
    const name = `test-outbox-${++n}`;
    const first = new Outbox("u1", server.repo, name);
    server.state.online = false;
    await first.add([
      { kind: "upsert", table: "rounds", rows: [round("a", 5)] },
      { kind: "upsert", table: "rounds", rows: [round("a", 9)] },
      { kind: "remove", table: "rounds", ids: ["zzz"] },
    ]);
    first.close();
    const second = new Outbox("u1", server.repo, name);
    expect(await second.pendingCount()).toBe(3);
    server.state.online = true;
    await second.flush();
    expect(server.tables.rounds).toEqual([round("a", 9)]);
  });

  it("separates users and keeps the offline snapshot in step", async () => {
    const server = fakeServer();
    const name = `test-outbox-${++n}`;
    const mine = new Outbox("u1", server.repo, name);
    const theirs = new Outbox("u2", server.repo, name);
    await mine.writeCache(emptyTables());
    await mine.add([{ kind: "upsert", table: "rounds", rows: [round("a")] }]);
    expect(await theirs.pendingCount()).toBe(0);
    await mine.flush();
    expect((await mine.readCache())?.rounds).toHaveLength(1);
    expect(await theirs.readCache()).toBeNull();
  });

  it("replays queued writes over a snapshot", () => {
    const ops: WriteOp[] = [
      { kind: "upsert", table: "rounds", rows: [round("a"), round("b")] },
      { kind: "remove", table: "rounds", ids: ["a"] },
      { kind: "upsert", table: "rounds", rows: [round("b", 7)] },
    ];
    expect(applyOps(emptyTables(), ops).rounds).toEqual([round("b", 7)]);
    expect(applyOps(applyOps(emptyTables(), ops), [{ kind: "clear" }]).rounds).toEqual([]);
  });
});
