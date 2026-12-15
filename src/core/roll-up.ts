// Reports roll up (P7-001 point 6, P7-006). A child lead reports with `zenarch_report_task` as at level 1;
// ZenArch writes the child's receipt, then sends the parent's lead one channel message: the child task id,
// its summary (through the send gate) and the receipt id. The parent's own report then gets a section that
// links each child's report file and receipt. A receipt stays per level: a parent never gets a child's proof
// as its own.
import { existsSync } from "node:fs";
import { AuditLog } from "./audit.ts";
import { appendInbox, MAX_TEXT } from "./chat.ts";
import { activeDelegation, readDelegations } from "./delegations.ts";
import type { Delegation } from "./delegations.ts";
import { resolveInside } from "./paths.ts";
import { readReceipts } from "./receipts.ts";
import { auditHeld, gateText } from "./send-gate.ts";
import { DESTINATIONS } from "./sensitivity.ts";
import { readTasks } from "./tasks.ts";

export interface ChildLink { task: string; title: string; lead: string; ended: boolean; report?: string; receipt?: string }

/** The child tasks of a task, oldest first: the latest delegation of each, its report file and last report receipt. Pure. */
export function childLinks(all: readonly Delegation[], parent: string, titles: ReadonlyMap<string, string>, receipts: readonly { id: string; task?: string; action: string }[], hasReport: (task: string) => boolean): ChildLink[] {
  const children = [...new Set(all.filter((d) => d.parent === parent).map((d) => d.task))];
  return children.map((task) => {
    const d = all.findLast((x) => x.task === task)!;
    const receipt = receipts.findLast((r) => r.task === task && r.action === "task.report")?.id;
    return { task, title: titles.get(task) ?? task, lead: d.lead, ended: d.ended !== undefined, ...(hasReport(task) ? { report: `reports/${task}.md` } : {}), ...(receipt === undefined ? {} : { receipt }) };
  });
}

/** The section the parent's report gets: one line per child with its report and receipt. Empty with no child. Pure. */
export function rollUpSection(links: readonly ChildLink[]): string {
  if (links.length === 0) return "";
  const line = (l: ChildLink) => `- ${l.task} (${l.title.replace(/[\r\n]/g, " ")}), lead \`${l.lead}\`: ${l.report === undefined ? "no report yet" : `report ${l.report}`}, ${l.receipt === undefined ? "no receipt yet" : `receipt ${l.receipt}`}${l.ended ? "" : ", still running"}`;
  return ["", "## Child tasks (links written by ZenArch)", "", ...links.map(line), ""].join("\n");
}

/** The links of a task's children, read from the home. */
export function readChildLinks(home: string, parent: string): ChildLink[] {
  const titles = new Map(readTasks(home).tasks.map((t) => [t.id, t.title]));
  return childLinks(readDelegations(home), parent, titles, readReceipts(home).receipts, (t) => existsSync(resolveInside(home, `reports/${t}.md`)));
}

/** After a child reports: one channel message to the parent's running lead. Returns true when it was sent. */
export function tellParent(home: string, child: string, summary: string, receipt: string, now: Date = new Date()): boolean {
  const parent = readDelegations(home).findLast((d) => d.task === child)?.parent;
  const lead = parent === undefined ? undefined : activeDelegation(home, parent)?.lead;
  if (parent === undefined || lead === undefined) return false;
  const gated = gateText(summary, "chat", DESTINATIONS["agent-session"]!);
  if (gated.held !== undefined) auditHeld(home, DESTINATIONS["agent-session"]!, gated.held, { task: child });
  const text = `ZenArch: the child task ${child} of ${parent} reported (receipt ${receipt}). Its summary, the lead's words:\n${gated.text}`;
  appendInbox(home, lead.replace(/^session:/, ""), text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT - 20)}\n(cut)`);
  new AuditLog(home).append({ actor: "zenarch", action: "report.rolled-up", target: parent, detail: { child, receipt } }, { at: now });
  return true;
}
