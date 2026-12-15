// The channel contract of `adapter-bot` plugins (task P6-022, design docs/design/P6-020-chat-channel.md).
// In: a plugin emits `channel.message`; it is an event and never acts. A paired chat's message goes to the
// caller labelled S2; the live pairing code pairs its chat; anything else is dropped and audited (chats.ts).
// Out: a message to a chat is the action `channel.send` (send-message, L2) through requestAction, so the
// policy engine and the audit log see it first; then the send gate for `channel:<name>` (ceiling S1); only
// then the bus event `channel.send.<name>`, which only that channel's plugin subscribes to. A plugin never
// sends anything the core did not hand it.
import { z } from "zod";

import { CHANNEL_NAME, MAX_CHANNEL_TEXT } from "./actions.ts";
import { type Chat, chatFor, pairChat, UnpairedLog } from "./chats.ts";
import type { Source } from "./control.ts";
import { defineEvent, type Disposer, type EventBus, type EventDef } from "./events.ts";
import type { PairingCodes } from "./phones.ts";
import { type ActionOutcome, HANDLERS, type Handler, requestAction } from "./request-action.ts";
import { auditHeld, gateText } from "./send-gate.ts";
import { labelText } from "./sensitivity-rules.ts";
import { destinationFor, type Label } from "./sensitivity.ts";

const ServiceId = z.union([z.string().min(1).max(100), z.number().int()]);

/** What a channel plugin emits for each message it receives. */
export const CHANNEL_MESSAGE = defineEvent("channel.message", z.object({
  channel: z.string().regex(CHANNEL_NAME), chat: ServiceId, from: ServiceId, text: z.string().max(MAX_CHANNEL_TEXT), at: z.string().max(40),
}).strict());

export interface ChannelOut { chat: string; text: string }
const OUT = z.object({ chat: z.string().min(1).max(100), text: z.string().max(MAX_CHANNEL_TEXT) }).strict();
const outEvents = new Map<string, EventDef<ChannelOut>>();

/** The event that carries messages to one channel's plugin, and to no other. */
export function channelSendEvent(channel: string): EventDef<ChannelOut> {
  if (!CHANNEL_NAME.test(channel)) throw new Error("not a channel name");
  let def = outEvents.get(channel);
  if (def === undefined) outEvents.set(channel, (def = defineEvent(`channel.send.${channel}`, OUT)));
  return def;
}

/** The core handler of an allowed `channel.send`: paired chats only, then the send gate, then the plugin. */
export function channelSendHandler(bus: EventBus): Handler {
  return async (home, action, now) => {
    const chat = String(action.params["chat"]);
    if (chatFor(home, action.target, chat) === undefined) throw new Error("this chat is not paired");
    const destination = destinationFor(`channel:${action.target}`);
    const gated = gateText(String(action.params["text"]), "status", destination);
    if (gated.held !== undefined) auditHeld(home, destination, gated.held, { channel: action.target }, now);
    await bus.emit(channelSendEvent(action.target), { chat, text: gated.text });
    return { held: gated.held !== undefined };
  };
}

/** Send one message to a paired chat, the one way out. The text is labelled as status; a caller that
 *  passes richer content gates it first (channel-notice.ts does for titles). */
export function sendToChannel(home: string, bus: EventBus, input: { channel: string; chat: string; text: string }, source: Source, now: Date = new Date()): Promise<ActionOutcome> {
  return requestAction({ kind: "channel.send", target: input.channel, params: { chat: input.chat, text: input.text }, source }, { home, bus, now, handlers: { ...HANDLERS, "channel.send": channelSendHandler(bus) } });
}

/** A paired chat's message: the chat record, the service's own chat id (to reply), the text and its label. */
export interface ChannelMessage { chat: Chat; chatId: string; text: string; label: Label; at: string }

/** Listen to every channel: pair the chat that sends the live code, hand a paired chat's message to
 *  `onMessage`, drop the rest. Returns the disposer. */
export function listenChannels(home: string, bus: EventBus, codes: PairingCodes, onMessage: (m: ChannelMessage) => void | Promise<void>, unpaired = new UnpairedLog(), clock: () => Date = () => new Date()): Disposer {
  return bus.on(CHANNEL_MESSAGE, async (m) => {
    const known = chatFor(home, m.channel, m.chat);
    if (known !== undefined) return onMessage({ chat: known, chatId: String(m.chat), text: m.text, label: labelText(m.text, "chat"), at: m.at });
    const now = clock();
    if (pairChat(home, codes, { channel: m.channel, chat: m.chat, text: m.text }, now) === undefined) unpaired.drop(home, m.channel, m.chat, now);
  });
}
