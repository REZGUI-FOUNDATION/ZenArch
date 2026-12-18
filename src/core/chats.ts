// Paired chats of a chat channel (task P6-028, design docs/design/P6-020-chat-channel.md, "Pairing a chat").
// One control document, <home>/control/chats.json. The human shows a pairing code on the PC (PairingCodes,
// as for phones); the first channel message whose text is that code pairs its chat. The service's chat id
// is kept only as its sha256. Revoking is for the human only. A message from a chat that is not paired is
// dropped, with one `channel.unpaired` audit line per chat per hour. Every pairing and revoke is audited.
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";
import type { PairingCodes } from "./phones.ts";
import { forgetAlertChat } from "./repo-alert-chats.ts";

export const CHATS_DOC = "chats";
export const MAX_CHATS = 10;
export const UNPAIRED_QUIET_MS = 60 * 60_000;

const Channel = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
const ChatId = z.union([z.string().min(1).max(100), z.number().int()]).transform(String);
const Hash = z.string().regex(/^[0-9a-f]{64}$/);
const Item = z.object({ id: z.string().uuid(), channel: Channel, chatHash: Hash, name: z.string().min(1).max(60), paired: z.string(), revoked: z.string().optional() }).strict();
const Doc = z.object({ v: z.literal(1), items: z.array(Item).max(200) });
type Item = z.infer<typeof Item>;

/** A paired chat as the screen sees it: never the service's chat id. */
export type Chat = Item;

const sha = (text: string): string => createHash("sha256").update(text).digest("hex");
const hashOf = (channel: string, chat: string): string => sha(`${channel}\n${chat}`);
const audit = (home: string, actor: string, action: string, detail: Record<string, unknown>, now: Date, target?: string): void => {
  new AuditLog(home).append({ actor, action, ...(target === undefined ? {} : { target }), detail }, { at: now });
};

function items(home: string): Item[] {
  const raw = readDoc(home, CHATS_DOC);
  if (raw === undefined) return [];
  const parsed = Doc.safeParse(raw);
  if (!parsed.success) throw new Error(`the chats file is damaged: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  return parsed.data.items;
}

function save(home: string, list: Item[]): void {
  const doc: { v: 1; items: Item[] } = { v: 1, items: list };
  writeDoc(home, CHATS_DOC, doc);
}

/** Every chat, newest last. */
export function listChats(home: string): Chat[] {
  return items(home);
}

/** The live paired chat for this channel and service chat id, or undefined. */
export function chatFor(home: string, channel: unknown, chat: unknown): Chat | undefined {
  const c = Channel.safeParse(channel);
  const id = ChatId.safeParse(chat);
  if (!c.success || !id.success) return undefined;
  const h = hashOf(c.data, id.data);
  return items(home).find((i) => i.channel === c.data && i.chatHash === h && i.revoked === undefined);
}

/** Pair the chat whose message text is the live code. Undefined when the text is not that code.
 *  A chat already paired on this channel stays as it is. */
export function pairChat(home: string, codes: PairingCodes, input: { channel: unknown; chat: unknown; text: unknown }, now: Date = new Date()): Chat | undefined {
  const channel = Channel.safeParse(input.channel);
  const chat = ChatId.safeParse(input.chat);
  if (!channel.success || !chat.success || typeof input.text !== "string") return undefined;
  if (!codes.use(input.text.trim(), now)) return undefined;
  const known = chatFor(home, channel.data, chat.data);
  if (known !== undefined) return known;
  const list = items(home);
  if (list.filter((i) => i.revoked === undefined).length >= MAX_CHATS) {
    audit(home, "zenarch", "chat.refused", { action: "pair", reason: `at most ${MAX_CHATS} paired chats` }, now);
    return undefined;
  }
  const h = hashOf(channel.data, chat.data);
  const item: Item = { id: randomUUID(), channel: channel.data, chatHash: h, name: `${channel.data} chat ${h.slice(0, 6)}`, paired: now.toISOString() };
  save(home, [...list, item]);
  audit(home, `channel:${item.channel}`, "chat.pair", { channel: item.channel, chat: h }, now, item.id);
  return item;
}

/** Revoke a chat for the human. Twice is a no-op; an unknown id throws. */
export function revokeChat(home: string, source: Source, id: string, now: Date = new Date()): Chat {
  if (source.kind !== "human") {
    audit(home, source.kind, "chat.refused", { action: "revoke", reason: "only the human revokes a chat" }, now, id);
    throw new Error(`only the human may revoke a chat, not ${source.kind}`);
  }
  const list = items(home);
  const item = list.find((i) => i.id === id);
  if (item === undefined) throw new Error("unknown chat");
  if (item.revoked !== undefined) return item;
  item.revoked = now.toISOString();
  save(home, list);
  forgetAlertChat(home, id); // the alerts chat id goes with the chat (P5-075)
  audit(home, "human", "chat.revoke", { channel: item.channel, chat: item.chatHash }, now, id);
  return item;
}

/** Drops of messages from chats that are not paired: one audit line per chat per hour. Memory only. */
export class UnpairedLog {
  readonly #last = new Map<string, number>();

  /** Record a dropped message; true when this drop was audited. */
  drop(home: string, channel: string, chat: unknown, now: Date = new Date()): boolean {
    const id = ChatId.safeParse(chat);
    const h = hashOf(channel, id.success ? id.data : "");
    const last = this.#last.get(h);
    if (last !== undefined && now.getTime() - last < UNPAIRED_QUIET_MS) return false;
    if (this.#last.size >= 1000) this.#last.clear();
    this.#last.set(h, now.getTime());
    audit(home, `channel:${channel}`, "channel.unpaired", { channel, chat: h }, now);
    return true;
  }
}
