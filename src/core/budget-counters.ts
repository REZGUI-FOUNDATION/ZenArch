// Counters per session for budgets (task P4-040, design docs/design/P4-006-budgets-secret-check.md).
// Pure: journal records in, one Counters per session out. Counted from hook lines only:
//   tool-calls  the PreToolUse lines of the session
//   minutes     from the session's first line (its SessionStart when there is one) to `now`
// The project is the last part of the session's folder, as in the status reducer. No agent name is
// known for an interactive session; agent companies add theirs later.
import type { Counters } from "./budgets.ts";
import type { JournalRecord } from "./journal.ts";

interface Acc { first: number; calls: number; project?: string }

function field(data: unknown, key: string): unknown {
  return typeof data === "object" && data !== null ? (data as Record<string, unknown>)[key] : undefined;
}

function projectOf(cwd: unknown): string | undefined {
  if (typeof cwd !== "string") return undefined;
  return cwd.split(/[\\/]/).filter((p) => p.length > 0).at(-1);
}

/** Counters for every session seen in the records. */
export function sessionCounters(records: readonly JournalRecord[], now: Date): Map<string, Counters> {
  const acc = new Map<string, Acc>();
  for (const r of records) {
    if (!r.type.startsWith("hook.")) continue;
    const session = field(r.data, "session_id");
    if (typeof session !== "string" || session === "") continue;
    const at = Date.parse(r.ts);
    const a = acc.get(session) ?? { first: at, calls: 0 };
    if (r.type === "hook.session-start" || at < a.first) a.first = Math.min(a.first, at);
    if (r.type === "hook.pre-tool-use") a.calls += 1;
    const project = projectOf(field(r.data, "cwd"));
    if (project !== undefined) a.project = project;
    acc.set(session, a);
  }
  const out = new Map<string, Counters>();
  for (const [session, a] of acc) {
    const minutes = Math.max(0, Math.floor((now.getTime() - a.first) / 60_000));
    out.set(session, { ...(a.project !== undefined ? { project: a.project } : {}), values: { "tool-calls": a.calls, minutes } });
  }
  return out;
}
