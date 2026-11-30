import { emptyTables, type AuthApi, type AuthUser, type Repository, type Tables } from "./repository";

// Browser-only backend for development and tests (NEXT_PUBLIC_DATA_BACKEND=local).
const DATA_KEY = "pinball.local.data";
const USER_KEY = "pinball.local.user";

function read(): Tables {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    return raw ? { ...emptyTables(), ...(JSON.parse(raw) as Partial<Tables>) } : emptyTables();
  } catch {
    return emptyTables();
  }
}

const write = (t: Tables): void => localStorage.setItem(DATA_KEY, JSON.stringify(t));

export const localRepository: Repository = {
  async loadAll() {
    return read();
  },
  async upsert(table, rows) {
    const t = read();
    const ids = new Set(rows.map((r) => r.id));
    const kept = (t[table] as { id: string }[]).filter((r) => !ids.has(r.id));
    (t[table] as { id: string }[]) = [...kept, ...rows];
    write(t);
  },
  async remove(table, ids) {
    const t = read();
    const gone = new Set(ids);
    (t[table] as { id: string }[]) = (t[table] as { id: string }[]).filter((r) => !gone.has(r.id));
    write(t);
  },
  async clearAll() {
    write(emptyTables());
  },
};

const listeners = new Set<(u: AuthUser | null) => void>();

export const localAuth: AuthApi = {
  async getUser() {
    const email = localStorage.getItem(USER_KEY);
    return email ? { id: "local", email } : null;
  },
  async signIn(email, password) {
    if (!email || !password) return "Имэйл, нууц үгээ оруулна уу.";
    localStorage.setItem(USER_KEY, email);
    listeners.forEach((l) => l({ id: "local", email }));
    return null;
  },
  async signOut() {
    localStorage.removeItem(USER_KEY);
    listeners.forEach((l) => l(null));
  },
  onChange(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
};
