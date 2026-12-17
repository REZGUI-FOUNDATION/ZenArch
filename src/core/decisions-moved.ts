// When a card has nobody behind it any more (P2-011). The agent's own prompt is on screen while the decision hook
// waits, so the human may answer there first. The card must then go, and a late answer must do nothing. Two signs:
//  - the waiting hook process is gone (Claude Code ended it);
//  - the observer recorded, after the request, that the session went on: the same call finished or was refused, or
//    the turn ended, a new prompt came or the session closed.
// The pending file is then removed. A hook that still waits sees that and ends with no output, so it decides nothing.
// Only a call with the same tool and the same input counts as "the same call": an agent can run several at once, and
// one that needed no permission must not take away the card of another.
import { closeSync, fstatSync, openSync, readSync, rmSync } from "node:fs";

import { listPending } from "./decisions.ts";
import type { PendingDecision } from "./decisions.ts";
import { resolveInside } from "./paths.ts";

/** Only the end of the day file is read: the events of the last two minutes. */
export const TAIL_BYTES = 1024 * 1024;
const CALL_ENDED = new Set(["hook.post-tool-use", "hook.post-tool-use-failure", "hook.permission-denied"]);
const TURN_ENDED = new Set(["hook.stop", "hook.stop-failure", "hook.user-prompt-submit"]);

interface Seen { ts?: unknown; type?: unknown; data?: { session_id?: unknown; agent_id?: unknown; tool_name?: unknown; tool_input?: unknown } | null }

/** True when this journal event says that the request `d` is over. Pure. */
export function endsRequest(e: Seen, d: PendingDecision): boolean {
  const data = e.data;
  if (typeof e.type !== "string" || typeof e.ts !== "string" || data === null || typeof data !== "object") return false;
  if (d.session_id === undefined || data.session_id !== d.session_id || !(Date.parse(e.ts) > Date.parse(d.ts))) return false;
  if (e.type === "hook.session-end") return true;
  // A subagent can wait while the main agent goes on, so its request ends only with itself.
  if (d.agent_id !== undefined && e.type === "hook.subagent-stop") return data.agent_id === d.agent_id;
  if (d.agent_id === undefined && TURN_ENDED.has(e.type)) return true;
  return CALL_ENDED.has(e.type) && data.tool_name === d.tool_name && JSON.stringify(data.tool_input ?? null) === JSON.stringify(d.tool_input);
}

/** The last bytes of a file, and its size; empty when it is not there. */
function tail(file: string): string {
  let fd: number | undefined;
  try {
    fd = openSync(file, "r");
    const size = fstatSync(fd).size;
    const buffer = Buffer.alloc(Math.min(size, TAIL_BYTES));
    return buffer.toString("utf8", 0, readSync(fd, buffer, 0, buffer.length, size - buffer.length));
  } catch {
    return "";
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** False only when the system says that no such process exists. */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0); // signal 0 sends nothing
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

/** Remove the requests that nobody waits for; returns how many. With no card open it reads one folder and nothing else. */
export function endMovedOn(home: string, now: Date = new Date(), isAlive: (pid: number) => boolean = alive): number {
  const waiting = listPending(home, now);
  if (waiting.length === 0) return 0;
  const days = new Set([waiting[0]!.ts.slice(0, 10), now.toISOString().slice(0, 10)].filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)));
  const sessions = waiting.flatMap((d) => (d.session_id === undefined ? [] : [d.session_id]));
  const events: Seen[] = [];
  for (const day of days) {
    for (const line of tail(resolveInside(home, `events/${day}.jsonl`)).split("\n")) {
      if (!sessions.some((s) => line.includes(s))) continue;
      try {
        events.push(JSON.parse(line) as Seen);
      } catch {
        // silent: a torn or cut line
      }
    }
  }
  let ended = 0;
  for (const d of waiting) {
    if ((d.pid === undefined || isAlive(d.pid)) && !events.some((e) => endsRequest(e, d))) continue;
    rmSync(resolveInside(home, `decisions/pending/${d.id}.json`), { force: true });
    ended++;
  }
  return ended;
}
