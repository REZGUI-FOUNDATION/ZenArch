// Pending permission requests (P2-002, #177). The decision hook (src/sensors/decide.mjs) writes one
// redacted file per request to <home>/decisions/pending/<id>.json. This reads them, read only: a file that
// does not parse, has the wrong shape, has expired or already has an answer is left out, never repaired.
// writeAnswer() (P2-003) is the one write: the answer file the hook waits for, signed with the key of
// decisions/answer.key (P2-119); the server makes a new key at each start.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { answerMac, newKey, readKey } from "../sensors/answer-mac.mjs";
import { resolveInside } from "./paths.ts";
import { replaceFile } from "../sensors/replace-file.mjs";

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
  /** Set when a subagent asked. */
  agent_id?: string;
  /** The waiting hook process; an ACP request has none. */
  pid?: number;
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
    // silent: a request file that is not JSON is not a request, so it is skipped
    return undefined;
  }
  if (r === null || typeof r !== "object" || Array.isArray(r)) return undefined;
  const o = r as { v?: unknown; id?: unknown; ts?: unknown; expires?: unknown; tool_name?: unknown; tool_input?: unknown; session_id?: unknown; agent_id?: unknown; pid?: unknown; cwd?: unknown; permission_mode?: unknown };
  if (o.v !== 1 || o.id !== id || typeof o.tool_name !== "string") return undefined;
  if (typeof o.ts !== "string" || typeof o.expires !== "string" || Number.isNaN(Date.parse(o.ts)) || Number.isNaN(Date.parse(o.expires))) return undefined;
  const out: PendingDecision = { id, ts: o.ts, expires: o.expires, tool_name: o.tool_name, tool_input: o.tool_input ?? null };
  const session = optional(o.session_id);
  const agent = optional(o.agent_id);
  const cwd = optional(o.cwd);
  const mode = optional(o.permission_mode);
  if (session !== undefined) out.session_id = session;
  if (agent !== undefined) out.agent_id = agent;
  if (Number.isSafeInteger(o.pid) && (o.pid as number) > 0) out.pid = o.pid as number;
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
      // silent: gone between readdir and read (the hook finished): skip it
    }
  }
  return out.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts) || a.id.localeCompare(b.id));
}

export type Behavior = "allow" | "deny";
export type AnswerResult = "ok" | "unknown" | "expired" | "answered";

/** The longest message to the agent; decide.mjs cuts at the same length. */
export const MAX_MESSAGE = 500;

/**
 * Write the answer the hook waits for: <home>/decisions/answers/<id>.json, temp file + rename, owner-only.
 * Only for a request that is still pending, not expired and not answered yet. A message goes with a deny only.
 * The hook reads `behavior` and `message` and nothing else; it never receives a permission rule from here.
 * `beforeWrite` (the audit, P2-005) runs once every check passed; if it throws, nothing is written.
 */
export function writeAnswer(home: string, id: string, behavior: Behavior, message: string | undefined, now: Date = new Date(), beforeWrite?: (record: PendingDecision) => void): AnswerResult {
  if (!ID.test(id)) return "unknown";
  const pending = resolveInside(home, `decisions/pending/${id}.json`);
  const answer = resolveInside(home, `decisions/answers/${id}.json`);
  let record: PendingDecision | undefined;
  try {
    record = parsePending(readFileSync(pending, "utf8"), id);
  } catch {
    return "unknown";
  }
  if (record === undefined) return "unknown";
  if (existsSync(answer)) return "answered";
  if (Date.parse(record.expires) <= now.getTime()) return "expired";
  const body: { v: 1; ts: string; behavior: Behavior; message?: string; mac?: string } = { v: 1, ts: now.toISOString(), behavior };
  const text = message?.trim().slice(0, MAX_MESSAGE);
  if (behavior === "deny" && text) body.message = text;
  beforeWrite?.(record);
  body.mac = answerMac(readKey(home) ?? newKey(home), id, behavior, body.message);
  mkdirSync(path.dirname(answer), { recursive: true, mode: 0o700 });
  const temp = `${answer}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(temp, `${JSON.stringify(body)}\n`, { mode: 0o600 });
  replaceFile(temp, answer);
  return "ok";
}
