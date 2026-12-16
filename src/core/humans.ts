// Human identities and roles (task P10-041, design docs/design/P10-040-many-humans.md, board answer Q23 A).
// The control document `humans.json` is { v: 1, humans: { <id>: { name, role, created, revoked? } } }. The owner is
// the PC's user, created on first start; on 127.0.0.1 the start token is the owner, so a human source with no id
// is the owner. Only the owner adds a human, changes a role or revokes one; each change is audited `human.change`.
// No password is ever stored: sign-in from another device is a later row (P10-042), by pairing.
import { randomBytes } from "node:crypto";
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";

export const HUMANS_DOC = "humans";
export const MAX_HUMANS = 20;
export const ROLES = ["owner", "approver", "viewer"] as const;
export type Role = (typeof ROLES)[number];
export interface Human { name: string; role: Role; created: string; revoked?: string }
export type Humans = Record<string, Human>;
export type AuditFn = (entry: { action: string; target: string; detail: unknown }) => void;

const ID = /^human-[0-9a-f]{8}$/;
const cleanName = (v: unknown): string | undefined => {
  if (typeof v !== "string") return undefined;
  const n = v.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return n.length >= 1 && n.length <= 80 ? n : undefined;
};

/** The humans; a missing or wrong-shaped document, or a broken entry, reads as no one. */
export function readHumans(home: string): Humans {
  const doc = readDoc(home, HUMANS_DOC);
  const raw = typeof doc === "object" && doc !== null ? (doc as Record<string, unknown>)["humans"] : undefined;
  const out: Humans = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const [id, h] of Object.entries(raw as Record<string, unknown>)) {
    if (!ID.test(id) || typeof h !== "object" || h === null) continue;
    const r = h as Record<string, unknown>;
    const name = cleanName(r["name"]);
    if (name === undefined || !(ROLES as readonly unknown[]).includes(r["role"]) || typeof r["created"] !== "string") continue;
    out[id] = { name, role: r["role"] as Role, created: r["created"], ...(typeof r["revoked"] === "string" ? { revoked: r["revoked"] } : {}) };
  }
  return out;
}

const ownerId = (humans: Humans): string | undefined => Object.keys(humans).find((id) => humans[id]?.role === "owner");

function save(home: string, humans: Humans): void {
  const doc = { v: 1, humans };
  writeDoc(home, HUMANS_DOC, doc);
}

/** Create the owner on first start; returns its id. Does nothing when an owner exists. */
export function ensureOwner(home: string, name: string, now: Date): string {
  const humans = readHumans(home);
  const have = ownerId(humans);
  if (have !== undefined) return have;
  const id = `human-${randomBytes(4).toString("hex")}`;
  humans[id] = { name: cleanName(name) ?? "Owner", role: "owner", created: now.toISOString() };
  save(home, humans);
  return id;
}

/** The role of a source, or undefined when it is not a human or not a current one. Pure. */
export function roleOf(source: Source, humans: Humans): Role | undefined {
  if (source.kind !== "human") return undefined;
  if (source.id === undefined) return "owner";
  const h = humans[source.id];
  return h === undefined || h.revoked !== undefined ? undefined : h.role;
}

/** Add a human, change a role or revoke one. Only the owner may; the owner is never changed this way. */
export function changeHuman(home: string, source: Source, change: { op: unknown; id?: unknown; name?: unknown; role?: unknown }, now: Date, audit: AuditFn = () => undefined): string {
  const humans = readHumans(home);
  if (roleOf(source, humans) !== "owner") throw new Error("only the owner adds, changes or revokes a human");
  const { op } = change;
  if (op === "add") {
    const name = cleanName(change.name);
    if (name === undefined) throw new Error("a name of 1 to 80 characters");
    if (change.role !== "approver" && change.role !== "viewer") throw new Error("role is approver or viewer");
    if (Object.values(humans).filter((h) => h.revoked === undefined).length >= MAX_HUMANS) throw new Error(`at most ${MAX_HUMANS} humans`);
    const id = `human-${randomBytes(4).toString("hex")}`;
    humans[id] = { name, role: change.role, created: now.toISOString() };
    save(home, humans);
    audit({ action: "human.change", target: id, detail: { op, role: change.role } });
    return id;
  }
  if (op !== "role" && op !== "revoke") throw new Error("op is add, role or revoke");
  const id = change.id;
  const h = typeof id === "string" ? humans[id] : undefined;
  if (typeof id !== "string" || h === undefined || h.revoked !== undefined) throw new Error("no such human");
  if (h.role === "owner") throw new Error("the owner cannot be changed or revoked");
  if (op === "role") {
    if (change.role !== "approver" && change.role !== "viewer") throw new Error("role is approver or viewer");
    h.role = change.role;
  } else {
    h.revoked = now.toISOString();
  }
  save(home, humans);
  audit({ action: "human.change", target: id, detail: op === "role" ? { op, role: h.role } : { op } });
  return id;
}
