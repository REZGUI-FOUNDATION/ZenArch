// "Chat ready" is proven by a round trip (board trial 18/12/2026: the session had started and linked, yet Claude Code never
// registered the channel, so a message sat in the inbox for ever). A link file only says that the MCP process runs.
// So ZenArch sends one short hidden check message through the inbox and marks the session ready only when the outbox
// holds the answer. State comes from these files only, never from screen text (rule 13).
//   chat/<id>/probe.json  { link, sent: [{ token, at }] }  the checks sent to the current link
// The check and its answer are hidden from the chat log (see isProbeText). Pure state function plus a small store.
import { readFileSync, writeFileSync } from "node:fs";
import { appendInbox, isLive, listLiveChats, readLink, readMessages } from "./chat.ts";
import type { ChatMessage } from "./chat.ts";
import { resolveInside } from "./paths.ts";

export const CHECK_PREFIX = "ZenArch link check.";
export const ANSWER_PREFIX = "ZENARCH-CHECK-";
/** Wait this long for the answer before the state says nobody answered. */
export const CHECK_WAIT_MS = 60_000;
/** Send a new check this often while nothing answered (the warning may be accepted late), at most MAX_CHECKS times. */
export const CHECK_EVERY_MS = 30_000;
export const MAX_CHECKS = 10;
/** A ready session that leaves a message of the board unanswered this long is busy. */
export const BUSY_MS = 60_000;

/** True for the hidden check (inbox) and its answer (outbox): the chat log never shows them. */
export function isProbeText(m: Pick<ChatMessage, "dir" | "text">): boolean {
  return m.dir === "in" ? m.text.startsWith(CHECK_PREFIX) : m.text.startsWith(ANSWER_PREFIX);
}

/** The check text for a token. */
export const checkText = (token: string): string => `${CHECK_PREFIX} Call the zenarch_reply tool now with this chat_id and exactly this text, and nothing else: ${ANSWER_PREFIX}${token}`;

export interface ProbeRecord {
  link: string;
  sent: { token: string; at: string }[];
}

export type ChatState =
  /** No live link: no session. */
  | "off"
  /** Linked, check not sent yet. */
  | "starting"
  /** Check sent, waiting for the answer. */
  | "checking"
  /** The answer came: Claude can answer in this chat. */
  | "ready"
  /** Ready before, but a message of the board has waited for an answer for BUSY_MS: the session is busy. */
  | "busy"
  /** Linked, but no check was ever answered: the channel is not registered or the warning is not accepted. */
  | "no-answer";

export interface ChatFacts {
  live: boolean;
  probe?: ProbeRecord;
  /** The link the probe must belong to (its startedAt). */
  link?: string | undefined;
  /** Tokens answered in the outbox. */
  answered: string[];
  /** Time of the oldest message of the board that no reply followed, if any. */
  waitingSince?: number;
  now: number;
}

/** The state of one session. Pure. */
export function chatState(f: ChatFacts): ChatState {
  if (!f.live) return "off";
  const sent = f.probe !== undefined && f.probe.link === f.link ? f.probe.sent : [];
  if (sent.length === 0) return "starting";
  if (sent.some((s) => f.answered.includes(s.token))) return f.waitingSince !== undefined && f.now - f.waitingSince >= BUSY_MS ? "busy" : "ready";
  return f.now - Date.parse(sent[0]!.at) < CHECK_WAIT_MS ? "checking" : "no-answer";
}

function probeFile(home: string, id: string): string {
  return resolveInside(home, `chat/${id}/probe.json`);
}

export function readProbe(home: string, id: string): ProbeRecord | undefined {
  try {
    const v = JSON.parse(readFileSync(probeFile(home, id), "utf8")) as ProbeRecord;
    return typeof v.link === "string" && Array.isArray(v.sent) ? v : undefined;
  } catch {
    // silent: no probe file yet, or a damaged one, reads as no check sent
    return undefined;
  }
}

/** The state of a session now, from its files. */
export function sessionState(home: string, id: string, now: number): ChatState {
  const live = isLive(home, id);
  if (!live) return "off";
  const messages = readMessages(home, id, 400, true);
  const answered = messages.filter((m) => m.dir === "out" && m.text.startsWith(ANSWER_PREFIX)).map((m) => m.text.slice(ANSWER_PREFIX.length).trim());
  const visible = messages.filter((m) => !isProbeText(m));
  const lastOut = visible.filter((m) => m.dir === "out").at(-1);
  const waiting = visible.find((m) => m.dir === "in" && (lastOut === undefined || m.at > lastOut.at));
  const probe = readProbe(home, id);
  return chatState({ live, link: readLink(home, id)?.startedAt, ...(probe === undefined ? {} : { probe }), answered, ...(waiting === undefined ? {} : { waitingSince: Date.parse(waiting.at) }), now });
}

/** Send one check to the live session (a new link starts a new record). Returns the token. */
export function sendProbe(home: string, id: string, now: number, force = false): string | undefined {
  const link = readLink(home, id)?.startedAt;
  if (link === undefined) return undefined;
  const old = readProbe(home, id);
  const sent = !force && old !== undefined && old.link === link ? old.sent : [];
  if (sent.length >= MAX_CHECKS) return undefined;
  const token = Math.random().toString(36).slice(2, 10);
  appendInbox(home, id, checkText(token));
  writeFileSync(probeFile(home, id), JSON.stringify({ link, sent: [...sent, { token, at: new Date(now).toISOString() }]} satisfies ProbeRecord), { mode: 0o600 });
  return token;
}

/** One round: send a check to each live session that has none, or whose last one is old and unanswered. */
export function probeTick(home: string, now: number): string[] {
  const sentTo: string[] = [];
  for (const id of listLiveChats(home)) {
    const state = sessionState(home, id, now);
    if (state === "ready" || state === "busy") continue;
    const probe = readProbe(home, id);
    const last = probe?.link === readLink(home, id)?.startedAt ? probe?.sent.at(-1) : undefined;
    if (last !== undefined && now - Date.parse(last.at) < CHECK_EVERY_MS) continue;
    if (sendProbe(home, id, now) !== undefined) sentTo.push(id);
  }
  return sentTo;
}

/** The states of every live session. */
export function chatStates(home: string, now: number): Record<string, ChatState> {
  return Object.fromEntries(listLiveChats(home).map((id) => [id, sessionState(home, id, now)]));
}

/** True when a session can answer: its check came back. A busy session still can, later. */
export const canAnswer = (s: ChatState): boolean => s === "ready" || s === "busy";

/** One live session that can answer, preferring a ready one, or undefined. */
export function readySession(home: string, now: number): string | undefined {
  const states = chatStates(home, now);
  return Object.keys(states).find((id) => states[id] === "ready") ?? Object.keys(states).find((id) => states[id] === "busy");
}
