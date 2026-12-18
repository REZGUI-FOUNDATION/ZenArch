// The cockpit chat store (#115). One folder per Claude Code session: <home>/chat/<sessionId>/
//   link.json    who listens (written by the MCP process, removed on exit)
//   inbox.jsonl  board -> Claude, written only by the server
//   outbox.jsonl Claude -> board, written only by the MCP process
import { randomUUID } from "node:crypto";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, rmSync, writeFileSync, fstatSync } from "node:fs";
import { resolveInside } from "./paths.ts";
import { replaceFile } from "../sensors/replace-file.mjs";

export const MAX_TEXT = 16_000; // a plan of 20 steps answered through zenarch_reply fits (P7-092)
const SESSION_ID = /^[A-Za-z0-9_-]{1,128}$/;

export interface ChatMessage {
  id: string;
  /** "in" = board to Claude, "out" = Claude to board. */
  dir: "in" | "out";
  text: string;
  at: string;
  replyTo?: string;
  /** Files attached to an inbox message (#142): metadata only, never a path or content. */
  files?: ChatFile[];
  /** Written by ZenArch itself, not by a model or the human (P6-128). Old readers ignore it. */
  from?: "zenarch";
  /** The reply stopped before its end (Stop, the silence limit or a crash): what arrived, kept; the page offers Continue. */
  cut?: true;
  /** What a screen draws for a message from ZenArch. `text` is always a plain-words copy of it. */
  data?: ChatData;
}

/** The check ZenArch posts after a connect: one row per part, made by code, never by the model. */
export interface ChatData {
  kind: "check";
  rows: { id: string; state: "ok" | "weak" | "broken" | "off"; more?: string }[];
}

export interface ChatFile {
  id: string;
  name: string;
  size: number;
  kind: "image" | "text" | "file";
}

export interface ChatLink {
  sessionId: string;
  pid: number;
  cwd: string;
  startedAt: string;
}

export function isValidSessionId(id: unknown): id is string {
  return typeof id === "string" && SESSION_ID.test(id);
}

function dir(home: string, sessionId: string): string {
  if (!isValidSessionId(sessionId)) throw new Error("invalid session id");
  return resolveInside(home, `chat/${sessionId}`);
}

function file(home: string, sessionId: string, name: string): string {
  dir(home, sessionId);
  return resolveInside(home, `chat/${sessionId}/${name}`);
}

function checkText(text: string): void {
  if (typeof text !== "string" || text.trim() === "") throw new Error("text is empty");
  if (text.length > MAX_TEXT) throw new Error(`text is over ${MAX_TEXT} characters`);
}

