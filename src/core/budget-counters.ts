// Counters per session for budgets (task P4-040, design docs/design/P4-006-budgets-secret-check.md).
// Pure: journal records in, one Counters per session out. Counted from hook lines only:
//   tool-calls  the PreToolUse lines of the session
//   minutes     from the session's first line (its SessionStart when there is one) to `now`
// The project is the last part of the session's folder, as in the status reducer. No agent name is
// known for an interactive session; agent companies add theirs later.
// `CounterFold` keeps the sums so the server can add records as they arrive (P4-041) instead of folding the
// whole journal again at every tick; `sessionCounters` folds a list in one go.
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

/** The running sums of every session seen so far. Add records in any order; read the counters at any time. */
export class CounterFold {
  readonly #acc = new Map<string, Acc>();

  add(r: Pick<JournalRecord, "type" | "ts" | "data">): void {
    if (!r.type.startsWith("hook.")) return;
    const session = field(r.data, "session_id");
    if (typeof session !== "string" || session === "") return;
    // A line whose time cannot be read still counts as a call, but never sets the start (#784): one NaN would
    // make the minutes NaN for the whole session, and no minutes budget would ever fire. Infinity = no start yet.
    const parsed = Date.parse(r.ts);
    const at = Number.isNaN(parsed) ? Infinity : parsed;
    const a = this.#acc.get(session) ?? { first: at, calls: 0 };
    a.first = Math.min(a.first, at);
    if (r.type === "hook.pre-tool-use") a.calls += 1;
    const project = projectOf(field(r.data, "cwd"));
    if (project !== undefined) a.project = project;
    this.#acc.set(session, a);
  }

  counters(now: Date): Map<string, Counters> {
    const out = new Map<string, Counters>();
    for (const [session, a] of this.#acc) {
      const minutes = Number.isFinite(a.first) ? Math.max(0, Math.floor((now.getTime() - a.first) / 60_000)) : 0;
      out.set(session, { ...(a.project !== undefined ? { project: a.project } : {}), values: { "tool-calls": a.calls, minutes } });
    }
    return out;
  }
}

/** Counters for every session seen in the records. */
export function sessionCounters(records: readonly JournalRecord[], now: Date): Map<string, Counters> {
  const fold = new CounterFold();
  for (const r of records) fold.add(r);
  return fold.counters(now);
}
