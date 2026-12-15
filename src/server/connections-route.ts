// The connection screen's routes (task P5-016, design docs/design/P5-003-bridges-connect.md).
// GET /api/connections lists bridged tools with their last event and heartbeat (read from the journal).
// POST /api/connections adds one for the board and returns its token once; POST /api/connections/revoke
// revokes one. Both writes pass the shared write checks (token, same origin, JSON) and need `confirm: true`,
// set only after the board confirmed on screen. The source is always the human.
// POST /api/connections/pair confirms (`confirm: true` and the code shown) or refuses (`refuse: true`) a
// tool's pairing request (P5-012, board Q7); GET lists the pending ones with their codes.
import { addConnection, CONNECTION_KINDS, listConnections, revokeConnection } from "../core/connections.ts";
import type { JournalRecord } from "../core/journal.ts";
import type { PairingBook } from "../core/pairing.ts";
import type { Route } from "./http.ts";
import { recordsSince } from "./source.ts";
import { readJsonWrite, reply } from "./write.ts";

export const CONNECTIONS_PATH = "/api/connections";
export const REVOKE_PATH = "/api/connections/revoke";
export const PAIR_PATH = "/api/connections/pair";
/** A tool is quiet after three missed heartbeats of 30 s. */
export const QUIET_MS = 90_000;
const HUMAN = { kind: "human" as const };

export interface ConnectionView { id: string; name: string; kind: string; created: string; revoked?: string; state?: string; message?: string; lastEvent?: string; lastBeat?: string; quiet: boolean }

/** Each connection with its last event and beat from the records. Pure. */
export function connectionViews(conns: ReturnType<typeof listConnections>, records: readonly JournalRecord[], now: Date): ConnectionView[] {
  return conns.map((c) => {
    const v: ConnectionView = { ...c, quiet: false };
    for (const r of records) {
      if (r.source !== `bridge:${c.id}`) continue;
      if (r.type === "bridge.heartbeat") v.lastBeat = r.ts;
      if (r.type === "bridge.event") {
        const d = r.data as { state?: unknown; message?: unknown };
        v.lastEvent = r.ts;
        if (typeof d.state === "string") v.state = d.state;
        if (typeof d.message === "string") v.message = d.message;
        else delete v.message;
      }
    }
    const last = [v.lastBeat, v.lastEvent].filter((x): x is string => x !== undefined).sort().at(-1);
    v.quiet = c.revoked === undefined && (last === undefined || now.getTime() - Date.parse(last) > QUIET_MS);
    return v;
  });
}

export function connectionsRoute(home: string, now: () => Date = () => new Date(), pairing?: PairingBook): Route {
  return async (req, res, url) => {
    if (url.pathname !== CONNECTIONS_PATH && url.pathname !== REVOKE_PATH && url.pathname !== PAIR_PATH) return false;
    if (req.method === "GET" && url.pathname === CONNECTIONS_PATH) {
      const to = now();
      return reply(res, 200, { kinds: CONNECTION_KINDS, connections: connectionViews(listConnections(home), recordsSince(home, new Date(to.getTime() - 7 * 86_400_000), to), to), pending: pairing?.pending() ?? [] });
    }
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    const id = typeof b["id"] === "string" ? b["id"] : "";
    if (url.pathname === PAIR_PATH && b["refuse"] === true) {
      pairing?.refuse(id);
      return reply(res, 200, { refused: id });
    }
    if (b["confirm"] !== true) return reply(res, 400, { error: "confirm first" });
    try {
      if (url.pathname === PAIR_PATH) {
        if (pairing === undefined) return reply(res, 404, { error: "pairing is off" });
        return reply(res, 200, { connection: pairing.confirm(id, typeof b["code"] === "string" ? b["code"] : "") });
      }
      if (url.pathname === REVOKE_PATH) return reply(res, 200, { connection: revokeConnection(home, HUMAN, typeof b["id"] === "string" ? b["id"] : "") });
      return reply(res, 200, addConnection(home, HUMAN, { name: b["name"], kind: b["kind"] }));
    } catch (e) {
      return reply(res, 400, { error: (e as Error).message });
    }
  };
}
