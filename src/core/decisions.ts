// Pending permission requests (P2-002, #177). The decision hook (src/sensors/decide.mjs) writes one
// redacted file per request to <home>/decisions/pending/<id>.json. This reads them, read only: a file that
// does not parse, has the wrong shape, has expired or already has an answer is left out, never repaired.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolveInside } from "./paths.ts";

export interface PendingDecision {
  id: string;
  /** When the hook wrote the request (ISO). */
  ts: string;
  /** When the hook stops waiting and falls back to the native prompt (ISO). */
  expires: string;
  tool_name: string;
  /** Redacted by the hook; strings are already truncated. */
  tool_input: unknown;
  session_id?: string;
  cwd?: string;
  permission_mode?: string;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

function optional(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

/** The pending record in a file's text, or undefined when it is not a valid v1 record for that id. */
export function parsePending(text: string, id: string): PendingDecision | undefined {
  let r: unknown;
  try {
    r = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (r === null || typeof r !== "object" || Array.isArray(r)) return undefined;
  const o = r as { v?: unknown; id?: unknown; ts?: unknown; expires?: unknown; tool_name?: unknown; tool_input?: unknown; session_id?: unknown; cwd?: unknown; permission_mode?: unknown };
  if (o.v !== 1 || o.id !== id || typeof o.tool_name !== "string") return undefined;
  if (typeof o.ts !== "string" || typeof o.expires !== "string" || Number.isNaN(Date.parse(o.ts)) || Number.isNaN(Date.parse(o.expires))) return undefined;
  const out: PendingDecision = { id, ts: o.ts, expires: o.expires, tool_name: o.tool_name, tool_input: o.tool_input ?? null };
  const session = optional(o.session_id);
  const cwd = optional(o.cwd);
  const mode = optional(o.permission_mode);
  if (session !== undefined) out.session_id = session;
  if (cwd !== undefined) out.cwd = cwd;
  if (mode !== undefined) out.permission_mode = mode;
  return out;
}

/** Requests still waiting for an answer, oldest first. Expired and already answered ones are hidden. */
export function listPending(home: string, now: Date = new Date()): PendingDecision[] {
  const dir = resolveInside(home, "decisions/pending");
  if (!existsSync(dir)) return [];
  const out: PendingDecision[] = [];
  for (const name of readdirSync(dir)) {
    const id = name.endsWith(".json") ? name.slice(0, -5) : "";
    if (!ID.test(id)) continue;
    if (existsSync(resolveInside(home, `decisions/answers/${id}.json`))) continue;
    try {
      const file = resolveInside(home, `decisions/pending/${name}`);
      const text = readFileSync(file, "utf8");
      if (text.length > MAX_FILE_BYTES) continue;
      const record = parsePending(text, id);
      if (record !== undefined && Date.parse(record.expires) > now.getTime()) out.push(record);
    } catch {
      // gone between readdir and read (the hook finished): skip it
    }
  }
  return out.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts) || a.id.localeCompare(b.id));
}
