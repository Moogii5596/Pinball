import { z } from "zod";
import type { Tables } from "./repository";

const id = z.string().uuid();
const iso = z.string().min(10);
const base = { id, user_id: z.string().optional(), created_at: z.string().optional() };
const holes = z.array(z.number().int().min(1)).max(64);

const tablesSchema = z.object({
  centers: z.array(z.object({ ...base, name: z.string().min(1) })),
  machines: z.array(
    z.object({
      ...base,
      center_id: id,
      name: z.string().min(1),
      // Older backups have no per-machine layout.
      hole_count: z.number().int().min(2).max(64).default(12),
      lit_counts: z.record(z.string(), z.number().int().positive()).default({}),
    }),
  ),
  sessions: z.array(
    z.object({
      ...base,
      machine_id: id,
      started_at: iso,
      ended_at: iso.nullable(),
      stop_limit: z.number().nonnegative().nullable(),
      stop_limit_unit: z.enum(["marbles", "mnt"]).nullable(),
    }),
  ),
  rounds: z.array(
    z.object({
      ...base,
      session_id: id,
      at: iso,
      seq: z.number().int().positive().nullable().optional(),
      multiplier: z.number().int().min(2),
      lit_holes: holes,
      landed_hole: z.number().int().min(1),
      bet: z.number().int().positive(),
      hit: z.boolean(),
    }),
  ),
  marble_packages: z.array(
    z.object({
      ...base,
      name: z.string().min(1),
      marbles: z.number().int().positive(),
      price_mnt: z.number().int().nonnegative(),
      active: z.boolean(),
    }),
  ),
  marble_transactions: z.array(
    z.object({
      ...base,
      center_id: id,
      session_id: id.nullable(),
      at: iso,
      type: z.enum(["buy", "deposit", "withdraw", "spend", "adjust"]),
      marbles: z.number().int(),
      amount_mnt: z.number().int().nonnegative().nullable(),
      package_id: id.nullable(),
      note: z.string().nullable(),
    }),
  ),
  lit_patterns: z.array(z.object({ ...base, machine_id: id, multiplier: z.number().int().min(2), holes })),
  settings: z.array(
    z.object({
      ...base,
      min_bet: z.number().int().positive(),
      max_bet: z.number().int().nonnegative(),
      kelly_fraction: z.union([z.literal(0.25), z.literal(0.5), z.literal(1)]),
      card_threshold: z.number().int().positive().default(50),
      bet_mode: z.enum(["protect", "card"]).default("protect"),
      card_value_mnt: z.number().int().nonnegative().nullable().default(null),
    }),
  ),
});

const backupSchema = z.object({
  app: z.literal("pinball-burtgel"),
  version: z.literal(1),
  exported_at: iso,
  tables: tablesSchema,
});

export type Backup = z.infer<typeof backupSchema>;

export function makeBackup(tables: Tables): Backup {
  return { app: "pinball-burtgel", version: 1, exported_at: new Date().toISOString(), tables };
}

export type ParseResult = { ok: true; tables: Tables } | { ok: false; error: string };

/** Validates a backup file and its internal references before anything is written. */
export function parseBackup(text: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "JSON файл уншигдсангүй." };
  }
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: `Нөөц файлын бүтэц буруу: ${first.path.join(".")} (${first.message})` };
  }
  const t = parsed.data.tables;
  const has = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
  const centers = has(t.centers);
  const machines = has(t.machines);
  const sessions = has(t.sessions);
  const broken =
    t.machines.some((m) => !centers.has(m.center_id)) ||
    t.sessions.some((s) => !machines.has(s.machine_id)) ||
    t.rounds.some((r) => !sessions.has(r.session_id)) ||
    t.lit_patterns.some((p) => !machines.has(p.machine_id)) ||
    t.marble_transactions.some(
      (x) => !centers.has(x.center_id) || (x.session_id !== null && !sessions.has(x.session_id)),
    );
  if (broken) return { ok: false, error: "Нөөц файл дотор холбоос тасарсан бичлэг байна." };
  // user_id belongs to whoever restores; never trust the one in the file.
  const strip = <T extends { user_id?: string; created_at?: string }>(rows: T[]): T[] =>
    rows.map((r) => {
      const copy = { ...r };
      delete copy.user_id;
      return copy;
    });
  return {
    ok: true,
    tables: {
      centers: strip(t.centers),
      machines: strip(t.machines),
      sessions: strip(t.sessions),
      rounds: strip(t.rounds),
      marble_packages: strip(t.marble_packages),
      marble_transactions: strip(t.marble_transactions),
      lit_patterns: strip(t.lit_patterns),
      settings: strip(t.settings).slice(0, 1),
    },
  };
}
