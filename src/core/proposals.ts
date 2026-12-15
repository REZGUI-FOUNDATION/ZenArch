// Self-learning by rules (task P8-007, design docs/design/P8-002-self-learning.md, board Q12: propose only).
// Pure: everything comes in as input, the clock included; at most MAX_OPEN proposals go out. Nothing here
// changes anything: a proposal is a card, and only the human's accept sends its change through requestAction
// (row P8-011), where the policy engine still decides (a change of autonomy always asks, by its floor).
// The audit joins `policy.ask` (kind and level of a request) to `decision.answer` (the human's allow or deny)
// by session and tool. The project is the session folder's name, as the policy hook names it.
import { createHash } from "node:crypto";

import type { AuditEntry } from "./audit.ts";
import { type ActionKind, ACTION_KINDS, type AutonomyRule, FLOORS, resolveAutonomy } from "./autonomy.ts";
import type { Repeating } from "./recurrence.ts";

/** First values (design "Limits"); the card's text names them. */
export const THRESHOLDS = Object.freeze({ windowDays: 14, allows: 5, refusals: 3, weeks: 3 });
export const MAX_OPEN = 3;
/** Kinds no proposal may loosen: the floors and spending money. A proposal may still make them stricter. */
export const NEVER_LOOSEN: readonly ActionKind[] = Object.freeze([...(Object.keys(FLOORS) as ActionKind[]), "spend"]);

export type Change =
  | { type: "autonomy"; rule: AutonomyRule & { project: string } }
  | { type: "recurring"; title: string; project?: string; rule: Repeating; timeZone: string };

export interface Proposal {
  id: string;
  rule: "R1" | "R2" | "R3";
  text: string;
  change: Change;
  /** What the human can open: `audit:<seq>` or `task:<id>`. */
  evidence: string[];
  /** Time of the oldest evidence; the open list is oldest first. */
  since: string;
}

export interface TaskSeen { id: string; title: string; project?: string; created: string; createdBy: { kind: string }; recurring?: string }

export interface ProposalInput {
  audit: readonly AuditEntry[];
  /** Session id to project name, from the journal (proposals-store.ts). */
  projects: ReadonlyMap<string, string>;
  rules: readonly AutonomyRule[];
  tasks: readonly TaskSeen[];
  /** Titles of the recurring templates that exist, lower case. */
  templateTitles: ReadonlySet<string>;
  dismissed: ReadonlySet<string>;
  now: Date;
  timeZone: string;
}

const DAY = 86_400_000;
const isKind = (v: unknown): v is ActionKind => typeof v === "string" && (ACTION_KINDS as readonly string[]).includes(v);
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
const sessionOf = (actor: string): string | undefined => (actor.includes(":") ? actor.slice(actor.indexOf(":") + 1) : undefined);

export const proposalId = (rule: string, subject: string): string =>
  `p-${createHash("sha256").update(`${rule}|${subject}`).digest("hex").slice(0, 16)}`;

interface Tally { kind: ActionKind; project: string; allows: AuditEntry[]; denies: AuditEntry[]; high: boolean }

/** The human's answers per kind and project, inside the window. An answer with no known kind or project teaches nothing. */
export function tally(input: Pick<ProposalInput, "audit" | "projects" | "now">): Tally[] {
  const from = input.now.getTime() - THRESHOLDS.windowDays * DAY;
  const asked = new Map<string, { kind: ActionKind; level: unknown }>();
  const out = new Map<string, Tally>();
  for (const e of input.audit) {
    const d = rec(e.detail);
    const session = e.action === "policy.ask" ? sessionOf(e.actor) : d["session"];
    if (typeof session !== "string") continue;
    if (e.action === "policy.ask" && isKind(d["kind"]) && typeof e.target === "string") {
      asked.set(`${session}|${e.target}`, { kind: d["kind"], level: d["level"] });
      continue;
    }
    if (e.action !== "decision.answer" || Date.parse(e.ts) < from) continue;
    const ask = asked.get(`${session}|${String(d["tool"])}`);
    const project = input.projects.get(session);
    if (ask === undefined || project === undefined) continue;
    const key = `${ask.kind}|${project}`;
    const t = out.get(key) ?? { kind: ask.kind, project, allows: [], denies: [], high: false };
    if (d["behavior"] === "allow") t.allows.push(e);
    else if (d["behavior"] === "deny") t.denies.push(e);
    if (ask.level === "L3" || ask.level === "L4") t.high = true;
    out.set(key, t);
  }
  return [...out.values()];
}

