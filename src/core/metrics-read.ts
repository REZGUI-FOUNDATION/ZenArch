// Gathers what `metrics.ts` needs from a data home (P6-155): the audit log, the chat, the tasks and receipts, the
// repair incidents of the journal and, when it exists, the result of the last guard run. Read only; a part that cannot
// be read counts as empty, which makes its number "not enough yet" and never invents one.
import { existsSync, readFileSync } from "node:fs";

import { auditBetween } from "./audit-read.ts";
import { readMessages } from "./chat.ts";
import { Journal, splitLines } from "./journal.ts";
import { buildMetrics } from "./metrics.ts";
import type { MetricsInput, MetricsView, SessionSignals, TaskFact } from "./metrics.ts";
import { resolveInside } from "./paths.ts";
import { INCIDENT } from "./repair/incident.ts";
import { hasProof, readReceipts } from "./receipts.ts";
import { readTasks } from "./tasks.ts";

/** The chat thread of the cockpit's local model (src/server/local-threads.ts, LOCAL). */
const LOCAL_THREAD = "_local";
/** Where the last run of the guard suite writes its result: { v: 1, at, tried, refused }. Nothing writes it yet (TODO: scripts/guard-check.mjs). */
export const GUARD_RESULT = "control/guard-check.json";

function safe<T>(read: () => T, fallback: T): T {
  try {
    return read();
  } catch {
    // silent: a part that cannot be read makes its number "not enough yet"; the Health page and `zenarch repair` say what is damaged
    return fallback;
  }
}

function taskFacts(home: string): TaskFact[] {
  const receipts = safe(() => readReceipts(home).receipts, []);
  return safe(() => readTasks(home).tasks, []).map((t) => {
    const mine = receipts.filter((r) => r.task === t.id);
    const lastReview = mine.filter((r) => r.review?.verdict !== undefined).sort((a, b) => (a.at < b.at ? -1 : 1)).at(-1);
    return { done: t.status === "done", noEvidence: t.noEvidence === true, proof: mine.some((r) => hasProof(r.proof)) && lastReview?.review?.verdict !== "fail" };
  });
}

/** One entry per incident id; sound when one of its records says `repaired`. Only the lines that name the type are parsed. */
export function incidentFacts(home: string): { incident: string; sound: boolean }[] {
  const byId = new Map<string, boolean>();
  const journal = new Journal(home);
  for (const day of safe(() => journal.days(), [])) {
    const text = safe(() => readFileSync(resolveInside(home, `events/${day}.jsonl`), "utf8"), "");
    for (const line of splitLines(text).lines) {
      if (!line.includes(`"${INCIDENT}"`)) continue;
      const d = safe(() => (JSON.parse(line) as { type?: string; data?: { incident?: unknown; result?: unknown } }), {});
      if (d.type !== INCIDENT || typeof d.data?.incident !== "string") continue;
      byId.set(d.data.incident, byId.get(d.data.incident) === true || d.data.result === "repaired");
    }
  }
  return [...byId].map(([incident, sound]) => ({ incident, sound }));
}

export function guardFacts(home: string): MetricsInput["guard"] {
  return safe(() => {
    const file = resolveInside(home, GUARD_RESULT);
    if (!existsSync(file)) return undefined;
    const d = JSON.parse(readFileSync(file, "utf8")) as { v?: unknown; tried?: unknown; refused?: unknown };
    const ok = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
    return d.v === 1 && ok(d.tried) && ok(d.refused) && d.refused <= d.tried ? { tried: d.tried, refused: d.refused } : undefined;
  }, undefined);
}

/** How many recent days of the journal the unknown-time number reads, to stay light on a weak PC. */
export const SIGNAL_DAYS = 7;

/** The signal times of each interactive session in the last SIGNAL_DAYS days of the journal, and whether it ended (P6-152). */
export function sessionSignals(home: string): SessionSignals[] {
  const bySession = new Map<string, { times: string[]; ended: boolean }>();
  const journal = new Journal(home);
  for (const day of safe(() => journal.days(), []).slice(-SIGNAL_DAYS)) {
    const text = safe(() => readFileSync(resolveInside(home, `events/${day}.jsonl`), "utf8"), "");
    for (const line of splitLines(text).lines) {
      if (!line.includes('"claude-code"')) continue;
      const d = safe(() => JSON.parse(line) as { ts?: unknown; type?: unknown; source?: unknown; data?: { session_id?: unknown; hook_event_name?: unknown } }, {});
      if (d.source !== "claude-code" || typeof d.type !== "string" || !d.type.startsWith("hook.")) continue;
      const id = d.data?.session_id;
      if (typeof id !== "string" || id === "" || typeof d.ts !== "string") continue;
      const row = bySession.get(id) ?? { times: [], ended: false };
      row.times.push(d.ts);
      if (d.data?.hook_event_name === "SessionEnd") row.ended = true;
      bySession.set(id, row);
    }
  }
  return [...bySession.values()];
}

export function gatherMetrics(home: string): MetricsInput {
  const audit = safe(() => auditBetween(home, new Date(0), new Date(Date.now() + 86_400_000)), []);
  return {
    connects: audit.filter((e) => e.action === "assistant.connect" && (e.detail as { ok?: unknown } | undefined)?.ok === true).map((e) => e.ts),
    replies: safe(() => readMessages(home, LOCAL_THREAD, 100_000), []).filter((m) => m.dir === "out" && m.from === undefined).map((m) => m.at),
    tasks: taskFacts(home),
    decisions: audit.filter((e) => e.action === "decision.answer").length,
    sendBacks: audit.filter((e) => e.action === "review.sent-back").length,
    incidents: incidentFacts(home),
    guard: guardFacts(home),
    sessions: sessionSignals(home),
  };
}

export function readMetrics(home: string, now: Date = new Date()): MetricsView {
  return buildMetrics(gatherMetrics(home), now);
}
