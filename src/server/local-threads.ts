// Local model threads (#162). Thread id "default" lives in the existing chat/_local/ (no migration);
// any other id t (8 to 32 lowercase letters or digits) lives in chat/_local_<t>/, same JSONL format.
import { existsSync, readdirSync } from "node:fs";
import { readMessages } from "../core/chat.ts";
import { resolveInside } from "../core/paths.ts";

export const LOCAL = "_local";
export const DEFAULT_THREAD = "default";
const THREAD_ID = /^[a-z0-9]{8,32}$/;

export function isThreadId(id: unknown): id is string {
  return id === DEFAULT_THREAD || (typeof id === "string" && THREAD_ID.test(id));
}

/** The chat store session id of a thread. */
export function threadSession(thread: string): string {
  return thread === DEFAULT_THREAD ? LOCAL : `${LOCAL}_${thread}`;
}

export interface ThreadInfo {
  id: string;
  title: string;
  at: string;
  count: number;
}

/** Threads that have messages, newest (last message) first. */
export function listThreads(home: string): ThreadInfo[] {
  const root = resolveInside(home, "chat");
  if (!existsSync(root)) return [];
  const out: ThreadInfo[] = [];
  for (const name of readdirSync(root)) {
    const id = name === LOCAL ? DEFAULT_THREAD : name.startsWith(`${LOCAL}_`) ? name.slice(LOCAL.length + 1) : undefined;
    if (id === undefined || !isThreadId(id) || id === DEFAULT_THREAD && name !== LOCAL) continue;
    const messages = readMessages(home, name, Number.MAX_SAFE_INTEGER);
    const last = messages[messages.length - 1];
    if (last === undefined) continue;
    const first = messages.find((m) => m.dir === "in");
    out.push({ id, title: (first?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 60), at: last.at, count: messages.length });
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
