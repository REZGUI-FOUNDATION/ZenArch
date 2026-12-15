// GET /api/attention/quiet (P2-092) gives the quiet hours; a POST changes them: human source, the shared
// write checks, audited with the old and new values. Off until the human sets them.
import { AuditLog } from "../core/audit.ts";
import { PASS_LEVELS, readQuiet, setQuiet } from "../core/quiet-hours.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export function attentionRoute(home: string): Route {
  let audit: AuditLog | undefined;
  const view = () => ({ ...readQuiet(home), levels: PASS_LEVELS });
  return async (req, res, url) => {
    if (url.pathname !== "/api/attention/quiet") return false;
    if (req.method === "GET") return reply(res, 200, view());
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only for the quiet hours" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    try {
      const { from, to } = setQuiet(home, { kind: "human" }, body);
      if (JSON.stringify(from) !== JSON.stringify(to)) {
        audit ??= new AuditLog(home);
        audit.append({ actor: "board", action: "attention.quiet.change", target: "quiet-hours", detail: { from, to } });
      }
      return reply(res, 200, view());
    } catch (e) {
      return reply(res, 400, { error: e instanceof Error ? e.message : "the change failed" });
    }
  };
}
