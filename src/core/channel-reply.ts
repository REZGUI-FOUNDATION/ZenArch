// A decision answered from a paired chat (task P6-024, design docs/design/P6-020-chat-channel.md,
// "How a reply becomes an answer"). `allow ABCDEF` or `deny ABCDEF <reason>`; anything else gets the help.
// The reference is mapped to a waiting decision (channel-notice.ts) and answered with the same writeAnswer()
// as /api/decisions/answer, the audit line first, naming the channel and the paired chat. A decision of L3
// or above is never answered from a chat: a chat is one factor, and L3 needs the card and its shown effect.
// The reply goes back through the channel contract (channel.ts), as the human of that chat.
import { AuditLog } from "./audit.ts";
import { type ChannelMessage, sendToChannel } from "./channel.ts";
import { decisionForRef, decisionRefs } from "./channel-notice.ts";
import { withRisk } from "./decision-risk.ts";
import { endMovedOn } from "./decisions-moved.ts";
import { type Behavior, listPending, MAX_MESSAGE, writeAnswer } from "./decisions.ts";
import type { EventBus } from "./events.ts";
import type { ActionOutcome } from "./request-action.ts";

export const HELP = "Reply: allow REF, or deny REF reason. Anything else: open ZenArch.";
const REPLY = /^\s*(allow|deny)\s+([a-z]{6})(?:\s+([\s\S]*\S))?\s*$/i;

export type Reply = { behavior: Behavior; ref: string; reason?: string } | { help: true };

/** The reply a chat sent, or help. A reason goes with a deny only. Pure. */
export function parseReply(text: string): Reply {
  const m = REPLY.exec(text);
  if (m === null) return { help: true };
  const behavior = m[1]!.toLowerCase() as Behavior;
  const ref = m[2]!.toUpperCase();
  if (m[3] === undefined) return { behavior, ref };
  return behavior === "deny" && m[3].length <= MAX_MESSAGE ? { behavior, ref, reason: m[3] } : { help: true };
}

/** Answer the decision a paired chat's message names; returns the text to send back. */
export function answerFromChat(home: string, m: ChannelMessage, now: Date = new Date()): string {
  const reply = parseReply(m.text);
  if ("help" in reply) return HELP;
  endMovedOn(home, now);
  const pending = withRisk(listPending(home, now), home);
  const id = decisionForRef(decisionRefs(pending.map((p) => p.id)), reply.ref);
  const record = pending.find((p) => p.id === id);
  if (id === undefined || record === undefined) return `${reply.ref}: nothing waits with this reference. It was answered, or it expired.`;
  const audit = new AuditLog(home);
  const detail = { behavior: reply.behavior, source: `chat:${m.chat.id}`, channel: m.chat.channel, tool: record.tool_name, risk: record.risk };
  if (record.risk === "L3" || record.risk === "L4") {
    audit.append({ actor: "board", action: "decision.refused", target: id, detail: { ...detail, why: "L3 and above are answered in the cockpit only" } }, { at: now });
    return `${reply.ref} needs the cockpit: open ZenArch to see what it does.`;
  }
  const result = writeAnswer(home, id, reply.behavior, reply.reason, now, (r) => {
    audit.append({ actor: "board", action: "decision.answer", target: r.id, detail: { ...detail, message: reply.reason !== undefined, ...(r.session_id === undefined ? {} : { session: r.session_id }) } }, { at: now });
  });
  if (result === "ok") return `${reply.ref}: ${reply.behavior === "allow" ? "allowed" : "denied"}.`;
  if (result === "answered") return `${reply.ref} was already answered.`;
  return `${reply.ref}: nothing waits with this reference. It was answered, or it expired.`;
}

/** Answer, then send the reply to the same chat as its human. */
export function replyToChat(home: string, bus: EventBus, m: ChannelMessage, now: Date = new Date()): Promise<ActionOutcome> {
  const text = answerFromChat(home, m, now);
  return sendToChannel(home, bus, { channel: m.chat.channel, chat: m.chatId, text }, { kind: "human", id: `chat:${m.chat.id}` }, now);
}
