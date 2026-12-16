// Paired phones (task P6-004, design docs/design/P6-001-phone-access.md).
// One control document, <home>/control/phones.json. The human shows a pairing code on the PC screen; the
// phone that types it in time gets its own random token, shown once. Only the token's sha256 is stored, as in
// connections.ts. A code lives 5 minutes, works once, and dies after 5 wrong tries; it is kept in memory only,
// as a hash. Showing a code and revoking a phone are for the human only; every pairing, failure and revoke is audited.
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";

export const PHONES_DOC = "phones";
export const MAX_PHONES = 10;
export const CODE_TTL_MS = 5 * 60_000;
export const MAX_TRIES = 5;

const Name = z.string().trim().min(1).max(60);
const Item = z.object({ id: z.string().uuid(), name: Name, paired: z.string(), tokenHash: z.string().regex(/^[0-9a-f]{64}$/), revoked: z.string().optional(), push: z.object({ endpoint: z.string().max(2048), at: z.string() }).strict().optional() }).strict();
const Doc = z.object({ v: z.literal(1), items: z.array(Item).max(200) });
type Item = z.infer<typeof Item>;

/** A phone as the screen sees it: never the token hash. */
export interface Phone { id: string; name: string; paired: string; revoked?: string; /** True when this phone opted in to push (P6-007); the endpoint never leaves the server. */ push?: true }

const sha = (text: string): string => createHash("sha256").update(text).digest("hex");
const same = (a: string, b: string): boolean => timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
const audit = (home: string, actor: string, action: string, detail: Record<string, unknown>, now: Date, target?: string): void => {
  new AuditLog(home).append({ actor, action, ...(target === undefined ? {} : { target }), detail }, { at: now });
};

