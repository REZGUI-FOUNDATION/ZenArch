// ZenArch's numbers (P6-155, design docs/design/P6-150-honest-status.md section 3). Each one is made from the records
// of the data home and carries the number of cases it is made of; under MIN_CASES cases it is "not enough yet".
// This file is pure: `metrics-read.ts` gathers the records, this one does the sums. No number here is typed by hand
// (rule 11), none comes from the screen or from a model.

export const MIN_CASES = 5;

/** The register's quiet limit (register.ts QUIET_MS), copied so this file stays free of imports; a test keeps them equal. */
export const QUIET_LIMIT_MS = 15 * 60_000;

export const METRIC_IDS = ["first-reply", "verified-success", "human-help", "repair-success", "unknown-time", "guard-tests"] as const;
export type MetricId = (typeof METRIC_IDS)[number];

/**
 * ok: a number made of enough cases. not-enough: fewer than MIN_CASES cases. not-available: ZenArch does not record
 * what the number needs yet. not-run: the guard suite has not been run on this PC.
 */
export type MetricState = "ok" | "not-enough" | "not-available" | "not-run";

export interface Metric {
  id: MetricId;
  state: MetricState;
  /** How many cases the number is made of (what the page prints next to it). */
  cases: number;
  /** ms for first-reply, a share 0..1 for the success numbers, a count per finished task for human-help; null unless state is ok. */
  value: number | null;
  unit: "ms" | "share" | "per-task";
  /** For a share: how many of the cases counted (the numerator). */
  counted?: number;
  /** Repair success only: incidents where nothing was tried, ZenArch only told the human. Shown apart, never a case. */
  told?: number;
}

export interface MetricsView {
  v: 1;
  at: string;
  min: number;
  metrics: Metric[];
}

export interface TaskFact {
  /** The task is in the done column. */
  done: boolean;
  /** The human closed it with no proof (P3-061). */
  noEvidence: boolean;
  /** A receipt of the task holds proof ZenArch recorded, and no review of it says fail. */
  proof: boolean;
}

export interface MetricsInput {
  /** The times of the connects that ended well, oldest first. */
  connects: readonly string[];
  /** The times of the replies of the model in the cockpit chat, oldest first. */
  replies: readonly string[];
  tasks: readonly TaskFact[];
  /** Permission requests the human answered. */
  decisions: number;
  /** Times a finished task's work was sent back to its lead. */
  sendBacks: number;
  /** One entry per repair incident; sound when a try repaired it; tried when a remedy was tried at all. */
  incidents: readonly { incident: string; sound: boolean; tried: boolean }[];
  /** The last run of the guard suite; undefined when it was never run. */
  guard: { tried: number; refused: number } | undefined;
  /** The signal times of each interactive session of the last days. */
  sessions: readonly SessionSignals[];
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function made(id: MetricId, unit: Metric["unit"], cases: number, value: number | null, counted?: number): Metric {
  if (cases < MIN_CASES || value === null) return { id, state: "not-enough", cases, value: null, unit, ...(counted === undefined ? {} : { counted }) };
  return { id, state: "ok", cases, value, unit, ...(counted === undefined ? {} : { counted }) };
}

/** Time from the end of a connect to the first reply after it, before the next connect; the median of those. */
export function firstReply(connects: readonly string[], replies: readonly string[]): Metric {
  const waits: number[] = [];
  connects.forEach((c, i) => {
    const from = Date.parse(c);
    const to = i + 1 < connects.length ? Date.parse(connects[i + 1]!) : Infinity;
    const reply = replies.map(Date.parse).find((r) => r > from && r < to);
    if (reply !== undefined) waits.push(reply - from);
  });
  return made("first-reply", "ms", waits.length, median(waits));
}

export function verifiedSuccess(tasks: readonly TaskFact[]): Metric {
  const claimed = tasks.filter((t) => t.done);
  const proved = claimed.filter((t) => !t.noEvidence && t.proof).length;
  return made("verified-success", "share", claimed.length, claimed.length === 0 ? null : proved / claimed.length, proved);
}

export function humanHelp(tasks: readonly TaskFact[], decisions: number, sendBacks: number): Metric {
  const finished = tasks.filter((t) => t.done).length;
  return made("human-help", "per-task", finished, finished === 0 ? null : (decisions + sendBacks) / finished, decisions + sendBacks);
}

/** Repairs that worked, of the incidents where a repair was tried (audit 18/12/2026, item 3a). An incident where ZenArch
 *  only told the human was no try: it is counted apart (`told`), not as a failed repair. */
export function repairSuccess(incidents: readonly { sound: boolean; tried: boolean }[]): Metric {
  const tried = incidents.filter((i) => i.tried);
  const sound = tried.filter((i) => i.sound).length;
  return { ...made("repair-success", "share", tried.length, tried.length === 0 ? null : sound / tried.length, sound), told: incidents.length - tried.length };
}

/** The signals of one session, oldest first, and whether an end signal came (P6-152). */
export interface SessionSignals {
  times: readonly string[];
  /** The times, among `times`, at which the session waits for the human (after a stop, a question or a permission
   *  request, until it works again): a silence that starts at one of them is known. */
  waits?: readonly string[];
  ended: boolean;
}

/**
 * The share of session time spent unknown (P6-152, board 18/12/2026): in each session, the part of every silence
 * longer than the quiet limit that passes the limit, unless the session was waiting for the human during it (that
 * time is known). A session with no end signal is counted only up to its last signal plus the quiet limit: after
 * that it is not "unknown time" but a session that is probably closed. Each session is one case. Pure: `quietMs` is
 * the register's quiet limit.
 */
export function unknownTime(sessions: readonly SessionSignals[], now: Date, quietMs: number): Metric {
  let total = 0;
  let unknown = 0;
  let cases = 0;
  for (const s of sessions) {
    const waits = new Set((s.waits ?? []).map((t) => Date.parse(t)));
    const at = s.times.map((t) => Date.parse(t)).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
    if (at.length === 0) continue;
    const last = at[at.length - 1]!;
    const end = s.ended ? last : Math.max(last, Math.min(now.getTime(), last + quietMs));
    for (let i = 1; i < at.length; i += 1) if (!waits.has(at[i - 1]!)) unknown += Math.max(0, at[i]! - at[i - 1]! - quietMs);
    total += end - at[0]!;
    cases += 1;
  }
  return made("unknown-time", "share", cases, total === 0 ? null : unknown / total);
}

/** The policy bypass suite: cases refused out of cases tried, from the last run (`scripts/guard-check.mjs`, not written yet). */
export function guardTests(guard: MetricsInput["guard"]): Metric {
  if (guard === undefined) return { id: "guard-tests", state: "not-run", cases: 0, value: null, unit: "share" };
  return made("guard-tests", "share", guard.tried, guard.tried === 0 ? null : guard.refused / guard.tried, guard.refused);
}

export function buildMetrics(input: MetricsInput, now: Date = new Date()): MetricsView {
  return {
    v: 1,
    at: now.toISOString(),
    min: MIN_CASES,
    metrics: [
      firstReply(input.connects, input.replies),
      verifiedSuccess(input.tasks),
      humanHelp(input.tasks, input.decisions, input.sendBacks),
      repairSuccess(input.incidents),
      unknownTime(input.sessions, now, QUIET_LIMIT_MS),
      guardTests(input.guard),
    ],
  };
}
