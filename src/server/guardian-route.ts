// GET /api/guardian (P6-093): is the guardian turned on, does it watch this server now, and why it started this
// server again (null after a normal start). A POST turns it on or off: human source, the shared write checks, a confirm, audited first.
// Off holds at once (no new start after a crash); on needs the next start of ZenArch when no guardian watches now.
import { AuditLog } from "../core/audit.ts";
import { readDoc, type Source, writeDoc } from "../core/control.ts";
import { GUARDIAN_DOC, readGuardianOn } from "../core/guardian.ts";
import { readHalt } from "../core/halt.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export function saveGuardianOn(home: string, source: Source, on: boolean, now: Date = new Date()): void {
  if (source.kind !== "human") throw new Error("only the human turns the guardian on or off");
  if (readHalt(home).halted) throw new Error("everything is stopped: resume first");
  readDoc(home, GUARDIAN_DOC); // a damaged document throws here, before the audit line says it changed
  new AuditLog(home).append({ actor: "board", action: "guardian.setting", target: "guardian", detail: { from: readGuardianOn(home), to: on } }, { at: now });
  const doc = { v: 1, on };
  writeDoc(home, GUARDIAN_DOC, doc);
}

/** What the server knows of its guardian; undefined when it has none. */
export interface Watched {
  /** Why this server was started again: crashed, no-heartbeat or start-failed. */
  restartedAfter?: string | undefined;
  /** Started without plugins from the safe page (P6-094). */
  noPlugins?: boolean;
}

export function guardianRoute(home: string, watched?: Watched): Route {
  const startedAt = new Date().toISOString();
  const view = () => ({ on: readGuardianOn(home), guarded: watched !== undefined, plugins: watched?.noPlugins !== true, last: watched?.restartedAfter === undefined ? null : { at: startedAt, cause: watched.restartedAfter } });
  return async (req, res, url) => {
    if (url.pathname !== "/api/guardian") return false;
    if (req.method === "GET") return reply(res, 200, view());
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only for the guardian" });
    const body = (await readJsonWrite(req, res)) as { on?: unknown; confirm?: unknown } | null | undefined;
    if (body === undefined) return true;
    if (typeof body?.on !== "boolean" || body.confirm !== true) return reply(res, 400, { error: "send on (true or false) and confirm: true" });
    try {
      if (body.on !== readGuardianOn(home)) saveGuardianOn(home, { kind: "human" }, body.on);
      return reply(res, 200, view());
    } catch (e) {
      return reply(res, 409, { error: e instanceof Error ? e.message : "the change failed" });
    }
  };
}
