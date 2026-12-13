// The needs-you list: the sessions that wait for the human, oldest first. Pure; the caller passes `now`.

import type { SessionRow } from "./status.ts";

export interface NeedsYouItem {
  session: string;
  project?: string;
  reason: "permission" | "elicitation" | "input" | "idle-prompt";
  tool?: string;
  message?: string;
  /** When the wait began (ISO). */
  since: string;
  /** Milliseconds from `since` to `now`, never negative. */
  waitingMs: number;
}

/** The needs-you item of one row, or undefined when it does not wait for the human or has ended. */
export function needsYouItem(row: SessionRow, now: Date): NeedsYouItem | undefined {
  if (row.ended || !row.needsYou) return undefined;
  const n = row.needsYou;
  const item: NeedsYouItem = { session: row.session, reason: n.reason, since: n.since, waitingMs: Math.max(0, now.getTime() - Date.parse(n.since)) };
  if (row.project !== undefined) item.project = row.project;
  if (n.tool !== undefined) item.tool = n.tool;
  if (n.message !== undefined) item.message = n.message;
  return item;
}

/** Rows that wait for the human and are not ended, oldest wait first. */
export function needsYouList(rows: SessionRow[], now: Date): NeedsYouItem[] {
  const items: NeedsYouItem[] = [];
  for (const row of rows) {
    const item = needsYouItem(row, now);
    if (item) items.push(item);
  }
  return items.sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));
}
