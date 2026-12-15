// Ask the human once per tree (P7-001 point 4, P7-014, board Q7 answer A). An agent's first request for a
// child task in a tree always asks the human, even when an autonomy rule would allow it: requestAction turns
// that allow into an ask until the human approves the tree's root task. Once approved, later children of the
// same tree go to the policy engine and the autonomy rules like any other action. Only the human approves,
// in the control log `tree-approvals`; each approval is audited (`delegation.tree.approve`).
import { AuditLog } from "./audit.ts";
import { appendRecord, readRecords } from "./control.ts";
import type { Source } from "./control.ts";
import { chainOf, readDelegations } from "./delegations.ts";
import { readTasks } from "./tasks.ts";

export const TREE_LOG = "tree-approvals";

/** The root task of the tree a task belongs to: the top of its delegation chain, or the task itself. */
export function rootOf(home: string, task: string): string {
  return chainOf(readDelegations(home), task).at(-1)?.task ?? task;
}

/** True when the human approved delegation below this root task. */
export function treeApproved(home: string, root: string): boolean {
  return readRecords(home, TREE_LOG).records.some((r) => r.id === root && r.op === "tree.approve" && r.source.kind === "human");
}

/** The human approves more levels below a root task. Audited. */
export function approveTree(home: string, source: Source, task: string, now: Date = new Date()): string {
  if (source.kind !== "human") throw new Error("only the human approves a delegation tree");
  if (!readTasks(home).tasks.some((t) => t.id === task)) throw new Error("no task with this id");
  const root = rootOf(home, task);
  if (treeApproved(home, root)) return root;
  appendRecord(home, TREE_LOG, { source, op: "tree.approve", id: root }, now);
  new AuditLog(home).append({ actor: "board", action: "delegation.tree.approve", target: root }, { at: now });
  return root;
}
