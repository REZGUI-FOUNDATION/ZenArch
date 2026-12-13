// /api/chat (#115): the cockpit chat. GET lists live chats or reads one conversation; POST sends one
// message to a live Claude Code session. The token check runs before routes (http.ts); the checks
// here add what a write needs: a same-origin Origin, JSON only, a size limit and a live link.
// Every accepted message goes to the audit log (ids and length only; the text stays in the inbox).
import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AuditLog } from "../core/audit.ts";
import { appendInbox, isLive, isValidSessionId, listLiveChats, MAX_TEXT, readMessages } from "../core/chat.ts";
import { fetchSiteAllowed, originAllowed } from "./guard.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";

export const MAX_BODY = 16 * 1024;
const JSON_TYPE = "application/json; charset=utf-8";

function reply(res: ServerResponse, status: number, body: unknown): true {
  send(res, status, JSON_TYPE, JSON.stringify(body), status === 413 ? { connection: "close" } : {});
  return true;
}

// The body as text, or undefined when it is over the limit (the rest is discarded, not kept).
function readBody(req: IncomingMessage, res: ServerResponse): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        // Keep nothing, and let the client finish sending (an early close can reset its connection),
        // but cut the connection after two seconds.
        req.removeAllListeners("data");
        req.on("data", () => undefined);
        setTimeout(() => req.destroy(), 2000).unref();
        resolve(undefined);
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export function chatRoute(home: string): Route {
  let audit: AuditLog | undefined;
  return async (req, res, url) => {
    if (url.pathname !== "/api/chat") return false;
    if (req.method === "GET" || req.method === "HEAD") {
      const session = url.searchParams.get("session");
      if (session === null) return reply(res, 200, { live: listLiveChats(home) });
      if (!isValidSessionId(session)) return reply(res, 400, { error: "invalid session" });
      return reply(res, 200, { session, live: isLive(home, session), messages: readMessages(home, session) });
    }
    // POST (guard.ts lets nothing else through on this path)
    const origin = req.headers.origin;
    const site = req.headers["sec-fetch-site"];
    const siteValue = Array.isArray(site) ? site[0] : site;
    const port = Number(req.headers.host?.split(":").pop());
    if (origin === undefined || !originAllowed(origin, port) || !fetchSiteAllowed(siteValue) || (siteValue !== undefined && siteValue !== "same-origin")) {
      return reply(res, 403, { error: "same-origin requests only" });
    }
    if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) return reply(res, 415, { error: "application/json only" });
    const raw = await readBody(req, res);
    if (raw === undefined) return reply(res, 413, { error: "body over 16 KiB" });
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply(res, 400, { error: "bad JSON" });
    }
    const { session, text } = (typeof body === "object" && body !== null ? body : {}) as { session?: unknown; text?: unknown };
    if (!isValidSessionId(session)) return reply(res, 400, { error: "invalid session" });
    if (typeof text !== "string" || text.trim() === "" || text.length > MAX_TEXT) return reply(res, 400, { error: `text must be 1 to ${MAX_TEXT} characters` });
    if (!isLive(home, session)) return reply(res, 409, { error: "no live chat for this session" });
    const id = randomUUID();
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", action: "chat.send", target: session, detail: { message: id, length: text.length } });
    return reply(res, 201, { message: appendInbox(home, session, text, id) });
  };
}
