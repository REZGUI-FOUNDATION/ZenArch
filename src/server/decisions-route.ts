// The decision routes (#177). GET /api/decisions (P2-002): the permission requests that wait for the human,
// read only. POST /api/decisions/answer (P2-003): allow or deny one of them (allow may add `always: true`,
// P2-113), through the shared write
// checks (token, same origin, JSON, 16 KiB). The body names a pending request id, never a file path.
// Every answer is in the hash-chained audit log first (P2-005): when the audit cannot be written, the answer
// is not written either, and the hook falls back to the native prompt.
import { AuditLog } from "../core/audit.ts";
import { addApproval, ApprovalRefused } from "../core/approvals-store.ts";
import { withRisk } from "../core/decision-risk.ts";
import { listPending, MAX_MESSAGE, writeAnswer } from "../core/decisions.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const ANSWER_PATH = "/api/decisions/answer";

const STATUS = { ok: 200, unknown: 404, expired: 410, answered: 409 } as const;

/** Where an answer came from: today only the cockpit card (the phone is phase 6). */
export const ANSWER_SOURCE = "cockpit";

export function decisionsRoute(home: string, now: () => Date = () => new Date()): Route {
  let audit: AuditLog | undefined;
  return async (req, res, url) => {
    if (url.pathname === "/api/decisions") {
      send(res, 200, "application/json; charset=utf-8", JSON.stringify({ pending: withRisk(listPending(home, now()), home) }));
      return true;
    }
    if (url.pathname !== ANSWER_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = (typeof body === "object" && body !== null ? body : {}) as { id?: unknown; behavior?: unknown; message?: unknown; always?: unknown };
    if (typeof b.id !== "string") return reply(res, 400, { error: "invalid id" });
    if (b.behavior !== "allow" && b.behavior !== "deny") return reply(res, 400, { error: "behavior must be allow or deny" });
    if (b.message !== undefined && (typeof b.message !== "string" || b.message.length > MAX_MESSAGE)) return reply(res, 400, { error: `message must be text up to ${MAX_MESSAGE} characters` });
    if (b.always !== undefined && (b.always !== true || b.behavior !== "allow")) return reply(res, 400, { error: "always goes with allow only" });
    const behavior = b.behavior;
    const always = b.always === true;
    const hasMessage = behavior === "deny" && typeof b.message === "string" && b.message.trim() !== "";
    let result;
    try {
      result = writeAnswer(home, b.id, behavior, b.message, now(), (record) => {
        // "Always allow" (P2-113): saved first, so a refused one stops the answer too.
        if (always) addApproval(home, { kind: "human", id: "board" }, { tool: record.tool_name, input: record.tool_input, cwd: record.cwd }, now());
        audit ??= new AuditLog(home);
        const detail: Record<string, unknown> = { behavior, source: ANSWER_SOURCE, tool: record.tool_name, message: hasMessage };
        if (always) detail["always"] = true;
        if (record.session_id !== undefined) detail["session"] = record.session_id;
        audit.append({ actor: "board", action: "decision.answer", target: record.id, detail });
      });
    } catch (e) {
      if (e instanceof ApprovalRefused) return reply(res, 400, { error: e.message });
      return reply(res, 500, { error: "the answer could not be recorded" });
    }
    return reply(res, STATUS[result], result === "ok" ? { ok: true } : { error: result });
  };
}
