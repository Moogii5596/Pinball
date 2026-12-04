/** Per-device preferences and best scores, kept in localStorage. */

export interface Settings {
  sound: boolean;
  vibrate: boolean;
  /** Minutes of play before a gentle break reminder; 0 = off. */
  reminderMin: number;
}

export const DEFAULTS: Settings = { sound: true, vibrate: true, reminderMin: 30 };
const KEY = "gyalbaa.settings";
const BEST = "gyalbaa.best.";

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // private mode: settings just won't persist
  }
}

export function loadBest(game: string): number {
  try {
    return Number(localStorage.getItem(BEST + game)) || 0;
  } catch {
    return 0;
  }
}

export function saveBest(game: string, score: number): void {
  try {
    localStorage.setItem(BEST + game, String(score));
  } catch {
    // ignore
  }
}
