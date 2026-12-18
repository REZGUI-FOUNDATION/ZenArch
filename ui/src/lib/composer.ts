// Pure helpers for the chat composer (#142): drafts per target, text direction, send rules, key handling.
// No DOM here except the optional sessionStorage, which is always wrapped in try/catch.
import { CHAT_MAX } from "./chat.ts";

/** The local model has threads (newchat.ts): `{ thread }` is one of them, "local" the default one. */
export type Target = "local" | { session: string } | { thread: string };

export const DRAFT_STORE = "zenarch.drafts";
export const MAX_DRAFTS = 20;
/** A reply is "awaited" for this long after the board's message. */
export const WAIT_MS = 10 * 60_000;

export function draftKey(target: Target): string {
  if (target === "local") return "local";
  return "thread" in target ? `local:${target.thread}` : `s:${target.session}`;
}

const drafts = new Map<string, string>();
let loaded = false;

function store(): Storage | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    // silent: no storage: drafts stay in memory
    return undefined;
  }
}

function load(s: Storage | undefined): void {
  if (loaded) return;
  loaded = true;
  try {
    const v: unknown = JSON.parse(s?.getItem(DRAFT_STORE) ?? "{}");
    if (typeof v !== "object" || v === null) return;
    for (const [k, text] of Object.entries(v)) if (typeof text === "string" && text !== "") drafts.set(k, text.slice(0, CHAT_MAX));
  } catch {
    // silent: a broken store is the same as no drafts
  }
}

export function getDraft(key: string, s: Storage | undefined = store()): string {
  load(s);
  return drafts.get(key) ?? "";
}

export function setDraft(key: string, text: string, s: Storage | undefined = store()): void {
  load(s);
  drafts.delete(key);
  if (text !== "") drafts.set(key, text.slice(0, CHAT_MAX));
  while (drafts.size > MAX_DRAFTS) drafts.delete(drafts.keys().next().value as string);
  try {
    s?.setItem(DRAFT_STORE, JSON.stringify(Object.fromEntries(drafts)));
  } catch {
    // silent: storage full or blocked: the in-memory drafts still work
  }
}

/** Test helper: forget everything held in memory. */
export function resetDrafts(): void {
  drafts.clear();
  loaded = false;
}

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/u;

/** Direction by the first strong character: Arabic/Hebrew rtl, any other letter ltr, none "auto". */
export function textDir(text: string): "rtl" | "ltr" | "auto" {
  for (const ch of text) {
    if (RTL.test(ch)) return "rtl";
    if (/\p{L}/u.test(ch)) return "ltr";
  }
  return "auto";
}

export function canSend(s: { text: string; busy: boolean; capable: boolean; files?: number; blocked?: boolean }): boolean {
  const n = s.text.trim().length;
  return s.capable && !s.busy && s.blocked !== true && (n > 0 || (s.files ?? 0) > 0) && s.text.length <= CHAT_MAX;
}

/** True when the newest "in" message has no later "out" message and is under 10 minutes old. */
export function isWaiting(messages: readonly { dir: "in" | "out"; at: string }[], now: number): boolean {
  let newestIn = -Infinity;
  let newestOut = -Infinity;
  for (const m of messages) {
    const t = Date.parse(m.at);
    if (Number.isNaN(t)) continue;
    if (m.dir === "in") newestIn = Math.max(newestIn, t);
    else newestOut = Math.max(newestOut, t);
  }
  return newestIn > newestOut && now - newestIn < WAIT_MS;
}

export interface KeyEvent { key: string; shiftKey: boolean; isComposing: boolean; ctrlKey: boolean; metaKey: boolean }

/** Enter and Ctrl/Cmd+Enter send, Shift+Enter is a new line, IME composition never sends. */
export function keyAction(e: KeyEvent): "send" | "newline" | "none" {
  if (e.key !== "Enter" || e.isComposing) return "none";
  if (e.ctrlKey || e.metaKey) return "send";
  return e.shiftKey ? "newline" : "send";
}

/** The project name under the box (P1-033): the last part of a folder path, Windows or POSIX. Pure. */
export function projectName(cwd: string | null): string | null {
  if (cwd === null) return null;
  return cwd.split(/[\\/]+/).filter(Boolean).at(-1) ?? null;
}

/** The box after a send ends (P6-163): it was cleared when the send started; a failed send puts `sent` back unless the board typed something new meanwhile. */
export function boxAfterSend(now: string, sent: string, ok: boolean): string {
  return ok || now !== "" ? now : sent;
}
