// The chat with a live Claude Code session (#115): the shapes of GET/POST /api/chat and the send call.
// "in" is the board's message to Claude, "out" is Claude's reply. No DOM here; text is shown as text only.

import { parseLine } from "./usage-line.ts";
import type { SessionLine } from "./usage-line.ts";
import { isUploadInfo } from "./attachments.ts";
import type { UploadInfo } from "./attachments.ts";

export const CHAT_MAX = 4000;
/** Show the counter from this length on. */
export const CHAT_WARN = 3600;
export const POLL_MS = 2000;

export interface ChatMessage {
  id: string;
  dir: "in" | "out";
  text: string;
  at: string;
  replyTo?: string;
  /** Files sent with the message (name, size and kind only). */
  files?: UploadInfo[];
  /** Written by ZenArch itself (P6-128), not by a model: its `data` is drawn as a card. */
  from?: "zenarch";
  data?: unknown;
  /** Headless Claude: the reply stopped before its end; what arrived is kept and the page offers Continue (P6-163). */
  cut?: true;
}

export function isMessage(v: unknown): v is ChatMessage {
  if (typeof v !== "object" || v === null) return false;
  const m = v as Record<string, unknown>;
  return typeof m["id"] === "string" && (m["dir"] === "in" || m["dir"] === "out") && typeof m["text"] === "string" && typeof m["at"] === "string"
    && (m["replyTo"] === undefined || typeof m["replyTo"] === "string")
    && (m["files"] === undefined || (Array.isArray(m["files"]) && m["files"].every(isUploadInfo)));
}

function json(text: string): Record<string, unknown> | undefined {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : undefined;
  } catch {
    // silent: text that is not the JSON we asked for is no answer: the caller treats it as undefined
    return undefined;
  }
}

/** Session ids with a live channel, from the body of GET /api/chat. */
export function parseLive(text: string): string[] | undefined {
  const live = json(text)?.["live"];
  return Array.isArray(live) && live.every((x) => typeof x === "string") ? (live as string[]) : undefined;
}

/** The state of each live session from GET /api/chat (chat-ready.ts): "ready" and "busy" can answer. Empty for an old server. */
export function parseStates(text: string): Record<string, string> {
  const s = json(text)?.["states"];
  if (typeof s !== "object" || s === null) return {};
  return Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v === "string")) as Record<string, string>;
}

/** True when a session proved with a round trip that Claude answers in it. */
export const canAnswer = (state: string | undefined): boolean => state === "ready" || state === "busy";

/** The sessions that can answer. An old server that sends no states: every live session. */
export function parseReady(text: string): string[] | undefined {
  const live = parseLive(text);
  if (live === undefined) return undefined;
  const states = parseStates(text);
  return Object.keys(states).length === 0 && live.length > 0 ? live : live.filter((id) => canAnswer(states[id]));
}

/** The conversation of one session, oldest first, from the body of GET /api/chat?session=. */
export function parseConversation(text: string): { live: boolean; cwd: string | null; branch: string | null; line: SessionLine | undefined; messages: ChatMessage[] } | undefined {
  const v = json(text);
  if (!v || typeof v["live"] !== "boolean" || !Array.isArray(v["messages"]) || !v["messages"].every(isMessage)) return undefined;
  const cwd = typeof v["cwd"] === "string" && v["cwd"] !== "" ? v["cwd"] : null;
  const branch = typeof v["branch"] === "string" && v["branch"] !== "" ? v["branch"] : null;
  return { live: v["live"], cwd, branch, line: parseLine(v["line"]), messages: [...(v["messages"] as ChatMessage[])].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)) };
}

export type SendResult = { ok: true; message: ChatMessage } | { ok: false; why?: string };

/** POST one message. A refusal gives the server's plain-text reason; a network failure gives no reason. */
export async function sendChat(session: string, text: string, files: string[] = [], doFetch: typeof fetch = fetch): Promise<SendResult> {
  let res: Response;
  try {
    res = await doFetch("/api/chat", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ session, text, ...(files.length > 0 ? { files } : {}) }),
    });
  } catch {
    return { ok: false };
  }
  const body = await res.text().catch(() => "");
  if (res.status === 201) {
    const message = json(body)?.["message"];
    if (isMessage(message)) return { ok: true, message };
    return { ok: false, why: "unexpected answer" };
  }
  return { ok: false, why: body.trim().slice(0, 200) || `HTTP ${res.status}` };
}

/** POST /api/chat/open-folder: open the session's working folder in the file manager (server side). */
export async function openFolder(session: string, doFetch: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; why?: string }> {
  try {
    const res = await doFetch("/api/chat/open-folder", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ session }),
    });
    if (res.ok) return { ok: true };
    const why = (await res.text().catch(() => "")).trim();
    return { ok: false, why: why.slice(0, 200) || `HTTP ${res.status}` };
  } catch {
    return { ok: false };
  }
}
