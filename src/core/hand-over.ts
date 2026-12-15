// Replacing a lead session (P2-063, P2-064). At 60 % of the context window, read from the status line sensor,
// the core writes the hand-over brief and a new session starts with it. Never while the lead waits for the
// human; never when the percentage is not reported (60 % is an estimate and a setting, not a measurement).
// The old session is kept. The hand-over brief is the wake brief plus the goal, the decisions taken, the
// open steps and the files in use. No model: every line comes from ZenArch's own records.
import { mkdirSync, writeFileSync } from "node:fs";
import { auditBetween } from "./audit-read.ts";
import { readDelegations } from "./delegations.ts";
import { resolveInside } from "./paths.ts";
import type { Sitrep } from "./sitrep.ts";
import { readTasks } from "./tasks.ts";
import { wakeBrief } from "./wake-brief.ts";
import { listLocks } from "../sensors/locks.mjs";

export const REPLACE_AT_PCT = 60;

export interface ReplaceInput {
  /** context_window.used_percentage from the status line sensor; undefined when not reported. */
  contextPct?: number;
  /** The lead waits for the human's answer (a permission request, a question). */
  waitsForHuman: boolean;
  /** The setting; 60 by default. */
  atPct?: number;
}

/** Whether the lead should be replaced now. Pure. */
export function shouldReplace(input: ReplaceInput): boolean {
  if (input.contextPct === undefined || !Number.isFinite(input.contextPct)) return false;
  if (input.waitsForHuman) return false;
  return input.contextPct >= (input.atPct ?? REPLACE_AT_PCT);
}

export interface HandOverFacts {
  /** The goals of the tasks the old lead holds, as the human typed them. */
  goals: string[];
  decisions: string[];
  openSteps: string[];
  files: string[];
}

function quote(text: string): string {
  return text.replace(/\r\n?/g, "\n").split("\n").map((l) => (l === "" ? ">" : `> ${l}`)).join("\n");
}

function oneLine(text: string): string {
  return text.replace(/[\r\n]+/g, " ");
}

function list(title: string, lines: string[], empty: string): string[] {
  return [`## ${title}`, "", ...(lines.length > 0 ? lines : [empty]), ""];
}

/** The hand-over brief: the wake brief of the old lead's window, then its goal, decisions, open steps and files. Pure. */
export function handOverBrief(input: { sitrep: Sitrep; oldSession: string } & HandOverFacts): string {
  const wake = wakeBrief({ sitrep: input.sitrep, reason: "lead-broke", question: `You take over from the lead session ${input.oldSession}, whose context window is filling up. Go on with its goal from the open steps below.` });
  const body = wake.replace(/^# Wake brief from ZenArch\n/, "# Hand-over brief from ZenArch\n").replace(/ because a lead broke down\./, " to hand over the lead.");
  return [
    body.trimEnd(),
    "",
    "## The goal",
    "",
    ...(input.goals.length > 0 ? input.goals.flatMap((g, i) => [...(i > 0 ? [""] : []), quote(g)]) : ["No task is handed to this lead."]),
    "",
    ...list("Decisions taken", input.decisions.map((d) => `- ${oneLine(d)}`), "No decision was taken."),
    ...list("Open steps", input.openSteps.map((s) => `- ${oneLine(s)}`), "No step is open."),
    ...list("Files in use", input.files.map((f) => `- \`${oneLine(f).replace(/`/g, "")}\``), "No file is in use."),
  ].join("\n");
}

/** The facts of one lead session from the control state, the audit log and the file locks. */
export function handOverFacts(home: string, session: string, from: Date, to: Date): HandOverFacts {
  const held = new Set(readDelegations(home).filter((d) => d.lead === `session:${session}` && d.ended === undefined).map((d) => d.task));
  const tasks = readTasks(home).tasks.filter((t) => held.has(t.id));
  const decisions: string[] = [];
  for (const e of auditBetween(home, from, to)) {
    const d = typeof e.detail === "object" && e.detail !== null ? (e.detail as Record<string, unknown>) : {};
    if (e.action === "decision.answer" && d["session"] === session) decisions.push(`${d["behavior"] === "allow" ? "Allowed" : "Denied"} ${String(d["tool"])} at ${e.ts}`);
  }
  return {
    goals: tasks.map((t) => (t.goal === "" ? t.title : t.goal)),
    decisions,
    openSteps: tasks.flatMap((t) => (t.steps ?? []).filter((s) => s.state === "open").map((s) => `${t.title}: ${s.text}`)),
    files: listLocks(home, to).filter((l) => l.holder === session).map((l) => l.path),
  };
}

/** Write the hand-over brief to `<home>/briefs/hand-over-<time>.md` (owner-only) and return its path. */
export function writeHandOver(home: string, brief: string, now: Date = new Date()): string {
  mkdirSync(resolveInside(home, "briefs"), { recursive: true, mode: 0o700 });
  const file = resolveInside(home, `briefs/hand-over-${now.toISOString().replace(/[:.]/g, "-")}.md`);
  writeFileSync(file, brief, { mode: 0o600 });
  return file;
}
