// How many permission requests were answered from ZenArch (P2-045): the phase 2 exit condition asks that
// 100% of the requests in watched sessions go through Needs you for a week. Requests come from the journal
// (`hook.permission-request`, written by the observer hook); answers from the audit log (`decision.answer`).
// Pure: records and entries come in as arguments. It never invents a number: no requests, no share.
import type { AuditEntry } from "./audit.ts";
import type { JournalRecord } from "./journal.ts";

export interface DecisionShare {
  from: string;
  to: string;
  /** Permission requests the observer hook recorded in the window. */
  requests: number;
  /** Answers sent from ZenArch in the window, by behavior. */
  answered: number;
  allowed: number;
  denied: number;
  /** answered / requests in percent, one decimal; null when there was no request. */
  sharePct: number | null;
}

function inside(ts: string, fromMs: number, toMs: number): boolean {
  const t = Date.parse(ts);
  return t >= fromMs && t <= toMs;
}

export function decisionShare(records: Iterable<JournalRecord>, audit: Iterable<AuditEntry>, from: Date, to: Date): DecisionShare {
  const fromMs = from.getTime();
  const toMs = to.getTime();
  let requests = 0;
  for (const r of records) if (r.type === "hook.permission-request" && r.source === "claude-code" && inside(r.ts, fromMs, toMs)) requests++;
  let allowed = 0;
  let denied = 0;
  for (const e of audit) {
    if (e.action !== "decision.answer" || !inside(e.ts, fromMs, toMs)) continue;
    const behavior = (e.detail as { behavior?: unknown } | undefined)?.behavior;
    if (behavior === "allow") allowed++;
    else if (behavior === "deny") denied++;
  }
  const answered = allowed + denied;
  const sharePct = requests === 0 ? null : Math.round((answered / requests) * 1000) / 10;
  return { from: from.toISOString(), to: to.toISOString(), requests, answered, allowed, denied, sharePct };
}
