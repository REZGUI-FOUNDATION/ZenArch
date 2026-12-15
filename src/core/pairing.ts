// Pairing of a bridged tool (task P5-012, board 15/12/2026, Q7; design docs/design/P5-003-bridges-connect.md).
// A tool asks to pair with a name and kind; it gets a pairing id and a six-digit code, and shows the code.
// The screen shows the same code and the tool's name; only after the human confirms does the tool get its
// connection token, once. Pending pairings live in memory for a few minutes; a restart drops them.
import { randomInt, randomUUID } from "node:crypto";

import { AuditLog } from "./audit.ts";
import { addConnection, CONNECTION_KINDS, type Connection, WEBHOOK_KIND } from "./connections.ts";

export interface PendingPairing { id: string; name: string; kind: (typeof CONNECTION_KINDS)[number]; code: string; created: string; expires: string }
export type Claim = { state: "waiting" } | { state: "paired"; connection: Connection; token: string } | { state: "gone" };

interface Entry extends PendingPairing { at: number; token?: string; connection?: Connection }

export const PAIR_TTL_MS = 5 * 60_000;
export const MAX_PENDING = 10;

export class PairingBook {
  readonly #home: string;
  readonly #clock: () => number;
  readonly #items = new Map<string, Entry>();

  constructor(home: string, clock: () => number = Date.now) {
    this.#home = home;
    this.#clock = clock;
  }

  #sweep(): void {
    const now = this.#clock();
    for (const [id, e] of this.#items) if (now - e.at > PAIR_TTL_MS) this.#items.delete(id);
  }

  /** A tool asks to pair. Untrusted input: the name and kind are checked, the request is audited. */
  request(name: unknown, kind: unknown): PendingPairing {
    this.#sweep();
    const n = typeof name === "string" ? name.trim() : "";
    if (n.length < 1 || n.length > 80 || !CONNECTION_KINDS.includes(kind as never) || kind === WEBHOOK_KIND) throw new Error("a pairing needs a name (1 to 80 characters) and a known kind");
    if (this.pending().length >= MAX_PENDING) throw new Error("too many pairings wait for the human");
    const at = this.#clock();
    const entry: Entry = { id: randomUUID(), name: n, kind: kind as Entry["kind"], code: String(randomInt(0, 1_000_000)).padStart(6, "0"), created: new Date(at).toISOString(), expires: new Date(at + PAIR_TTL_MS).toISOString(), at };
    this.#items.set(entry.id, entry);
    new AuditLog(this.#home).append({ actor: "tool", action: "connection.pair.request", target: entry.id, detail: { name: n, kind: entry.kind } }, { at: new Date(at) });
    return publicView(entry);
  }

  /** The pairings that wait for the human, for the connection screen. */
  pending(): PendingPairing[] {
    this.#sweep();
    return [...this.#items.values()].filter((e) => e.token === undefined).map(publicView);
  }

  /** The human confirmed on screen: the code must match. Adds the connection (audited there). */
  confirm(id: string, code: string): Connection {
    this.#sweep();
    const e = this.#items.get(id);
    if (e === undefined || e.token !== undefined) throw new Error("unknown or expired pairing");
    if (code !== e.code) throw new Error("the code does not match");
    const added = addConnection(this.#home, { kind: "human" }, { name: e.name, kind: e.kind }, new Date(this.#clock()));
    e.token = added.token;
    e.connection = added.connection;
    return added.connection;
  }

  /** The human refused on screen; the tool's next claim finds nothing. */
  refuse(id: string): void {
    const e = this.#items.get(id);
    if (e === undefined || e.token !== undefined) return;
    this.#items.delete(id);
    new AuditLog(this.#home).append({ actor: "human", action: "connection.pair.refused", target: id, detail: { name: e.name } }, { at: new Date(this.#clock()) });
  }

  /** The tool asks for its token: once, after the human confirmed. */
  claim(id: unknown): Claim {
    this.#sweep();
    const e = typeof id === "string" ? this.#items.get(id) : undefined;
    if (e === undefined) return { state: "gone" };
    if (e.token === undefined || e.connection === undefined) return { state: "waiting" };
    this.#items.delete(e.id);
    return { state: "paired", connection: e.connection, token: e.token };
  }
}

function publicView(e: Entry): PendingPairing {
  return { id: e.id, name: e.name, kind: e.kind, code: e.code, created: e.created, expires: e.expires };
}
