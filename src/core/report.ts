// The report of a delegated task (P3-003, P3-034). It runs only as the handler of the action `task.report`,
// after the bus, the policy engine and the audit log (request-action.ts). Only the session the task was handed
// to may report; any other source fails, and its audit line says so. The report is untrusted text: saved as
// given in `<home>/reports/<task>.md` (owner-only), shown escaped, never followed. A receipt keeps the lead's
// claim apart from ZenArch's own proof, read from the journal for the time the lead held the task (P3-008).
// A child's report is announced to its parent's lead, and a parent's report links its children (P7-006).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import type { ActionEnvelope } from "./actions.ts";
import { activeDelegation, endDelegation } from "./delegations.ts";
import { openTask } from "./handoff.ts";
import { Journal, utcDay } from "./journal.ts";
import type { JournalRecord } from "./journal.ts";
import { resolveInside } from "./paths.ts";
import { proofFrom } from "./proof.ts";
import { writeReceipt } from "./receipts.ts";
import { readChildLinks, rollUpSection, tellParent } from "./roll-up.ts";
import { moveTask } from "./tasks.ts";
import type { Task } from "./tasks.ts";
import { effectLine, undoLine } from "./undo.ts";

export interface ReportResult { task: string; file: string; receipt: string }

function journalBetween(home: string, from: Date, to: Date): JournalRecord[] {
  const journal = new Journal(home);
  const out: JournalRecord[] = [];
  for (const day of journal.days()) if (day >= utcDay(from) && day <= utcDay(to)) out.push(...journal.read(day).records);
  return out;
}

/** The Markdown file of a report: ZenArch's header, then the lead's text as given. */
export function reportText(task: Pick<Task, "id" | "title">, p: { summary: string; report?: string; evidence?: string[] }, by: string, at: string): string {
  const evidence = p.evidence === undefined || p.evidence.length === 0 ? [] : ["", "## Evidence the lead names (a claim, not proof)", "", ...p.evidence.map((e) => `- ${e}`)];
  return [`# Report on ${task.id}: ${task.title.replace(/[\r\n]/g, " ")}`, "", `From \`${by}\` at ${at}. The text below is the lead's, as given.`, "", "## Summary", "", p.summary, ...evidence, "", "## Report", "", p.report ?? "(none)", ""].join("\n");
}

/** The running delegation of the action's task, when the asker is the session that holds it; else a thrown sentence. */
export function heldBy(home: string, action: ActionEnvelope, verb: string): { task: Task; lead: string; started: string } {
  const task = openTask(home, action.target);
  const held = activeDelegation(home, task.id);
  if (action.source.kind !== "agent" || held === undefined || held.lead !== `session:${action.source.id}`) throw new Error(`only the session this task was handed to may ${verb}`);
  return { task, lead: held.lead, started: held.started };
}

/** The handler of `task.report`: the assigned session's report is saved, a receipt written, the task goes to review. */
export function reportHandler(home: string, action: ActionEnvelope, now: Date): ReportResult {
  const { task, ...held } = heldBy(home, action, "report on it");
  const p = action.params as { summary: string; report?: string; evidence?: string[] };
  mkdirSync(resolveInside(home, "reports"), { recursive: true, mode: 0o700 });
  const file = resolveInside(home, `reports/${task.id}.md`);
  writeFileSync(file, reportText(task, p, held.lead, now.toISOString()) + rollUpSection(readChildLinks(home, task.id)), { mode: 0o600 });
  const window = { session: held.lead.slice("session:".length), from: held.started, to: now.toISOString(), ...(task.project === undefined ? {} : { project: task.project }) };
  const proof = proofFrom(journalBetween(home, new Date(held.started), now), window, existsSync);
  const claim = p.report === undefined ? { summary: p.summary } : { summary: p.summary, report: p.report };
  const receipt = writeReceipt(home, { task: task.id, action: "task.report", askedBy: action.source, ran: { kind: "task.report", target: task.id }, claim, proof, effect: effectLine(proof), undo: undoLine(proof) }, now);
  endDelegation(home, action.source, task.id, "report", now);
  tellParent(home, task.id, p.summary, receipt.id, now);
  moveTask(home, action.source, task.id, "review", now);
  return { task: task.id, file, receipt: receipt.id };
}