const audited = (rule: "R1" | "R2", t: Tally, decision: "allow" | "deny", text: string, seen: AuditEntry[]): Proposal => ({
  id: proposalId(rule, `${t.kind}|${t.project}|${decision}`),
  rule,
  text,
  change: { type: "autonomy", rule: { kind: t.kind, project: t.project, decision } },
  evidence: seen.map((e) => `audit:${e.seq}`),
  since: seen[0]?.ts ?? "",
});

/** R1: allowed at least 5 times in the window, never refused, never at L3 or above, not on the never-list. */
export function r1(input: ProposalInput): Proposal[] {
  return tally(input)
    .filter((t) => t.allows.length >= THRESHOLDS.allows && t.denies.length === 0 && !t.high && !NEVER_LOOSEN.includes(t.kind))
    .filter((t) => resolveAutonomy(input.rules, { kind: t.kind, project: t.project }).decision !== "allow")
    .map((t) => audited("R1", t, "allow", `You allowed "${t.kind}" in ${t.project} ${t.allows.length} times in ${THRESHOLDS.windowDays} days and never refused it. Allow it there without asking?`, t.allows));
}

/** R2: refused at least 3 times in the window. Stricter is always allowed. */
export function r2(input: ProposalInput): Proposal[] {
  return tally(input)
    .filter((t) => t.denies.length >= THRESHOLDS.refusals)
    .filter((t) => resolveAutonomy(input.rules, { kind: t.kind, project: t.project }).decision !== "deny")
    .map((t) => audited("R2", t, "deny", `You refused "${t.kind}" in ${t.project} ${t.denies.length} times in ${THRESHOLDS.windowDays} days. Refuse it there without asking?`, t.denies));
}

/** Local day number, weekday (0 Sunday) and hour of a time in a time zone. */
export function localSlot(iso: string, timeZone: string): { day: number; weekday: number; hour: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const n = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  const day = Math.round(Date.UTC(n("year"), n("month") - 1, n("day")) / DAY);
  return { day, weekday: (day + 4) % 7, hour: n("hour") };
}

/** R3: the human created the same title at the same weekday and hour, 3 weeks in a row, the last one in the window. */
export function r3(input: ProposalInput): Proposal[] {
  const from = input.now.getTime() - THRESHOLDS.windowDays * DAY;
  const groups = new Map<string, { task: TaskSeen; day: number }[]>();
  for (const task of input.tasks) {
    const title = task.title.trim().toLowerCase();
    if (task.createdBy.kind !== "human" || task.recurring !== undefined || input.templateTitles.has(title)) continue;
    const slot = localSlot(task.created, input.timeZone);
    const key = `${title}|${task.project ?? ""}|${slot.weekday}|${slot.hour}`;
    groups.set(key, [...(groups.get(key) ?? []), { task, day: slot.day }]);
  }
  const out: Proposal[] = [];
  for (const [key, seen] of groups) {
    const days = new Set(seen.map((s) => s.day));
    const last = seen.filter((s) => Date.parse(s.task.created) >= from).map((s) => s.day).sort((a, b) => b - a)[0];
    if (last === undefined || ![...Array(THRESHOLDS.weeks).keys()].every((w) => days.has(last - 7 * w))) continue;
    const run = seen.filter((s) => s.day <= last && s.day > last - 7 * THRESHOLDS.weeks).sort((a, b) => a.day - b.day);
    const first = run[0]?.task ?? seen[0]!.task;
    const slot = localSlot(first.created, input.timeZone);
    const at = `${String(slot.hour).padStart(2, "0")}:00`;
    out.push({
      id: proposalId("R3", key),
      rule: "R3",
      text: `You created "${first.title}" on the same weekday at ${at}, ${THRESHOLDS.weeks} weeks in a row. Make it a recurring task?`,
      change: { type: "recurring", title: first.title, ...(first.project !== undefined ? { project: first.project } : {}), rule: { every: "week", at, days: [slot.weekday] }, timeZone: input.timeZone },
      evidence: run.map((s) => `task:${s.task.id}`),
      since: first.created,
    });
  }
  return out;
}

/** The open proposals: not dismissed, oldest evidence first, never more than MAX_OPEN. */
export function proposals(input: ProposalInput): Proposal[] {
  return [...r1(input), ...r2(input), ...r3(input)]
    .filter((p) => !input.dismissed.has(p.id))
    .sort((a, b) => a.since.localeCompare(b.since))
    .slice(0, MAX_OPEN);
}
