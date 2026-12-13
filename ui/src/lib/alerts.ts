// Alerts for new Needs-you items: the pure decision. The browser side (beep, focus check) is in sound.ts.

export const SOUND_GAP_MS = 10_000;

export interface AlertInput {
  /** Keys that waited at the last look; undefined before the first report arrives. */
  prev: ReadonlySet<string> | undefined;
  /** Keys that wait now (muted ones already removed); undefined while there is no report yet. */
  keys: readonly string[] | undefined;
  notify: boolean;
  sound: boolean;
  /** The tab is hidden or the window is not focused. */
  away: boolean;
  /** When the last beep played (ms), if ever. */
  lastSoundAt: number | undefined;
  now: number;
}

export interface AlertDecision {
  /** Keys that were not waiting before. The first report never counts: nothing is new yet. */
  fresh: string[];
  notify: boolean;
  sound: boolean;
}

/** Alert only for items that just entered Needs you, never for a refresh; at most one beep per 10 s. */
export function decideAlert(a: AlertInput): AlertDecision {
  const fresh = a.prev === undefined || a.keys === undefined ? [] : a.keys.filter((k) => !a.prev?.has(k));
  const any = fresh.length > 0;
  const quiet = a.lastSoundAt !== undefined && a.now - a.lastSoundAt < SOUND_GAP_MS;
  return { fresh, notify: any && a.notify && a.away, sound: any && a.sound && !quiet };
}
