// What headless Claude is doing now (P6-163): the `{ activity }` lines of the chat stream (src/core/claude-activity.ts) and
// the one short line the chat shows for each. While Claude thinks, a few of our own friendly lines take turns. Pure, no DOM.
import type { Key } from "./i18n.ts";

export type Activity =
  | { kind: "thinking" }
  | { kind: "writing" }
  | { kind: "tool"; tool: string; target?: string }
  | { kind: "helper" };

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** The `activity` of one stream line, or undefined when it is not one we know. */
export function parseActivity(v: unknown): Activity | undefined {
  const o = obj(v);
  const kind = o?.["kind"];
  if (kind === "thinking" || kind === "writing" || kind === "helper") return { kind };
  if (kind === "tool" && typeof o?.["tool"] === "string") return { kind, tool: o["tool"], ...(typeof o["target"] === "string" && o["target"] !== "" ? { target: o["target"] } : {}) };
  return undefined;
}

/** Our own lines while Claude thinks, in turn (rule 9: not Claude Code's own list of words). */
export const THINKING: readonly Key[] = ["work.think.1", "work.think.2", "work.think.3", "work.think.4", "work.think.5", "work.think.6"];
/** How long one thinking line stays before the next one. */
export const TURN_MS = 4000;

type Line = { key: Key; vars?: Record<string, string> };
const withTarget = (key: Key, bare: Key, target: string | undefined): Line => (target === undefined ? { key: bare } : { key, vars: { target } });

/** The line for a tool, from its name only (a fixed table) and the one short word of what it works on. */
export function toolLine(tool: string, target?: string): Line {
  switch (tool) {
    case "Read": return withTarget("work.read", "work.read.any", target);
    case "Edit": case "MultiEdit": case "NotebookEdit": return withTarget("work.edit", "work.edit.any", target);
    case "Write": return withTarget("work.write", "work.write.any", target);
    case "Bash": case "PowerShell": return { key: "work.shell" };
    case "Grep": case "Glob": return { key: "work.find" };
    case "WebSearch": return { key: "work.web" };
    case "WebFetch": return withTarget("work.fetch", "work.fetch.any", target);
    case "Task": case "Agent": return { key: "work.helper" };
    case "TodoWrite": return { key: "work.plan" };
    case "ToolSearch": return { key: "work.tools" };
  }
  const mcp = /^mcp__(.+?)__/.exec(tool);
  if (mcp) return { key: "work.mcp", vars: { tool: mcp[1]! } };
  return { key: "work.tool", vars: { tool } };
}

/** The line under the mark, or undefined when there is none to show (the words of the reply are coming). `turn` counts the
 *  thinking lines shown so far. */
export function workLine(a: Activity | undefined, turn: number): Line | undefined {
  if (a === undefined || a.kind === "thinking") return { key: turn === 0 ? "work.think" : THINKING[(turn - 1) % THINKING.length]! };
  if (a.kind === "writing") return undefined;
  if (a.kind === "helper") return { key: "work.helper" };
  return toolLine(a.tool, a.target);
}

/** After this long with nothing at all from Claude, the chat says no answer came. */
export const QUIET_MS = 60_000;
/** Nothing came for QUIET_MS: a tool may simply be long (a build, a test run); thinking or nothing at all is a real silence. */
export const quietKey = (a: Activity | undefined): Key => (a?.kind === "tool" || a?.kind === "helper" ? "work.quiet.tool" : "wait.late");
