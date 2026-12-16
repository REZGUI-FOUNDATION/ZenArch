// ACP permission requests become decision cards (task P5-028, design docs/design/P5-002-acp-adapter.md).
// A session/request_permission from an ACP agent is written as a pending decision, in the same v1 format
// the decision hook writes (docs/decisions.md), so the cockpit shows the same card and the same answer
// route (human only, audited) answers it. Then this waits for the answer file.
// Answer mapping (ACP schema v1, read 15/12/2026: option kinds allow_once, allow_always, reject_once,
// reject_always; outcome "selected" with an optionId, or "cancelled"):
//   allow                 -> the allow_once option; ZenArch never picks allow_always (no lasting grant);
//                            if the agent offers no allow_once, the request is cancelled.
//   deny, no answer, error -> the reject_once option if offered, else cancelled. Never allow by default.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { LONGEST_WAIT_MS } from "../../core/decisions-clean.ts";
import { resolveInside } from "../../core/paths.ts";
import { macMatches, readKey } from "../../sensors/answer-mac.mjs";
import { redactDeep } from "../../sensors/secrets.mjs";
import { replaceFile } from "../../sensors/replace-file.mjs";

/** The decision cleaner removes cards older than the hook's longest wait plus a grace minute, so an ACP
 * card waits no longer than a hook does. */
export const DEFAULT_WAIT_MS = LONGEST_WAIT_MS;
type Outcome = { outcome: { outcome: "selected"; optionId: string } | { outcome: "cancelled" } };

interface Option { optionId: string; kind: string }

function options(params: unknown): Option[] {
  const list = (params as { options?: unknown } | null)?.options;
  if (!Array.isArray(list)) return [];
  return list.filter((o): o is Option => typeof o?.optionId === "string" && typeof o?.kind === "string");
}

/** The result to send back for a human answer (or none). Pure. */
export function outcomeFor(params: unknown, behavior: "allow" | "deny" | undefined): Outcome {
  const opts = options(params);
  const pick = opts.find((o) => o.kind === (behavior === "allow" ? "allow_once" : "reject_once"));
  return pick === undefined ? { outcome: { outcome: "cancelled" } } : { outcome: { outcome: "selected", optionId: pick.optionId } };
}

/** Write the pending decision for an ACP request; returns its id. */
export function writeAcpPending(home: string, params: unknown, now: Date = new Date(), waitMs = DEFAULT_WAIT_MS): string {
  const p = (params ?? {}) as { sessionId?: unknown; toolCall?: { title?: unknown } };
  const id = randomUUID();
  const title = typeof p.toolCall?.title === "string" && p.toolCall.title !== "" ? p.toolCall.title.slice(0, 200) : "ACP tool call";
  const record: Record<string, unknown> = { v: 1, id, ts: now.toISOString(), expires: new Date(now.getTime() + waitMs).toISOString(), tool_name: title, tool_input: redactDeep(p.toolCall ?? null).value };
  if (typeof p.sessionId === "string" && /^[\w-]{1,128}$/.test(p.sessionId)) record["session_id"] = p.sessionId;
  const file = resolveInside(home, `decisions/pending/${id}.json`);
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.tmp`;
  writeFileSync(temp, `${JSON.stringify(record)}\n`, { mode: 0o600 });
  replaceFile(temp, file);
  return id;
}

/** The human's answer once written: "allow", "deny", or undefined while none. An allow counts only with the
 * server's mac (P2-119, #331); any other answer is a deny. */
export function readAnswer(home: string, id: string): "allow" | "deny" | undefined {
  const file = resolveInside(home, `decisions/answers/${id}.json`);
  if (!existsSync(file)) return undefined;
  try {
    const a = JSON.parse(readFileSync(file, "utf8")) as { behavior?: unknown; message?: unknown; mac?: unknown };
    return a.behavior === "allow" && macMatches(readKey(home), id, a.behavior, a.message, a.mac) ? "allow" : "deny";
  } catch {
    return "deny";
  }
}

/** Ask the human through a decision card and wait; no answer in time means deny. */
export async function askHuman(home: string, params: unknown, opts: { waitMs?: number; pollMs?: number; now?: () => Date } = {}): Promise<Outcome> {
  const now = opts.now ?? (() => new Date());
  const waitMs = Math.min(opts.waitMs ?? DEFAULT_WAIT_MS, LONGEST_WAIT_MS);
  const start = now();
  const id = writeAcpPending(home, params, start, waitMs);
  const deadline = start.getTime() + waitMs;
  for (;;) {
    const answer = readAnswer(home, id);
    if (answer !== undefined) return outcomeFor(params, answer);
    if (now().getTime() >= deadline) return outcomeFor(params, undefined);
    await new Promise((r) => setTimeout(r, opts.pollMs ?? 500));
  }
}
