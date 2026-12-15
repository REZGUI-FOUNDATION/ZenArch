// POST /connect/hook: incoming webhooks (task P6-042, design docs/design/P6-040-webhooks.md, "Incoming").
// Reached through the bridged tools' door (connect-route.ts), so it is tried before the server token check
// and checks its own: only a live connection of kind `webhook`, sent in x-zenarch-connection or as
// `Authorization: Bearer <token>`. A request with Origin, or cross-site Sec-Fetch-Site, is refused: webhooks
// come from programs, not web pages. JSON or plain text, at most 64 KiB, 30 calls a minute per hook.
// Each call adds one journal record `webhook.received`, its body redacted, labelled and cut (webhook-body.ts).
// It never acts and reads nothing back. Reach (board Q4: A): wherever the connect door is served.
import type { IncomingMessage, ServerResponse } from "node:http";

import { connectionForToken, WEBHOOK_KIND } from "../core/connections.ts";
import { Journal } from "../core/journal.ts";
import { keptBody } from "../core/webhook-body.ts";
import { CONNECTION_HEADER, headerOf, rateLimiter } from "./connect-route.ts";
import { readCapped, reply } from "./write.ts";

export const CONNECT_HOOK = "/connect/hook";
export const MAX_HOOK_BYTES = 64 * 1024;
export const HOOK_RATE_PER_MINUTE = 30;
const TYPES = ["application/json", "text/plain"];

function tokenOf(req: IncomingMessage): string | undefined {
  const own = headerOf(req, CONNECTION_HEADER);
  if (own !== undefined) return own;
  const auth = /^Bearer\s+(\S+)$/i.exec(headerOf(req, "authorization") ?? "");
  return auth?.[1];
}

export function hookRoute(home: string, clock: () => number = Date.now): (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<true> {
  const allow = rateLimiter(HOOK_RATE_PER_MINUTE, clock, 60_000);
  const journal = new Journal(home);
  return async (req, res) => {
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const site = headerOf(req, "sec-fetch-site");
    if (req.headers.origin !== undefined || (site !== undefined && site !== "none")) return reply(res, 403, { error: "programs only: requests from a web page are refused" });
    const hook = connectionForToken(home, tokenOf(req));
    if (hook === undefined || hook.kind !== WEBHOOK_KIND) return reply(res, 401, { error: "unknown or revoked webhook" });
    if (!allow(hook.id)) return reply(res, 429, { error: `at most ${HOOK_RATE_PER_MINUTE} calls a minute` });
    const type = (headerOf(req, "content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!TYPES.includes(type)) return reply(res, 415, { error: "application/json or text/plain only" });
    const body = await readCapped(req, MAX_HOOK_BYTES);
    if (body === undefined) return reply(res, 413, { error: `a webhook body is at most ${MAX_HOOK_BYTES} bytes` });
    const kept = keptBody(body.toString("utf8"));
    journal.append("webhook.received", { hook: hook.id, name: hook.name, size: kept.size, label: kept.label, cut: kept.cut, body: kept.body }, { source: `hook:${hook.id}`, at: new Date(clock()) });
    return reply(res, 200, { ok: true });
  };
}
