import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  emptyTables,
  TABLE_ORDER,
  type AuthApi,
  type AuthUser,
  type Repository,
  type RowOf,
  type TableName,
} from "./repository";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

type Client = SupabaseClient<any, "pinball", "pinball">; // eslint-disable-line @typescript-eslint/no-explicit-any

let client: Client | null = null;
function db(): Client {
  if (!client) {
    if (!url || !key) throw new Error("Supabase-ийн тохиргоо (env) алга байна.");
    client = createClient(url, key, { db: { schema: "pinball" } });
  }
  return client;
}

const PAGE = 1000;
const CHUNK = 200;

async function fetchAll<K extends TableName>(table: K): Promise<RowOf<K>[]> {
  const out: RowOf<K>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db()
      .from(table)
      .select("*")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as RowOf<K>[]));
    if (!data || data.length < PAGE) return out;
  }
}

export const supabaseRepository: Repository = {
  async loadAll() {
    const tables = emptyTables();
    await Promise.all(
      TABLE_ORDER.map(async (t) => {
        (tables[t] as RowOf<typeof t>[]) = await fetchAll(t);
      }),
    );
    return tables;
  },
  async upsert(table, rows) {
    for (let i = 0; i < rows.length; i += CHUNK) {
      // user_id and created_at are filled in by the database.
      const payload = rows.slice(i, i + CHUNK).map((r) => {
        const copy: Record<string, unknown> = { ...r };
        delete copy.user_id;
        delete copy.created_at;
        return copy;
      });
      const { error } = await db().from(table).upsert(payload, { onConflict: "id" });
      if (error) throw new Error(error.message);
    }
  },
  async remove(table, ids) {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const { error } = await db().from(table).delete().in("id", ids.slice(i, i + CHUNK));
      if (error) throw new Error(error.message);
    }
  },
  async clearAll() {
    // RLS limits every delete to the signed-in user's own rows.
    for (const table of [...TABLE_ORDER].reverse()) {
      const { error } = await db().from(table).delete().not("id", "is", null);
      if (error) throw new Error(error.message);
    }
  },
};

const toUser = (u: { id: string; email?: string } | null | undefined): AuthUser | null =>
  u ? { id: u.id, email: u.email ?? "" } : null;

export const supabaseAuth: AuthApi = {
  async getUser() {
    const { data } = await db().auth.getSession();
    return toUser(data.session?.user);
  },
  async signIn(email, password) {
    const { error } = await db().auth.signInWithPassword({ email, password });
    if (!error) return null;
    return error.message === "Invalid login credentials"
      ? "Имэйл эсвэл нууц үг буруу байна."
      : `Нэвтэрч чадсангүй: ${error.message}`;
  },
  async signOut() {
    await db().auth.signOut();
  },
  onChange(cb) {
    const { data } = db().auth.onAuthStateChange((_event, session) => cb(toUser(session?.user)));
    return () => data.subscription.unsubscribe();
  },
};
