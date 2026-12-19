// "New chat" (#162): local model threads and the launch of a new Claude Code session. Pure helpers and the
// calls to /api/chat/launch, /api/chat/pick-folder and /api/chat/local/threads. No DOM beyond the optional
// localStorage. The browser never sends a folder path: it sends the index of a folder the server knows.
import { call, post } from "./assistant.ts";
import type { Result } from "./assistant.ts";

export const DEFAULT_THREAD = "default";
export const THREAD_KEY = "zenarch.thread";
/** The page stops waiting for a new session after this long and shows a hint. */
export const WAIT_MAX_MS = 3 * 60_000;
export const WAIT_POLL_MS = 2000;

const THREAD_ID = /^(default|[a-z0-9]{8,32})$/;
export const isThreadId = (v: unknown): v is string => typeof v === "string" && THREAD_ID.test(v);

/** A fresh local thread id: 16 lowercase hex characters. */
export function newThreadId(uuid: () => string = () => crypto.randomUUID()): string {
  return uuid().replaceAll("-", "").slice(0, 16);
}

/** The thread this browser keeps open (default when nothing valid is stored). */
export function readThread(s: Pick<Storage, "getItem"> | undefined = safeStorage()): string {
  try {
    const v = s?.getItem(THREAD_KEY);
    return isThreadId(v) ? v : DEFAULT_THREAD;
  } catch {
    return DEFAULT_THREAD;
  }
}

export function saveThread(id: string, s: Pick<Storage, "setItem"> | undefined = safeStorage()): void {
  try { s?.setItem(THREAD_KEY, id); } catch {
    // silent: blocked storage: the choice holds until the page closes
  }
}

function safeStorage(): Storage | undefined {
  try { return globalThis.localStorage; } catch {
    // silent: no storage: the choice holds until the page closes
    return undefined;
  }
}

