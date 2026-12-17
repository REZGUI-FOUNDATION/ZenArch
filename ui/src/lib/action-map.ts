// The buttons a model may suggest (P6-131, P6-136): the server's closed list of ids (src/server/assistant-toolset.ts, ACTIONS) and
// what each one does here. The page runs one only after the person presses it, through its own pages and routes; restart and
// repair ask for one confirmation first. An id that is not in the list draws nothing. Pure.
import type { Key } from "./i18n.ts";

export type ActionId = "open-health" | "open-settings" | "open-tasks" | "open-decisions" | "open-sessions" | "run-check" | "repair" | "restart" | "connect-claude";

export type Do =
  /** Go to a page of the cockpit. */
  | { kind: "page"; hash: string }
  /** Open the connect screen (its Claude tile has the plan, the backup and the undo). */
  | { kind: "connect" }
  /** A write that asks for one confirmation, then POSTs `{ confirm: true }`. */
  | { kind: "post"; path: string; ask: Key; working: Key; done: Key };

export interface Action { id: ActionId; label: Key; to: Do }

const ACTIONS: readonly Action[] = [
  { id: "open-health", label: "ch.act.open-health", to: { kind: "page", hash: "#health" } },
  { id: "open-settings", label: "ch.act.open-settings", to: { kind: "page", hash: "#settings" } },
  { id: "open-tasks", label: "ch.act.open-tasks", to: { kind: "page", hash: "#tasks" } },
  { id: "open-decisions", label: "ch.act.open-decisions", to: { kind: "page", hash: "#needs" } },
  { id: "open-sessions", label: "ch.act.open-sessions", to: { kind: "page", hash: "#sessions" } },
  // The Health page reads every check when it opens: "run the check" is going there.
  { id: "run-check", label: "ch.act.run-check", to: { kind: "page", hash: "#health" } },
  { id: "repair", label: "ch.act.repair", to: { kind: "post", path: "/api/policy/repair/run", ask: "ch.act.ask.repair", working: "ch.h.repairing", done: "ch.h.repaired" } },
  { id: "restart", label: "ch.act.restart", to: { kind: "post", path: "/api/restart", ask: "ch.act.ask.restart", working: "ch.h.restarting", done: "ch.act.back" } },
  { id: "connect-claude", label: "ch.act.connect-claude", to: { kind: "connect" } },
];

/** The action of an id from the stream, or undefined for an id we do not know: then nothing is drawn. */
export const actionOf = (id: string): Action | undefined => ACTIONS.find((a) => a.id === id);
export const ACTION_IDS: readonly string[] = ACTIONS.map((a) => a.id);
