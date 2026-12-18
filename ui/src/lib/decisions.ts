// Permission requests that wait for the human (P2-007, #177): the `decisions` stream event and the answer
// call. The request was redacted by the hook; the screen shows it as text only. Pure, no DOM.

export interface Decision {
  id: string;
  ts: string;
  expires: string;
  tool: string;
  /** One short line from the tool input (the command, the file or the address). */
  input: string;
  session?: string;
  cwd?: string;
  /** The session's permission mode when it asked (default, acceptEdits, plan...). */
  mode?: string;
  /** The risk level from the policy engine (P2-023); absent from an older server. */
  risk?: RiskLevel;
}

export type RiskLevel = "L0" | "L1" | "L2" | "L3" | "L4";
const RISK_LEVELS: readonly string[] = ["L0", "L1", "L2", "L3", "L4"];

/** The level's place on its scale, 0 to 4: the shape of the mark is filled that far (never colour alone). */
export const riskStep = (level: RiskLevel): number => RISK_LEVELS.indexOf(level);

const SHORT = 160;
/** The server and the hook cut a deny message at this length. */
export const MESSAGE_MAX = 500;

/** The one line a person needs to judge the request: command, file path, address or pattern, else compact JSON. */
export function shortInput(input: unknown): string {
  if (input === null || input === undefined) return "";
  if (typeof input === "string") return input.slice(0, SHORT);
  if (typeof input !== "object") return String(input).slice(0, SHORT);
  const o = input as Record<string, unknown>;
  for (const key of ["command", "file_path", "notebook_path", "url", "path", "pattern", "query"]) {
    const v = o[key];
    if (typeof v === "string" && v.trim() !== "") return v.trim().replace(/\s+/g, " ").slice(0, SHORT);
  }
  return JSON.stringify(input).slice(0, SHORT);
}

/** The pending list in a `decisions` event (or GET /api/decisions) body; undefined when it is not one. */
export function parseDecisions(text: string): Decision[] | undefined {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    // silent: text that is not the JSON we asked for is no answer: the caller treats it as undefined
    return undefined;
  }
  const list = typeof v === "object" && v !== null ? (v as Record<string, unknown>)["pending"] : undefined;
  if (!Array.isArray(list)) return undefined;
  const out: Decision[] = [];
  for (const raw of list) {
    if (typeof raw !== "object" || raw === null) continue;
    const r = raw as Record<string, unknown>;
    if (typeof r["id"] !== "string" || typeof r["ts"] !== "string" || typeof r["expires"] !== "string" || typeof r["tool_name"] !== "string") continue;
    const d: Decision = { id: r["id"], ts: r["ts"], expires: r["expires"], tool: r["tool_name"], input: shortInput(r["tool_input"]) };
    if (typeof r["session_id"] === "string") d.session = r["session_id"];
    if (typeof r["cwd"] === "string") d.cwd = r["cwd"];
    if (typeof r["permission_mode"] === "string") d.mode = r["permission_mode"];
    if (typeof r["risk"] === "string" && RISK_LEVELS.includes(r["risk"])) d.risk = r["risk"] as RiskLevel;
    out.push(d);
  }
  return out;
}

export type EffectKey = "effect.shell" | "effect.write" | "effect.edit" | "effect.read" | "effect.fetch" | "effect.search" | "effect.mcp" | "effect.other";

const EFFECTS: Record<string, EffectKey> = {
  Bash: "effect.shell", PowerShell: "effect.shell", Write: "effect.write", Edit: "effect.edit", MultiEdit: "effect.edit", NotebookEdit: "effect.edit",
  Read: "effect.read", WebFetch: "effect.fetch", WebSearch: "effect.search",
};

/** What the request would change, from the tool name only (a fixed table; the risk level comes from the server, P2-023). */
export function effectOf(tool: string): { key: EffectKey; vars: Record<string, string> } {
  const known = EFFECTS[tool];
  if (known !== undefined) return { key: known, vars: {} };
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool);
  if (mcp) return { key: "effect.mcp", vars: { server: mcp[1]!, tool: mcp[2]! } };
  return { key: "effect.other", vars: { tool } };
}

/** "Always allow" (P2-113) is offered only for a known level below L3 and a known project folder. */
export const canAlways = (d: Decision): boolean => d.cwd !== undefined && d.risk !== undefined && riskStep(d.risk) < 3 && d.input !== "";

/** A request is this much older than the reply that asks it at most: the clocks of the page and the server may differ a little. */
export const ASK_SKEW_MS = 5000;
/** The requests made since `sinceMs` (a headless reply started then), oldest first (P6-163). */
export const asksSince = (pending: readonly Decision[], sinceMs: number): Decision[] =>
  pending.filter((d) => Date.parse(d.ts) >= sinceMs - ASK_SKEW_MS).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));

/** Whole seconds until the hook gives up and the native prompt takes over (0 when past). */
export function secondsLeft(d: Decision, now: number): number {
  const ms = Date.parse(d.expires) - now;
  return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 1000) : 0;
}

/** The project folder's last part, for the card. */
export function project(cwd: string | undefined): string | undefined {
  const last = cwd?.split(/[\\/]/).filter(Boolean).pop();
  return last === "" ? undefined : last;
}

export type AnswerResult = { ok: true } | { ok: false; why: string };

/** POST /api/decisions/answer. The server refuses an expired or already answered request. */
export async function answerDecision(id: string, behavior: "allow" | "deny", message?: string, doFetch: typeof fetch = fetch, always = false): Promise<AnswerResult> {
  try {
    const res = await doFetch("/api/decisions/answer", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, behavior, ...(message ? { message } : {}), ...(always ? { always: true } : {}) }),
    });
    if (res.ok) return { ok: true };
    const body = await res.text().catch(() => "");
    let why = `HTTP ${res.status}`;
    try {
      const e = (JSON.parse(body) as { error?: unknown }).error;
      if (typeof e === "string") why = e;
    } catch {
      // silent: keep the status
    }
    return { ok: false, why };
  } catch {
    return { ok: false, why: "network" };
  }
}
