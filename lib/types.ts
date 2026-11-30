// Row shapes mirror the `pinball` schema (snake_case) so no mapping layer is needed.

export type Multiplier = number;
export type StopLimitUnit = "marbles" | "mnt";
export type TransactionType = "buy" | "deposit" | "withdraw" | "spend" | "adjust";
export type KellyFractionSetting = 0.25 | 0.5 | 1;
export type BetMode = "protect" | "card";

interface BaseRow {
  id: string;
  user_id?: string;
  created_at?: string;
}

export interface Center extends BaseRow {
  name: string;
}

export interface Machine extends BaseRow {
  center_id: string;
  name: string;
  /** Total holes on this machine. */
  hole_count: number;
  /** Lit holes per multiplier, e.g. {"2": 8}. Missing keys are unknown and get learned from rounds. */
  lit_counts: Record<string, number>;
}

export const DEFAULT_HOLE_COUNT = 12;

export interface Session extends BaseRow {
  machine_id: string;
  started_at: string;
  ended_at: string | null;
  stop_limit: number | null;
  stop_limit_unit: StopLimitUnit | null;
}

export interface Round extends BaseRow {
  session_id: string;
  at: string;
  /** 1-based position within the session; missing on rounds recorded before it was tracked. */
  seq?: number | null;
  multiplier: Multiplier;
  /** 1-based hole numbers that were lit. */
  lit_holes: number[];
  /** 1-based hole number the ball landed in. */
  landed_hole: number;
  bet: number;
  hit: boolean;
}

export interface MarblePackage extends BaseRow {
  name: string;
  marbles: number;
  price_mnt: number;
  active: boolean;
}

export interface MarbleTransaction extends BaseRow {
  center_id: string;
  session_id: string | null;
  at: string;
  type: TransactionType;
  /** Always positive, except `adjust` which is signed. */
  marbles: number;
  amount_mnt: number | null;
  package_id: string | null;
  note: string | null;
}

export interface LitPattern extends BaseRow {
  machine_id: string;
  multiplier: Multiplier;
  holes: number[];
}

export interface Settings extends BaseRow {
  min_bet: number;
  /** 0 = unlimited. */
  max_bet: number;
  kelly_fraction: KellyFractionSetting;
  /** A single hit paying at least this many marbles earns a card. */
  card_threshold: number;
  /** protect = Kelly sizing; card = smallest stake that reaches a card. */
  bet_mode: BetMode;
  /** What one card's prize is worth in ₮; null until entered. */
  card_value_mnt: number | null;
}

export const DEFAULT_SETTINGS: Omit<Settings, "id"> = {
  min_bet: 5,
  max_bet: 0,
  kelly_fraction: 0.25,
  card_threshold: 50,
  bet_mode: "protect",
  card_value_mnt: null,
};

export const MULTIPLIERS: readonly Multiplier[] = [2, 4, 6, 8, 10];
