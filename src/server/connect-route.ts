// POST /connect/events and /connect/heartbeat (task P5-013, design docs/design/P5-003-bridges-connect.md).
// The one door for bridged tools. It takes a connection token (header x-zenarch-connection), never the
// server token or the browser cookie, and the connection token works nowhere else. A browser always sends
// Origin on a POST, so any request with an Origin is refused: no web page, not even ours, reaches it.
// Each accepted message is one journal record with the connection as its source; the tool can only report.
import type { IncomingMessage, ServerResponse } from "node:http";

import { MAX_EVENT_BYTES, parseBridgeEvent } from "../core/bridge-event.ts";
import { connectionForToken } from "../core/connections.ts";
import { Journal } from "../core/journal.ts";
import type { Route } from "./http.ts";
import { readCapped, reply } from "./write.ts";

export const CONNECT_EVENTS = "/connect/events";
export const CONNECT_HEARTBEAT = "/connect/heartbeat";
export const CONNECTION_HEADER = "x-zenarch-connection";
export const RATE_PER_SECOND = 10;

/** At most `perSecond` messages per connection in any one-second window. */
export function rateLimiter(perSecond: number, clock: () => number = Date.now): (id: string) => boolean {
  const seen = new Map<string, number[]>();
  return (id) => {
    const now = clock();
    const recent = (seen.get(id) ?? []).filter((t) => now - t < 1000);
    if (recent.length >= perSecond) {
      seen.set(id, recent);
      return false;
    }
    recent.push(now);
    seen.set(id, recent);
    return true;
  };
}

function headerOf(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

export function connectRoute(home: string, clock: () => number = Date.now): Route {
  const allow = rateLimiter(RATE_PER_SECOND, clock);
  const journal = new Journal(home);
  return async (req: IncomingMessage, res: ServerResponse, url: URL) => {
    if (url.pathname !== CONNECT_EVENTS && url.pathname !== CONNECT_HEARTBEAT) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    if (req.headers.origin !== undefined) return reply(res, 403, { error: "tools only: requests from a web page are refused" });
    const connection = connectionForToken(home, headerOf(req, CONNECTION_HEADER));
    if (connection === undefined) return reply(res, 401, { error: "unknown or revoked connection" });
    if (!allow(connection.id)) return reply(res, 429, { error: `at most ${RATE_PER_SECOND} messages per second` });
    const source = `bridge:${connection.id}`;
    if (url.pathname === CONNECT_HEARTBEAT) {
      journal.append("bridge.heartbeat", { connection: connection.id }, { source, at: new Date(clock()) });
      return reply(res, 200, { ok: true });
    }
    if (!(headerOf(req, "content-type") ?? "").toLowerCase().startsWith("application/json")) return reply(res, 415, { error: "application/json only" });
    const body = await readCapped(req, MAX_EVENT_BYTES);
    if (body === undefined) return reply(res, 413, { error: `an event is at most ${MAX_EVENT_BYTES} bytes` });
    const parsed = parseBridgeEvent(body.toString("utf8"));
    if (!parsed.ok) return reply(res, 400, { error: parsed.reason });
    journal.append("bridge.event", { connection: connection.id, name: connection.name, kind: connection.kind, ...parsed.event }, { source, at: new Date(clock()) });
    return reply(res, 200, { ok: true });
  };
}
