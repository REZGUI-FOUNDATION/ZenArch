// POST /connect/events and /connect/heartbeat (task P5-013, design docs/design/P5-003-bridges-connect.md).
// The one door for bridged tools. It takes a connection token (header x-zenarch-connection), never the
// server token or the browser cookie, and the connection token works nowhere else. A browser always sends
// Origin on a POST, so any request with an Origin is refused: no web page, not even ours, reaches it.
// Each accepted message is one journal record with the connection as its source; the tool can only report.
// POST /connect/pair and /connect/pair/claim (P5-012, board Q7): a tool asks to pair and gets a code to
// show; it gets its connection token from claim only after the human confirmed the same code on screen.
// POST /connect/hook (P6-042): incoming webhooks, see hook-route.ts.
import type { IncomingMessage, ServerResponse } from "node:http";

import { MAX_EVENT_BYTES, parseBridgeEvent } from "../core/bridge-event.ts";
import { connectionForToken, WEBHOOK_KIND } from "../core/connections.ts";
import type { PairingBook } from "../core/pairing.ts";
import { Journal } from "../core/journal.ts";
import { CONNECT_HOOK, hookRoute } from "./hook-route.ts";
import type { Route } from "./http.ts";
import { readCapped, reply } from "./write.ts";

export const CONNECT_EVENTS = "/connect/events";
export const CONNECT_HEARTBEAT = "/connect/heartbeat";
export const CONNECT_PAIR = "/connect/pair";
export const CONNECT_CLAIM = "/connect/pair/claim";
export const CONNECTION_HEADER = "x-zenarch-connection";
export const RATE_PER_SECOND = 10;

/** At most `perSecond` messages per connection in any one-second window (or in `windowMs`). */
export function rateLimiter(perSecond: number, clock: () => number = Date.now, windowMs = 1000): (id: string) => boolean {
  const seen = new Map<string, number[]>();
  return (id) => {
    const now = clock();
    const recent = (seen.get(id) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= perSecond) {
      seen.set(id, recent);
      return false;
    }
    recent.push(now);
    seen.set(id, recent);
    return true;
  };
}

export function headerOf(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

export function connectRoute(home: string, clock: () => number = Date.now, pairing?: PairingBook): Route {
  const allow = rateLimiter(RATE_PER_SECOND, clock);
  const journal = new Journal(home);
  const hook = hookRoute(home, clock);
  return async (req: IncomingMessage, res: ServerResponse, url: URL) => {
    if (url.pathname === CONNECT_HOOK) return hook(req, res, url);
    const pairPath = url.pathname === CONNECT_PAIR || url.pathname === CONNECT_CLAIM;
    if (url.pathname !== CONNECT_EVENTS && url.pathname !== CONNECT_HEARTBEAT && !pairPath) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    if (req.headers.origin !== undefined) return reply(res, 403, { error: "tools only: requests from a web page are refused" });
    if (pairPath) return pair(req, res, url, pairing, allow);
    const connection = connectionForToken(home, headerOf(req, CONNECTION_HEADER));
    if (connection === undefined || connection.kind === WEBHOOK_KIND) return reply(res, 401, { error: "unknown or revoked connection" });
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

// The pairing door: no token yet, so the rate limit is shared by every pairing request.
async function pair(req: IncomingMessage, res: ServerResponse, url: URL, book: PairingBook | undefined, allow: (id: string) => boolean): Promise<boolean> {
  if (book === undefined) return reply(res, 404, { error: "pairing is off" });
  if (!allow("pairing")) return reply(res, 429, { error: `at most ${RATE_PER_SECOND} pairing messages per second` });
  if (!(headerOf(req, "content-type") ?? "").toLowerCase().startsWith("application/json")) return reply(res, 415, { error: "application/json only" });
  const body = await readCapped(req, 2048);
  if (body === undefined) return reply(res, 413, { error: "too large" });
  let b: Record<string, unknown>;
  try {
    const v: unknown = JSON.parse(body.toString("utf8"));
    b = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return reply(res, 400, { error: "not JSON" });
  }
  if (url.pathname === CONNECT_CLAIM) {
    const claim = book.claim(b["pairing"]);
    if (claim.state === "gone") return reply(res, 404, { error: "unknown, refused or expired pairing" });
    return reply(res, claim.state === "waiting" ? 202 : 200, claim);
  }
  try {
    const p = book.request(b["name"], b["kind"]);
    return reply(res, 200, { pairing: p.id, code: p.code, expires: p.expires, next: `show the code, then POST ${CONNECT_CLAIM} with {"pairing": id} until the human confirms` });
  } catch (e) {
    return reply(res, 400, { error: (e as Error).message });
  }
}