export function writeLink(home: string, link: ChatLink): void {
  mkdirSync(dir(home, link.sessionId), { recursive: true, mode: 0o700 });
  // Write a temporary file, then rename it: a reader never sees link.json empty or half written (#356).
  const target = file(home, link.sessionId, "link.json");
  const temp = `${target}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(link), { mode: 0o600 });
  replaceFile(temp, target);
}

export function removeLink(home: string, sessionId: string): void {
  rmSync(file(home, sessionId, "link.json"), { force: true });
}

export function readLink(home: string, sessionId: string): ChatLink | undefined {
  try {
    const link = JSON.parse(readFileSync(file(home, sessionId, "link.json"), "utf8")) as ChatLink;
    return link.sessionId === sessionId && Number.isInteger(link.pid) ? link : undefined;
  } catch {
    // silent: a link file that is not valid means no live link to that session
    return undefined;
  }
}

/** A link exists and its process runs (EPERM means it runs under another user: alive). */
export function isLive(home: string, sessionId: string): boolean {
  if (!isValidSessionId(sessionId)) return false;
  const link = readLink(home, sessionId);
  if (link === undefined) return false;
  try {
    process.kill(link.pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function listLiveChats(home: string): string[] {
  const root = resolveInside(home, "chat");
  if (!existsSync(root)) return [];
  return readdirSync(root).filter((id) => isValidSessionId(id) && isLive(home, id)).sort();
}

function append(home: string, sessionId: string, name: string, message: ChatMessage): ChatMessage {
  mkdirSync(dir(home, sessionId), { recursive: true, mode: 0o700 });
  appendFileSync(file(home, sessionId, name), `${JSON.stringify(message)}\n`, { mode: 0o600 });
  return message;
}

/** Board to Claude. Called only by the server. */
export function appendInbox(home: string, sessionId: string, text: string, id: string = randomUUID(), files?: ChatFile[]): ChatMessage {
  checkText(text);
  const message: ChatMessage = { id, dir: "in", text, at: new Date().toISOString() };
  if (files !== undefined && files.length > 0) message.files = files;
  return append(home, sessionId, "inbox.jsonl", message);
}

/** Claude to board. Called only by the MCP process. */
export function appendOutbox(home: string, sessionId: string, replyTo: string | undefined, text: string, mark: { cut?: true } = {}): ChatMessage {
  checkText(text);
  const message: ChatMessage = { id: randomUUID(), dir: "out", text, at: new Date().toISOString() };
  if (replyTo !== undefined && replyTo !== "") message.replyTo = replyTo;
  if (mark.cut === true) message.cut = true;
  return append(home, sessionId, "outbox.jsonl", message);
}

/** A message that ZenArch writes itself, into the outbox (P6-128). Its `from` is what keeps a model from taking it for its own words. */
export function appendFromZenarch(home: string, sessionId: string, text: string, data: ChatData): ChatMessage {
  checkText(text);
  return append(home, sessionId, "outbox.jsonl", { id: randomUUID(), dir: "out", text, at: new Date().toISOString(), from: "zenarch", data });
}

function parseLines(text: string): ChatMessage[] {
  const parts = text.split("\n");
  parts.pop(); // the last piece is empty or a torn line
  const out: ChatMessage[] = [];
  for (const line of parts) {
    try {
      const m = JSON.parse(line) as ChatMessage;
      if (typeof m.id === "string" && typeof m.text === "string" && typeof m.at === "string" && (m.dir === "in" || m.dir === "out")) out.push(m);
    } catch {
      // silent: skip a bad line
    }
  }
  return out;
}

function readAll(home: string, sessionId: string, name: string): ChatMessage[] {
  try {
    return parseLines(readFileSync(file(home, sessionId, name), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

/** Both files merged, oldest first (by `at`, then inbox before outbox, then file order); the newest `limit`. */
export function readMessages(home: string, sessionId: string, limit = 200, includeHidden = false): ChatMessage[] {
  const all = [...readAll(home, sessionId, "inbox.jsonl"), ...readAll(home, sessionId, "outbox.jsonl")]
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (a.m.at < b.m.at ? -1 : a.m.at > b.m.at ? 1 : a.i - b.i))
    .map((x) => x.m);
  // The link check and its answer (chat-ready.ts) are not part of the conversation.
  return (includeHidden ? all : all.filter((m) => !(m.dir === "in" ? m.text.startsWith("ZenArch link check.") : m.text.startsWith("ZENARCH-CHECK-")))).slice(-limit);
}

/** Complete inbox lines from `byteOffset`; nextOffset stops before a torn last line. */
export function readInboxFrom(home: string, sessionId: string, byteOffset: number): { messages: ChatMessage[]; nextOffset: number } {
  let fd: number;
  try {
    fd = openSync(file(home, sessionId, "inbox.jsonl"), "r");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { messages: [], nextOffset: byteOffset };
    throw e;
  }
  try {
    const size = fstatSync(fd).size;
    if (size <= byteOffset) return { messages: [], nextOffset: byteOffset };
    const buf = Buffer.alloc(size - byteOffset);
    readSync(fd, buf, 0, buf.length, byteOffset);
    const end = buf.lastIndexOf(0x0a) + 1;
    if (end === 0) return { messages: [], nextOffset: byteOffset };
    return { messages: parseLines(buf.subarray(0, end).toString("utf8")), nextOffset: byteOffset + end };
  } finally {
    closeSync(fd);
  }
}
