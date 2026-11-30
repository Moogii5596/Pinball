import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { emptyTables, PinError, type AuthApi, type AuthUser, type Repository, type Tables } from "./repository";

// The browser never touches tables. It calls pinball.api_* functions, each of which checks the
// shared admin password (the ubzamch admin PIN) on the server before doing anything.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const PIN_KEY = "pinball.admin-pin";
const ADMIN: AuthUser = { id: "admin" };

type Client = SupabaseClient<any, "pinball", "pinball">; // eslint-disable-line @typescript-eslint/no-explicit-any

let client: Client | null = null;
function db(): Client {
  if (!client) {
    if (!url || !key) throw new Error("Supabase-ийн тохиргоо (env) алга байна.");
    client = createClient(url, key, { db: { schema: "pinball" }, auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

const readPin = (): string | null => {
  try {
    return localStorage.getItem(PIN_KEY);
  } catch {
    return null;
  }
};

interface ApiResult {
  ok?: boolean;
  error?: string;
  tables?: Partial<Tables>;
}

async function call(fn: string, pin: string, args: Record<string, unknown> = {}): Promise<ApiResult> {
  const { data, error } = await db().rpc(fn, { p_pin: pin, ...args });
  if (error) throw new Error(error.message);
  const result = (data ?? {}) as ApiResult;
  if (result.error) throw new PinError(result.error);
  return result;
}

function pinOrThrow(): string {
  const pin = readPin();
  if (!pin) throw new PinError("Нэвтрээгүй байна.");
  return pin;
}

const CHUNK = 500;

export const supabaseRepository: Repository = {
  async loadAll() {
    const result = await call("api_load", pinOrThrow());
    return { ...emptyTables(), ...result.tables };
  },
  async upsert(table, rows) {
    for (let i = 0; i < rows.length; i += CHUNK) {
      await call("api_upsert", pinOrThrow(), { p_table: table, p_rows: rows.slice(i, i + CHUNK) });
    }
  },
  async remove(table, ids) {
    await call("api_remove", pinOrThrow(), { p_table: table, p_ids: ids });
  },
  async clearAll() {
    await call("api_clear", pinOrThrow());
  },
};

const listeners = new Set<(u: AuthUser | null) => void>();

export const supabaseAuth: AuthApi = {
  async getUser() {
    return readPin() ? ADMIN : null;
  },
  async signIn(password) {
    if (!password) return "Админ нууц үгээ оруулна уу.";
    try {
      await call("api_check", password);
    } catch (e) {
      if (e instanceof PinError) return e.message;
      const message = e instanceof Error ? e.message : String(e);
      return /schema/i.test(message)
        ? "Датабаазын pinball schema Data API-д нээгдээгүй байна."
        : `Сервертэй холбогдож чадсангүй: ${message}`;
    }
    localStorage.setItem(PIN_KEY, password);
    listeners.forEach((l) => l(ADMIN));
    return null;
  },
  async signOut() {
    localStorage.removeItem(PIN_KEY);
    listeners.forEach((l) => l(null));
  },
  onChange(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
};
