// The usage line under the chat box (P1-045): what the selected session's own status line last said
// (statusline.mjs keeps an allow-listed copy) plus the subscription windows from the situation report.
// Every part is optional: a part the status line did not send is not shown, never guessed.

export interface SessionLine {
  ts: string;
  model?: string;
  effort?: string;
  contextPct?: number;
  contextSize?: number;
  cacheWarm?: boolean;
  /** Epoch seconds. */
  cacheExpiresAt?: number;
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);

/** The line from the chat GET body's `line`, or undefined when it is missing or not one. */
export function parseLine(v: unknown): SessionLine | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const ts = str(o["ts"]);
  if (ts === undefined || Number.isNaN(Date.parse(ts))) return undefined;
  const out: SessionLine = { ts };
  const model = str(o["model"]);
  const effort = str(o["effort"]);
  const pct = num(o["contextPct"]);
  const size = num(o["contextSize"]);
  const exp = num(o["cacheExpiresAt"]);
  if (model !== undefined) out.model = model;
  if (effort !== undefined) out.effort = effort;
  if (pct !== undefined) out.contextPct = pct;
  if (size !== undefined) out.contextSize = size;
  if (typeof o["cacheWarm"] === "boolean") out.cacheWarm = o["cacheWarm"];
  if (exp !== undefined) out.cacheExpiresAt = exp;
  return out;
}

/** Warm, cold or unknown at `now`: a warm cache whose expiry has passed is cold. */
export function cacheState(line: SessionLine, now: number): "warm" | "cold" | undefined {
  if (line.cacheWarm === undefined) return undefined;
  if (!line.cacheWarm) return "cold";
  return line.cacheExpiresAt !== undefined && line.cacheExpiresAt * 1000 <= now ? "cold" : "warm";
}

/** Whole tokens as "200k" or "1M". */
export function tokens(n: number): string {
  return n >= 1_000_000 ? `${Math.round(n / 100_000) / 10}M` : `${Math.round(n / 1000)}k`;
}
