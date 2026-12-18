// The messages typed while a reply runs (P6-163, audit item 2.2): kept in the page, in order, per chat, and sent one by one
// when the reply ends. Pure: no DOM, no timer.

export interface Queued { id: string; key: string; text: string; files: string[] }

/** At most this many messages wait at once in a chat: enough for a thought, never a flood of runs. */
export const MAX_QUEUED = 5;
/** After the server said "busy" (another tab or a plan run took the slot), the next try waits this long. */
export const BUSY_RETRY_MS = 4000;

/** Add at the end, or at the front (a message the server sent back as busy keeps its place). Full: unchanged. */
export function enqueue(q: readonly Queued[], item: Queued, first = false): Queued[] {
  if (q.filter((i) => i.key === item.key).length >= MAX_QUEUED) return [...q];
  return first ? [item, ...q] : [...q, item];
}

/** The next message of one chat, oldest first. */
export const nextFor = (q: readonly Queued[], key: string): Queued | undefined => q.find((i) => i.key === key);

export const without = (q: readonly Queued[], id: string): Queued[] => q.filter((i) => i.id !== id);

/** True when one more message can wait in this chat. */
export const roomFor = (q: readonly Queued[], key: string): boolean => q.filter((i) => i.key === key).length < MAX_QUEUED;

/** What the page does when a send ends. Only a message that never reached the server becomes a failed bubble with Retry and
 *  Edit. A typed message that went clears its attachments; a waiting message that went leaves nothing behind (19/12/2026: it
 *  came back as a "Not sent" copy after it was sent and answered). */
export function afterSend(sent: boolean, queued: boolean): "failed" | "clear" | "none" {
  if (!sent) return "failed";
  return queued ? "none" : "clear";
}
