import type {
  Center,
  LitPattern,
  Machine,
  MarblePackage,
  MarbleTransaction,
  Round,
  Session,
  Settings,
} from "../types";

export interface Tables {
  centers: Center[];
  machines: Machine[];
  sessions: Session[];
  rounds: Round[];
  marble_packages: MarblePackage[];
  marble_transactions: MarbleTransaction[];
  lit_patterns: LitPattern[];
  settings: Settings[];
}

export type TableName = keyof Tables;
export type RowOf<K extends TableName> = Tables[K][number];

/** Parents first: safe order for inserts. Reverse it for deletes. */
export const TABLE_ORDER: readonly TableName[] = [
  "centers",
  "machines",
  "sessions",
  "marble_packages",
  "rounds",
  "marble_transactions",
  "lit_patterns",
  "settings",
];

export const emptyTables = (): Tables => ({
  centers: [],
  machines: [],
  sessions: [],
  rounds: [],
  marble_packages: [],
  marble_transactions: [],
  lit_patterns: [],
  settings: [],
});

/** The UI talks to this interface only, never to Supabase directly. */
export interface Repository {
  loadAll(): Promise<Tables>;
  upsert<K extends TableName>(table: K, rows: RowOf<K>[]): Promise<void>;
  remove(table: TableName, ids: string[]): Promise<void>;
  /** Deletes every pinball row. */
  clearAll(): Promise<void>;
}

export interface AuthUser {
  id: string;
}

/** The server refused the admin password (wrong, changed, or temporarily locked). */
export class PinError extends Error {}

/** Sign-in is a single shared admin password; there are no per-person accounts. */
export interface AuthApi {
  getUser(): Promise<AuthUser | null>;
  /** Resolves to an error message, or null on success. */
  signIn(password: string): Promise<string | null>;
  signOut(): Promise<void>;
  onChange(cb: (user: AuthUser | null) => void): () => void;
}

export type WriteOp =
  | { kind: "upsert"; table: TableName; rows: { id: string }[] }
  | { kind: "remove"; table: TableName; ids: string[] }
  | { kind: "clear" };

export const opSize = (op: WriteOp): number =>
  op.kind === "upsert" ? op.rows.length : op.kind === "remove" ? op.ids.length : 1;
