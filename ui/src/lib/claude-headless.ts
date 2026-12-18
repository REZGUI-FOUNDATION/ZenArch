// Headless Claude on the connect screen (board amendment of rule 4, 18/12/2026): is the person's own Claude Code installed, did
// its one check answer, and the call that runs that check (POST /api/chat/claude/check). Own code, no DOM.
import { call, post } from "./assistant.ts";

export interface HeadlessState { installed: boolean; check: { ok: boolean; at: string; code?: string } | null }
export type CheckAnswer = { ok: true; thread: string } | { ok: false; code: string; error: string };

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

export function parseState(v: unknown): HeadlessState | undefined {
  const o = obj(v);
  if (o === undefined || typeof o["installed"] !== "boolean") return undefined;
  const c = obj(o["check"]);
  const check = c !== undefined && typeof c["ok"] === "boolean" && typeof c["at"] === "string" ? { ok: c["ok"], at: c["at"], ...(typeof c["code"] === "string" ? { code: c["code"] } : {}) } : null;
  return { installed: o["installed"], check };
}

export function parseCheck(v: unknown): CheckAnswer | undefined {
  const o = obj(v);
  if (o?.["ok"] === true && typeof o["thread"] === "string") return { ok: true, thread: o["thread"] };
  if (o?.["ok"] === false && typeof o["code"] === "string") return { ok: false, code: o["code"], error: typeof o["error"] === "string" ? o["error"] : "" };
  return undefined;
}

export async function fetchHeadless(doFetch: typeof fetch = fetch): Promise<HeadlessState | undefined> {
  const r = await call("/api/chat/claude/state", {}, parseState, doFetch);
  return r.ok ? r.value : undefined;
}

/** Run the one check: Claude greets, ZenArch adds its own check line, Claude becomes the assistant. Never throws. */
export async function checkHeadless(lang: string, doFetch: typeof fetch = fetch): Promise<CheckAnswer> {
  const r = await call("/api/chat/claude/check", post({ lang }), parseCheck, doFetch);
  return r.ok ? r.value : { ok: false, code: "claude-failed", error: r.error };
}

/** Where Anthropic says how to install Claude Code and sign in. */
export const CLAUDE_SETUP = "https://code.claude.com/docs/en/setup";
