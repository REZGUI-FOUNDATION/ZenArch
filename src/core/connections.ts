// Connections of bridged tools (task P5-011, design docs/design/P5-003-bridges-connect.md).
// One control document, <home>/control/connections.json. A connection gets its own random token; only
// the token's sha256 is stored, so the file never holds a usable secret. Adding and revoking are for the
// human only (the pairing route proves the confirm); every change and every refusal is audited.
// A connection can only report its state; it never acts and never reads.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";

export const CONNECTIONS_DOC = "connections";
export const CONNECTION_KINDS = ["agent", "orchestrator", "bot", "tool", "webhook", "node"] as const;
/** A `webhook` token works only on the webhook door (P6-040), never on /connect/events; a tool cannot pair as one. */
export const WEBHOOK_KIND = "webhook";
const Name = z.string().trim().min(1).max(80);
const Item = z.object({ id: z.string().uuid(), name: Name, kind: z.enum(CONNECTION_KINDS), created: z.string(), tokenHash: z.string().regex(/^[0-9a-f]{64}$/), revoked: z.string().optional() }).strict();
const Doc = z.object({ v: z.literal(1), items: z.array(Item).max(200) });
type Item = z.infer<typeof Item>;

/** A connection as the screen sees it: never the token hash. */
export interface Connection { id: string; name: string; kind: (typeof CONNECTION_KINDS)[number]; created: string; revoked?: string }

export class ConnectionRefused extends Error {
  override name = "ConnectionRefused";
}

const hash = (token: string): string => createHash("sha256").update(token).digest("hex");
const who = (s: Source): string => `${s.kind}${s.id ? `:${s.id}` : ""}`;

function items(home: string): Item[] {
  const raw = readDoc(home, CONNECTIONS_DOC);
  if (raw === undefined) return [];
  const parsed = Doc.safeParse(raw);
  if (!parsed.success) throw new Error(`the connections file is damaged: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  return parsed.data.items;
}

function save(home: string, list: Item[]): void {
  const doc: { v: 1; items: Item[] } = { v: 1, items: list };
  writeDoc(home, CONNECTIONS_DOC, doc);
}

function view(c: Item): Connection {
  const out: Connection = { id: c.id, name: c.name, kind: c.kind, created: c.created };
  if (c.revoked !== undefined) out.revoked = c.revoked;
  return out;
}

function humanOnly(home: string, source: Source, action: string, now: Date): void {
  if (source.kind === "human") return;
  new AuditLog(home).append({ actor: who(source), action: "connection.refused", detail: { action, reason: "only the human pairs or revokes a connection" } }, { at: now });
  throw new ConnectionRefused(`only the human may ${action} a connection, not ${source.kind}`);
}

/** Every connection, newest last, without token hashes. */
export function listConnections(home: string): Connection[] {
  return items(home).map(view);
}

/** Add a connection for the human; returns it with its token, shown once and never stored. */
export function addConnection(home: string, source: Source, input: { name: unknown; kind: unknown }, now: Date = new Date()): { connection: Connection; token: string } {
  humanOnly(home, source, "add", now);
  const name = Name.safeParse(input.name);
  const kind = z.enum(CONNECTION_KINDS).safeParse(input.kind);
  if (!name.success || !kind.success) throw new Error("a connection needs a name (1 to 80 characters) and a known kind");
  const token = randomBytes(32).toString("hex");
  const item: Item = { id: randomUUID(), name: name.data, kind: kind.data, created: now.toISOString(), tokenHash: hash(token) };
  const list = items(home);
  if (list.length >= 200) throw new Error("too many connections: revoke old ones first");
  save(home, [...list, item]);
  new AuditLog(home).append({ actor: who(source), action: "connection.add", target: item.id, detail: { name: item.name, kind: item.kind } }, { at: now });
  return { connection: view(item), token };
}

/** Revoke a connection for the human. Revoking twice is a no-op; an unknown id throws. */
export function revokeConnection(home: string, source: Source, id: string, now: Date = new Date()): Connection {
  humanOnly(home, source, "revoke", now);
  const list = items(home);
  const item = list.find((c) => c.id === id);
  if (item === undefined) throw new Error("unknown connection");
  if (item.revoked !== undefined) return view(item);
  item.revoked = now.toISOString();
  save(home, list);
  new AuditLog(home).append({ actor: who(source), action: "connection.revoke", target: id, detail: { name: item.name } }, { at: now });
  return view(item);
}

/** The live connection that owns this token, or undefined. Compares hashes in constant time. */
export function connectionForToken(home: string, token: unknown): Connection | undefined {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return undefined;
  const h = Buffer.from(hash(token), "hex");
  let found: Item | undefined;
  for (const c of items(home)) if (timingSafeEqual(Buffer.from(c.tokenHash, "hex"), h) && c.revoked === undefined) found = c;
  return found === undefined ? undefined : view(found);
}
