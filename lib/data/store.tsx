"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_SETTINGS, type Settings } from "../types";
import { auth, repository } from "./backend";
import { applyDeletions, type Deletion } from "./cascade";
import { applyOps, Outbox } from "./outbox";
import {
  emptyTables,
  opSize,
  PinError,
  TABLE_ORDER,
  type AuthUser,
  type RowOf,
  type TableName,
  type Tables,
  type WriteOp,
} from "./repository";

export const newId = (): string => crypto.randomUUID();

interface AuthState {
  user: AuthUser | null;
  ready: boolean;
  signIn(password: string): Promise<string | null>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    auth
      .getUser()
      .then((u) => alive && setUser(u))
      .catch(() => undefined)
      .finally(() => alive && setReady(true));
    const off = auth.onChange((u) => setUser((prev) => (prev?.id === u?.id ? prev : u)));
    return () => {
      alive = false;
      off();
    };
  }, []);

  const value = useMemo<AuthState>(
    () => ({ user, ready, signIn: (p) => auth.signIn(p), signOut: () => auth.signOut() }),
    [user, ready],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("AuthProvider is missing");
  return ctx;
}

export interface SyncState {
  /** Records written locally but not yet confirmed by the server. */
  pending: number;
  error: string | null;
}

interface DataState {
  tables: Tables;
  settings: Omit<Settings, "id"> & { id?: string };
  loading: boolean;
  loadError: string | null;
  sync: SyncState;
  reload(): Promise<void>;
  upsert<K extends TableName>(table: K, rows: RowOf<K>[]): void;
  remove(dels: Deletion[]): void;
  saveSettings(patch: Partial<Omit<Settings, "id">>): void;
  restore(tables: Tables): void;
  clearAll(): void;
  retrySync(): void;
}

const DataContext = createContext<DataState | null>(null);

export function DataProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const [tables, setTables] = useState<Tables>(emptyTables);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sync, setSync] = useState<SyncState>({ pending: 0, error: null });
  const outbox = useMemo(() => new Outbox(userId, repository), [userId]);
  // Serialises queue writes so operations reach IndexedDB in the order they were made.
  const chain = useRef<Promise<void>>(Promise.resolve());

  const flush = useCallback(async () => {
    const result = await outbox.flush();
    setSync(result);
    // A refused password must not be retried on a timer: every wrong try counts toward the
    // shared lockout. Queued writes stay on the device and go out after signing in again.
    if (result.error && /PIN буруу/.test(result.error)) void auth.signOut();
  }, [outbox]);

  const enqueue = useCallback(
    (ops: WriteOp[]) => {
      setSync((s) => ({ ...s, pending: s.pending + ops.reduce((a, o) => a + opSize(o), 0) }));
      // Writes are made durable first, independently of the network; sending happens afterwards.
      chain.current = chain.current
        .then(() => outbox.add(ops))
        .catch((e: unknown) => setSync((s) => ({ ...s, error: e instanceof Error ? e.message : String(e) })));
      void chain.current.then(flush);
    },
    [outbox, flush],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    await chain.current;
    try {
      const server = await repository.loadAll();
      await outbox.writeCache(server);
      // Writes that have not reached the server yet stay visible.
      setTables(applyOps(server, await outbox.pendingOps()));
      setLoadError(null);
    } catch (e) {
      // The admin password was changed or is wrong: back to the sign-in screen.
      if (e instanceof PinError && /буруу|Нэвтрээгүй/.test(e.message)) {
        void auth.signOut();
        return;
      }
      const cached = await outbox.readCache().catch(() => null);
      setTables(applyOps(cached ?? emptyTables(), await outbox.pendingOps().catch(() => [])));
      setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
    void flush();
  }, [outbox, flush]);

  useEffect(() => {
    const first = setTimeout(() => void reload(), 0);
    // Unsent writes are retried when the network returns and on a slow timer.
    const retry = () => void flush();
    window.addEventListener("online", retry);
    const timer = setInterval(retry, 15000);
    return () => {
      clearTimeout(first);
      window.removeEventListener("online", retry);
      clearInterval(timer);
    };
  }, [reload, flush]);

  const upsert = useCallback(
    <K extends TableName>(table: K, rows: RowOf<K>[]) => {
      if (rows.length === 0) return;
      setTables((t) => {
        const ids = new Set(rows.map((r) => r.id));
        const kept = (t[table] as RowOf<K>[]).filter((r) => !ids.has(r.id));
        return { ...t, [table]: [...kept, ...rows] };
      });
      enqueue([{ kind: "upsert", table, rows }]);
    },
    [enqueue],
  );

  const remove = useCallback(
    (dels: Deletion[]) => {
      if (dels.length === 0) return;
      setTables((t) => applyDeletions(t, dels));
      enqueue(dels.map((d) => ({ kind: "remove", table: d.table, ids: d.ids })));
    },
    [enqueue],
  );

  const row = tables.settings[0];
  // Rows saved by an older version may lack newer fields.
  const settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...row }), [row]);

  const saveSettings = useCallback(
    (patch: Partial<Omit<Settings, "id">>) => {
      const next: Settings = { ...DEFAULT_SETTINGS, ...row, ...patch, id: row?.id ?? newId() };
      upsert("settings", [next]);
    },
    [row, upsert],
  );

  const restore = useCallback(
    (incoming: Tables) => {
      const ops: WriteOp[] = [];
      setTables((t) => {
        const next = { ...t };
        for (const table of TABLE_ORDER) {
          let rows = incoming[table] as { id: string }[];
          // One settings row per user: keep the id that already exists.
          if (table === "settings" && rows.length > 0 && t.settings[0]) rows = [{ ...rows[0], id: t.settings[0].id }];
          const ids = new Set(rows.map((r) => r.id));
          (next[table] as { id: string }[]) = [...(t[table] as { id: string }[]).filter((r) => !ids.has(r.id)), ...rows];
        }
        return next;
      });
      for (const table of TABLE_ORDER) {
        let rows = incoming[table] as { id: string }[];
        if (table === "settings" && rows.length > 0 && row) rows = [{ ...rows[0], id: row.id }];
        if (rows.length > 0) ops.push({ kind: "upsert", table, rows });
      }
      enqueue(ops);
    },
    [enqueue, row],
  );

  const clearAll = useCallback(() => {
    setTables(emptyTables());
    enqueue([{ kind: "clear" }]);
  }, [enqueue]);

  const value = useMemo<DataState>(
    () => ({
      tables,
      settings,
      loading,
      loadError,
      sync,
      reload,
      upsert,
      remove,
      saveSettings,
      restore,
      clearAll,
      retrySync: () => void flush(),
    }),
    [tables, settings, loading, loadError, sync, reload, upsert, remove, saveSettings, restore, clearAll, flush],
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataState {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error("DataProvider is missing");
  return ctx;
}