function items(home: string): Item[] {
  const raw = readDoc(home, PHONES_DOC);
  if (raw === undefined) return [];
  const parsed = Doc.safeParse(raw);
  if (!parsed.success) throw new Error(`the phones file is damaged: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  return parsed.data.items;
}

const view = (p: Item): Phone => ({ id: p.id, name: p.name, paired: p.paired, ...(p.revoked === undefined ? {} : { revoked: p.revoked }), ...(p.push === undefined ? {} : { push: true as const }) });

/** Every phone, newest last, without token hashes. */
export function listPhones(home: string): Phone[] {
  return items(home).map(view);
}

/** The one pairing code that may be live at a time. Memory only: a restart ends it. */
export class PairingCodes {
  #hash: string | undefined;
  #expires = 0;
  #tries = 0;
  readonly #what: string;

  /** `what` names the audit actions (`phone.refused`, `chat.refused`). */
  constructor(what = "phone") {
    this.#what = what;
  }

  /** A new 8-digit code for the human, replacing any older one. */
  create(home: string, source: Source, now: Date = new Date()): { code: string; expires: string } {
    if (source.kind !== "human") {
      audit(home, source.kind, `${this.#what}.refused`, { action: "pair-code", reason: "only the human shows a pairing code" }, now);
      throw new Error(`only the human may show a pairing code, not ${source.kind}`);
    }
    const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
    this.#hash = sha(code);
    this.#expires = now.getTime() + CODE_TTL_MS;
    this.#tries = 0;
    return { code, expires: new Date(this.#expires).toISOString() };
  }

  /** True once for the live code. A wrong code counts a try; the fifth wrong try ends the code. */
  use(code: unknown, now: Date = new Date()): boolean {
    if (this.#hash === undefined || now.getTime() > this.#expires) {
      this.#hash = undefined;
      return false;
    }
    if (typeof code === "string" && /^\d{8}$/.test(code) && same(sha(code), this.#hash)) {
      this.#hash = undefined;
      return true;
    }
    if (++this.#tries >= MAX_TRIES) this.#hash = undefined;
    return false;
  }
}

/** Pair the phone that typed the live code. Returns it with its token, shown once and never stored. */
export function pairPhone(home: string, codes: PairingCodes, input: { code: unknown; name: unknown }, now: Date = new Date()): { phone: Phone; token: string } {
  const name = Name.safeParse(input.name);
  if (!codes.use(input.code, now)) {
    audit(home, "phone", "phone.pair-failed", { reason: "wrong, used or late code" }, now);
    throw new Error("wrong, used or late code: show a new code on the PC");
  }
  if (!name.success) throw new Error("a phone needs a name of 1 to 60 characters");
  const list = items(home);
  if (list.filter((p) => p.revoked === undefined).length >= MAX_PHONES) throw new Error(`at most ${MAX_PHONES} paired phones: revoke one first`);
  const token = randomBytes(32).toString("hex");
  const item: Item = { id: randomUUID(), name: name.data, paired: now.toISOString(), tokenHash: sha(token) };
  const doc: { v: 1; items: Item[] } = { v: 1, items: [...list, item] };
  writeDoc(home, PHONES_DOC, doc);
  audit(home, "phone", "phone.pair", { name: item.name }, now, item.id);
  return { phone: view(item), token };
}

/** Revoke a phone for the human. Twice is a no-op; an unknown id throws. */
export function revokePhone(home: string, source: Source, id: string, now: Date = new Date()): Phone {
  if (source.kind !== "human") {
    audit(home, source.kind, "phone.refused", { action: "revoke", reason: "only the human revokes a phone" }, now, id);
    throw new Error(`only the human may revoke a phone, not ${source.kind}`);
  }
  const list = items(home);
  const item = list.find((p) => p.id === id);
  if (item === undefined) throw new Error("unknown phone");
  if (item.revoked !== undefined) return view(item);
  item.revoked = now.toISOString();
  delete item.push; // a push subscription dies with its phone
  const doc: { v: 1; items: Item[] } = { v: 1, items: list };
  writeDoc(home, PHONES_DOC, doc);
  audit(home, "human", "phone.revoke", { name: item.name }, now, id);
  return view(item);
}

/** True while this phone is paired and not revoked: an open stream checks it before each message (P6-018).
 *  A phones file that cannot be read counts as not paired: it fails closed. */
export function phoneLive(home: string, id: string): boolean {
  try {
    return items(home).some((p) => p.id === id && p.revoked === undefined);
  } catch {
    return false;
  }
}

/** The live phone that owns this token, or undefined. Compares hashes in constant time. */
export function phoneForToken(home: string, token: unknown): Phone | undefined {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return undefined;
  const h = sha(token);
  let found: Item | undefined;
  for (const p of items(home)) if (same(p.tokenHash, h) && p.revoked === undefined) found = p;
  return found === undefined ? undefined : view(found);
}

/** The push endpoints of the live phones that opted in. Server side only. */
export function pushTargets(home: string): { id: string; endpoint: string }[] {
  return items(home).flatMap((p) => (p.revoked === undefined && p.push !== undefined ? [{ id: p.id, endpoint: p.push.endpoint }] : []));
}

/**
 * Opt a live phone in (its endpoint) or out (undefined). The audit says which phone, never the endpoint. A phone that is
 * revoked or unknown cannot opt in. `why` is `gone` when the push service said the subscription ended.
 */
export function setPush(home: string, id: string, endpoint: string | undefined, now: Date = new Date(), why?: "gone"): Phone {
  const list = items(home);
  const item = list.find((p) => p.id === id);
  if (item === undefined || item.revoked !== undefined) throw new Error("unknown or revoked phone");
  if (endpoint === undefined) delete item.push;
  else item.push = { endpoint, at: now.toISOString() };
  const doc: { v: 1; items: Item[] } = { v: 1, items: list };
  writeDoc(home, PHONES_DOC, doc);
  audit(home, "phone", endpoint === undefined ? (why === "gone" ? "push.gone" : "push.optout") : "push.optin", { name: item.name }, now, id);
  return view(item);
}
