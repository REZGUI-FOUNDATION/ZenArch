// After a restart the page comes back by itself (P6-133, P6-136): ZenArch answers the click, closes, and starts again on the
// same port with the same sign-in. This waits for it. It counts "back" only after the server was seen gone, or after a short
// grace time (a quick restart may fall between two looks). Never throws.
export interface Wait {
  fetchFn?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Give up after this long. */
  maxMs?: number;
  /** A server that never looked gone counts as back after this long. */
  graceMs?: number;
  every?: number;
}

export async function waitBack(o: Wait = {}): Promise<boolean> {
  const f = o.fetchFn ?? fetch;
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const start = now();
  const maxMs = o.maxMs ?? 60_000;
  const grace = o.graceMs ?? 8_000;
  let seenDown = false;
  while (now() - start < maxMs) {
    await sleep(o.every ?? 1000);
    let up = false;
    try { up = (await f("/api/about", { credentials: "same-origin", cache: "no-store" })).ok; } catch { up = false; }
    if (!up) seenDown = true;
    else if (seenDown || now() - start >= grace) return true;
  }
  return false;
}
