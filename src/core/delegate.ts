// A lead hands part of its task one level down (P7-001, P7-004). The handler of the action `task.delegate`,
// which runs only after requestAction's policy step allowed it (rule 14): the target is the parent task, the
// params are the child's title and goal and the proposed lead. Before anything is written it checks that the
// lead is marked "may lead" (P3-025), that a team lead hands work only to its team (P7-002), the parent chain
// (depth, cycle, asker; P7-003) and the lead cap at every level (P7-007). A refusal is audited and writes
// nothing. Over the cap, the child task is created ready for its lead and waits in the queue.
import type { ActionEnvelope } from "./actions.ts";
import { checkChild, readDelegations, refuseDelegation, startDelegation } from "./delegations.ts";
import { mayLead } from "./leads.ts";
import { childStart, readLeadCap } from "./limits.ts";
import { readTeams, teamsLedBy } from "./teams.ts";
import { createTask, readTasks } from "./tasks.ts";

export interface Delegated { task: string; parent: string; lead: string; started: boolean }

export function delegateChild(home: string, a: ActionEnvelope, now: Date): Delegated {
  const parent = readTasks(home).tasks.find((t) => t.id === a.target);
  if (parent === undefined) throw new Error("no task with this id");
  const lead = a.params["lead"] as string;
  const asker = a.source.kind === "agent" && a.source.id !== undefined ? `session:${a.source.id.replace(/^session:/, "")}` : undefined;
  if (!mayLead(home, lead)) refuseDelegation(home, a.source, a.target, "not-marked", now);
  if (asker !== undefined) {
    const teams = readTeams(home);
    const led = teamsLedBy(teams, asker);
    if (led.length > 0 && !led.some((id) => teams[id]!.members.includes(lead))) refuseDelegation(home, a.source, a.target, "not-in-team", now);
  } else if (a.source.kind !== "human") refuseDelegation(home, a.source, a.target, "not-a-lead", now);
  const all = readDelegations(home);
  const reason = checkChild(all, { parent: a.target, lead, ...(asker === undefined ? {} : { asker }) });
  if (reason !== undefined) refuseDelegation(home, a.source, a.target, reason, now);
  const slot = childStart(all, readLeadCap(home), a.target);
  if (slot === "refuse") refuseDelegation(home, a.source, a.target, "cap", now);
  const fields = { title: a.params["title"], goal: a.params["goal"] ?? "", assignee: { kind: "lead", agent: lead }, ...(parent.project === undefined ? {} : { project: parent.project }) };
  const child = createTask(home, a.source, fields, { status: "ready" }, now);
  if (slot === "queue") return { task: child.id, parent: a.target, lead, started: false };
  startDelegation(home, a.source, { task: child.id, lead, via: "channel", parent: a.target }, now);
  return { task: child.id, parent: a.target, lead, started: true };
}