function obj(v: unknown): Record<string, unknown> | undefined {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

export interface ThreadInfo { id: string; title: string; at: string; count: number }

/** Body of GET /api/chat/local/threads. Entries with a bad shape or id are dropped; newest first. */
export function parseThreads(v: unknown): ThreadInfo[] | undefined {
  const list = obj(v)?.["threads"];
  if (!Array.isArray(list)) return undefined;
  const out: ThreadInfo[] = [];
  for (const x of list) {
    const o = obj(x);
    if (o && isThreadId(o["id"]) && typeof o["title"] === "string" && typeof o["at"] === "string" && typeof o["count"] === "number") {
      out.push({ id: o["id"], title: o["title"], at: o["at"], count: o["count"] });
    }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

export const getThreads = (doFetch: typeof fetch = fetch): Promise<Result<ThreadInfo[]>> => call("/api/chat/local/threads", {}, parseThreads, doFetch);

export type Terminal = "wt" | "powershell" | "terminal" | "x-terminal-emulator";
const TERMINALS: readonly unknown[] = ["wt", "powershell", "terminal", "x-terminal-emulator"];

export interface LaunchInfo { folders: string[]; terminal: Terminal | null; command: string }

/** Body of GET /api/chat/launch. */
export function parseLaunchInfo(v: unknown): LaunchInfo | undefined {
  const o = obj(v);
  if (!o || !Array.isArray(o["folders"]) || !o["folders"].every((f) => typeof f === "string") || typeof o["command"] !== "string") return undefined;
  const terminal = o["terminal"] === null ? null : TERMINALS.includes(o["terminal"]) ? (o["terminal"] as Terminal) : undefined;
  return terminal === undefined ? undefined : { folders: o["folders"] as string[], terminal, command: o["command"] };
}

/** `minimized`: the window runs in the background (the allowed channel path asks nothing). `advanced`: this computer can start a
 * Claude chat only through the development path, which opens a visible terminal and starts only from "Advanced". */
export type LaunchResult = { ok: true; terminal: string; minimized: boolean } | { ok: false; copy: string } | { ok: false; advanced: true };

/** Body of POST /api/chat/launch: opened, or "no terminal here, copy this line". */
export function parseLaunchResult(v: unknown): LaunchResult | undefined {
  const o = obj(v);
  if (!o) return undefined;
  if (o["ok"] === true) return { ok: true, terminal: typeof o["terminal"] === "string" ? o["terminal"] : "", minimized: o["minimized"] === true };
  if (o["ok"] === false && o["advanced"] === true) return { ok: false, advanced: true };
  return o["ok"] === false && typeof o["copy"] === "string" ? { ok: false, copy: o["copy"] } : undefined;
}

export type PickResult = { cancelled: true } | { cancelled: false; folder: string; folders: string[] };

/** Body of POST /api/chat/pick-folder. */
export function parsePick(v: unknown): PickResult | undefined {
  const o = obj(v);
  if (!o) return undefined;
  if (o["cancelled"] === true) return { cancelled: true };
  if (typeof o["folder"] === "string" && Array.isArray(o["folders"]) && o["folders"].every((f) => typeof f === "string")) {
    return { cancelled: false, folder: o["folder"], folders: o["folders"] as string[] };
  }
  return undefined;
}

export const getLaunchInfo = (doFetch: typeof fetch = fetch): Promise<Result<LaunchInfo>> => call("/api/chat/launch", {}, parseLaunchInfo, doFetch);
export const pickFolder = (doFetch: typeof fetch = fetch): Promise<Result<PickResult>> => call("/api/chat/pick-folder", post({}), parsePick, doFetch);
/** `folder` is an index into the folders the server listed, never a path. */
/** Start a Claude Code session in a saved folder, with an optional model alias and effort level. */
export const launchChat = (folder: number, doFetch: typeof fetch = fetch, choice: { model?: string; effort?: string; mode?: string; advanced?: boolean } = {}): Promise<Result<LaunchResult>> => call("/api/chat/launch", post({ folder, ...choice }), parseLaunchResult, doFetch);

/** The first live session that was not there before the launch, or undefined. */
export function newSessionId(before: ReadonlySet<string>, live: readonly string[]): string | undefined {
  return live.find((id) => !before.has(id));
}

export type WaitState = "waiting" | "timeout";
export const waitState = (startedAt: number, now: number): WaitState => (now - startedAt >= WAIT_MAX_MS ? "timeout" : "waiting");

/** The last part of a folder path, for either kind of separator ("" when there is none). */
export function folderBase(p: string): string {
  return p.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
}

/** Name of a live session: the situation report name, else the folder name, else null (the caller shows a default). */
export function sessionName(id: string, names: ReadonlyMap<string, string>, cwd: string | null | undefined): string | null {
  const known = names.get(id);
  if (known !== undefined && known !== "") return known;
  const base = cwd ? folderBase(cwd) : "";
  return base === "" ? null : base;
}

/** The chat start line from docs/chat.md: PowerShell on Windows, POSIX shells elsewhere. */
export function chatStartLine(userAgent: string): string {
  return /Win/i.test(userAgent)
    ? "$env:ZENARCH_CHAT = '1'; claude --dangerously-load-development-channels server:zenarch"
    : "ZENARCH_CHAT=1 claude --dangerously-load-development-channels server:zenarch";
}

/**
 * What "New chat" does (P6-163). The default chat is headless (board amendment of rule 4, 18/12/2026): New chat starts a
 * fresh thread, never a terminal, and leaves a channel session that was picked. The terminal launch of a channel chat
 * stays only as an advanced item, and only while channel chats are really in use on this PC.
 */
export function newChatPlan(i: { target: "claude" | "local"; picked: string | undefined; liveChannels: number }): { leaveSession: boolean; advancedLaunch: boolean } {
  return { leaveSession: i.target === "claude" && i.picked !== undefined, advancedLaunch: i.target === "claude" && i.liveChannels > 0 };
}
