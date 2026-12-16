// Sensitivity labels and the send gate (task P4-028, design docs/design/P4-004-sensitivity.md).
// Every piece of data that leaves the core names its destination; the gate compares the data's level
// with the destination's ceiling. Pure: no I/O. The gate is core, never a plugin (like the deny list).
// Fixed rule: S3 (secrets, keys, tokens) never goes to a model, local or not, whatever a ceiling says.
// The browser on 127.0.0.1 may show S3 only masked. Default ceilings (board 15/12/2026, Q3, task P4-031):
// S2 may go to the user's local model gateway and own Claude Code session; every other destination gets S1.

import { SENSITIVITY } from "./manifest.ts";

export type Level = (typeof SENSITIVITY)[number];
export interface Label { level: Level; reason: string }
export type DestinationKind = "model" | "agent-session" | "browser" | "other";
export interface Destination { id: string; kind: DestinationKind; ceiling: Level }
export type GateResult = { action: "send" } | { action: "mask"; reason: string } | { action: "hold"; reason: string };

/** Unlabelled data counts as S1 (internal). */
export const DEFAULT_LABEL: Label = Object.freeze({ level: "S1", reason: "unlabelled" });

/** The destinations wired today, with their ceilings. */
export const DESTINATIONS: Readonly<Record<string, Destination>> = Object.freeze({
  "local-model": { id: "local-model", kind: "model", ceiling: "S2" },
  "agent-session": { id: "agent-session", kind: "agent-session", ceiling: "S2" },
  "mcp-tools": { id: "mcp-tools", kind: "agent-session", ceiling: "S2" },
  browser: { id: "browser", kind: "browser", ceiling: "S3" },
  // A web push (P6-007) leaves the PC through a push service run by a browser maker: it carries nothing but public text.
  push: { id: "push", kind: "other", ceiling: "S0" },
});

/** The ceiling of any destination not in DESTINATIONS: S2 (file contents, uploads, chat text) is held there. */
export const DEFAULT_CEILING: Level = "S1";

/** A destination by id: the wired one, or a new one with the default ceiling. */
export function destinationFor(id: string, kind: DestinationKind = "other"): Destination {
  return Object.hasOwn(DESTINATIONS, id) ? DESTINATIONS[id]! : { id, kind, ceiling: DEFAULT_CEILING };
}

const rank = (level: Level) => SENSITIVITY.indexOf(level);

/** The highest label of the parts (the first one on a tie); DEFAULT_LABEL for none. */
export function highest(labels: readonly Label[]): Label {
  let top: Label = DEFAULT_LABEL;
  let seen = false;
  for (const label of labels) {
    if (!seen || rank(label.level) > rank(top.level)) top = label;
    seen = true;
  }
  return top;
}

/** May an item with this label go to this destination? */
export function gate(label: Label, destination: Destination): GateResult {
  const reason = `${label.level} (${label.reason}) to ${destination.id}`;
  if (label.level === "S3" && destination.kind === "model") return { action: "hold", reason: `${reason}: protected data never goes to a model` };
  if (label.level === "S3" && destination.kind === "browser") return { action: "mask", reason: `${reason}: shown masked` };
  if (rank(label.level) > rank(destination.ceiling)) return { action: "hold", reason: `${reason}: above the ceiling ${destination.ceiling}` };
  return { action: "send" };
}

/** The placeholder that replaces held data; it never repeats the data. */
export function heldText(label: Label): string {
  return label.level === "S3" ? "[held back: protected data]" : `[held back: ${label.level} data]`;
}
