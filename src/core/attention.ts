// The attention manager (P2-091, board decision P2-090 in docs/design/P2-decisions.md section 6):
// the attention level of each alert, what that level does, and the "why now?" line. Pure: no file,
// no clock, no browser. Quiet hours (P2-092) only choose between "now" and "digest" with `route`.

import type { Sitrep } from "./sitrep.ts";

/** Highest first. */
export const ATTENTION_LEVELS = ["critical", "decision", "important", "info", "background"] as const;
export type AttentionLevel = (typeof ATTENTION_LEVELS)[number];

/** The kinds of alert the board named, each with its fixed level. */
export const ALERT_LEVEL = {
  "deny-list": "critical",
  "secret-written": "critical",
  permission: "decision",
  question: "decision",
  stuck: "important",
  quota: "important",
  fault: "important",
  "task-done": "info",
  "backup-done": "background",
} as const satisfies Record<string, AttentionLevel>;
export type AlertKind = keyof typeof ALERT_LEVEL;

/** Security alerts: nothing lowers them (the board: "no model may lower a security alert"). */
export const SECURITY_KINDS: ReadonlySet<AlertKind> = new Set(["deny-list", "secret-written"]);

/** What a level does. Sound and notification still need the human's opt-in in Settings (docs/ui.md). */
export interface Delivery {
  sound: boolean;
  notify: boolean;
  /** The notification makes no sound of its own. */
  silent: boolean;
  /** A card in Needs you. */
  card: boolean;
  /** A line in Activity. */
  activity: boolean;
}

export const DELIVERY: Readonly<Record<AttentionLevel, Readonly<Delivery>>> = {
  critical: { sound: true, notify: true, silent: false, card: false, activity: true },
  decision: { sound: false, notify: true, silent: false, card: true, activity: true },
  important: { sound: false, notify: true, silent: true, card: false, activity: true },
  info: { sound: false, notify: false, silent: false, card: false, activity: true },
  background: { sound: false, notify: false, silent: false, card: false, activity: false },
};

export interface Alert {
  kind: AlertKind;
  level: AttentionLevel;
  /** "Why now?": one line, no line breaks, at most WHY_MAX characters. */
  why: string;
  /** When the cause happened (ISO). */
  at: string;
  session?: string;
  project?: string;
}

export const WHY_MAX = 160;

/** Rank: 0 is critical, 4 is background. */
export function rank(level: AttentionLevel): number {
  return ATTENTION_LEVELS.indexOf(level);
}

/** The level after a change asked by a rule, a setting or a model. Any alert may be raised and an
 * ordinary one lowered; nothing lowers a security alert below its fixed level. */
export function adjust(kind: AlertKind, wanted: AttentionLevel): AttentionLevel {
  const base: AttentionLevel = ALERT_LEVEL[kind];
  return SECURITY_KINDS.has(kind) && rank(wanted) > rank(base) ? base : wanted;
}

/** One line: line breaks and runs of spaces become one space, cut to WHY_MAX with an ellipsis. */
export function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= WHY_MAX ? flat : `${flat.slice(0, WHY_MAX - 1)}…`;
}

/** Quiet hours: only critical passes, or down to the level the human chose (`passes`); the rest waits
 * for the digest after the quiet hours. Critical always passes. */
export function route(level: AttentionLevel, quiet: boolean, passes: AttentionLevel = "critical"): "now" | "digest" {
  return !quiet || level === "critical" || rank(level) <= rank(passes) ? "now" : "digest";
}

function alert(kind: AlertKind, why: string, at: string, session?: string, project?: string): Alert {
  const a: Alert = { kind, level: ALERT_LEVEL[kind], why: oneLine(why), at };
  if (session !== undefined) a.session = session;
  if (project !== undefined) a.project = project;
  return a;
}

function minutes(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return m < 1 ? "under a minute" : m === 1 ? "1 minute" : `${m} minutes`;
}

/** The alerts a situation report holds, highest level first, then oldest first. Only what the report
 * recorded: a kind with no signal in it (deny-list, task-done, backup-done) gives no alert here. */
export function alertsFromSitrep(report: Sitrep): Alert[] {
  const out: Alert[] = [];
  for (const s of report.secretsWritten ?? []) {
    out.push(alert("secret-written", `A secret (${s.kinds.join(", ")}) was written to ${s.file}.`, s.at, s.session, s.project));
  }
  for (const d of report.decisions ?? []) {
    out.push(alert("permission", `${d.tool} waits for your answer, for ${minutes(d.waitingMs)}.`, d.since, d.session, d.project));
  }
  // A request the decision hook holds is already listed above: do not count it twice.
  const held = new Set((report.decisions ?? []).map((d) => d.session).filter((x) => x !== undefined));
  for (const n of report.needsYou) {
    if (n.reason === "permission" && held.has(n.session)) continue;
    const what = n.reason === "permission" ? `${n.tool ?? "A tool"} asks for permission` : n.reason === "elicitation" ? "An agent asks you a question" : "A session waits for your input";
    out.push(alert(n.reason === "permission" ? "permission" : "question", `${what}, for ${minutes(n.waitingMs)}.`, n.since, n.session, n.project));
  }
  for (const s of report.sessions) {
    if (s.state !== "stuck" || s.ended) continue;
    out.push(alert("stuck", `The session is stuck${s.blocker ? `: ${s.blocker}` : "."}`, report.to, s.session, s.project));
  }
  if (report.quotaWarning !== undefined) {
    const at = report.quota.recorded ? report.quota.ts : report.to;
    out.push(alert("quota", `${report.quotaWarning}.`, at));
  }
  return out.sort((a, b) => rank(a.level) - rank(b.level) || a.at.localeCompare(b.at));
}
