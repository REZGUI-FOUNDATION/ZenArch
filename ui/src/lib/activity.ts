// The Activity panel (#88): GET /api/activity items in words. Pure. The shape mirrors
// src/server/activity-route.ts; test/ui-activity.test.ts keeps them in step.
import type { Key } from "./i18n.ts";

export interface ActivityItem { ts: string; kind: string; session?: string; project?: string; tool?: string; file?: string }

const WORDS: Record<string, Key> = {
  "session-start": "act.start", prompt: "act.prompt", tool: "act.tool", "tool-failed": "act.toolFailed", "file-change": "act.file",
  ask: "act.ask", stop: "act.stop", "stop-failed": "act.stopFailed", "session-end": "act.end",
};

export interface Line { key: string; ts: string; who: string; word: Key; vars: Record<string, string>; hot: boolean }

/** One line per item the UI knows; unknown kinds are left out rather than guessed. */
export function toLines(items: readonly ActivityItem[]): Line[] {
  const out: Line[] = [];
  items.forEach((x, i) => {
    const word = WORDS[x.kind];
    if (word === undefined) return;
    out.push({
      key: `${x.ts}:${i}`, ts: x.ts, who: x.project ?? x.session ?? "?", word,
      vars: { tool: x.tool ?? "", file: x.file ?? "" }, hot: x.kind === "ask",
    });
  });
  return out;
}

/** The items from JSON, or undefined when the answer is not a feed. */
export function parseActivity(value: unknown): ActivityItem[] | undefined {
  const items = (value as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return undefined;
  return items.filter((x): x is ActivityItem => typeof x === "object" && x !== null && typeof x.ts === "string" && typeof x.kind === "string");
}
