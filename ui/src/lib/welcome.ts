// Pure helpers for the first-run welcome card and the shortcuts help. No DOM here.
import type { Sitrep } from "./api.ts";
import type { Key } from "./i18n.ts";

/** True while nothing has ever shown up: no session and no agent company. */
export function isFirstRun(s: Pick<Sitrep, "sessions" | "agents">): boolean {
  return s.sessions.length === 0 && s.agents.length === 0;
}

/** True when a key press goes to something the person is typing in (input, textarea, select, contenteditable). */
export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!el) return false;
  if (el.isContentEditable === true) return true;
  const tag = (el.tagName ?? "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/** True for the "?" key (Shift+/), without Ctrl, Cmd or Alt. */
export function isHelpKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
  return e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey;
}

/** Every shortcut that exists in the UI (App.tsx, JumpBox.tsx, AssistantDrawer.tsx, CommandMap.tsx). Keys are shown as typed. */
export const SHORTCUTS: readonly { keys: readonly string[]; what: Key }[] = [
  { keys: ["Ctrl", "K"], what: "keys.jump" },
  { keys: ["?"], what: "keys.help" },
  { keys: ["Ctrl", "."], what: "keys.chat" },
  { keys: ["Esc"], what: "keys.close" },
  { keys: ["Esc"], what: "keys.chatFull" },
  { keys: ["↑", "↓"], what: "keys.pick" },
  { keys: ["Enter"], what: "keys.go" },
  { keys: ["+", "-", "0"], what: "keys.map" },
  { keys: ["[", "]", "N"], what: "keys.mapTurn" },
  { keys: ["J", "K"], what: "keys.inboxMove" },
  { keys: ["A"], what: "keys.inboxAllow" },
  { keys: ["D"], what: "keys.inboxDeny" },
];
