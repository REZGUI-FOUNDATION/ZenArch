// The control log `proposals` (task P8-007, design docs/design/P8-002-self-learning.md): what the human did
// with each proposal. "dismiss" hides an id for good. "accept" records the change and its inverse, so undo
// (row P8-011) can send the inverse through requestAction as a new audited action. This log never applies
// anything itself.
import type { AutonomyRule } from "./autonomy.ts";
import { appendRecord, type ControlRecord, readRecords, type Source } from "./control.ts";
import type { Change, Proposal } from "./proposals.ts";
import type { SessionRow } from "./status.ts";

export const PROPOSALS_LOG = "proposals";
const ID = /^p-[0-9a-f]{16}$/;

/** The inverse of an accepted change: remove the rule, or archive the template it made. */
export type Inverse = { type: "autonomy-remove"; rule: AutonomyRule } | { type: "recurring-archive"; template: string };

export interface ProposalState {
  dismissed: Set<string>;
  accepted: Map<string, { change: Change; inverse: Inverse; at: string }>;
}

/** Fold the log; a record that does not fit is skipped. */
export function foldProposals(records: readonly ControlRecord[]): ProposalState {
  const state: ProposalState = { dismissed: new Set(), accepted: new Map() };
  for (const r of records) {
    if (!ID.test(r.id)) continue;
    if (r.op === "dismiss") state.dismissed.add(r.id);
    else if (r.op === "accept") {
      const d = r.data as { change?: Change; inverse?: Inverse } | undefined;
      if (d?.change !== undefined && d.inverse !== undefined) state.accepted.set(r.id, { change: d.change, inverse: d.inverse, at: r.ts });
    } else if (r.op === "undo") {
      state.accepted.delete(r.id);
      state.dismissed.add(r.id); // undone means not wanted: it is not proposed again
    }
  }
  return state;
}

export function readProposalState(home: string): ProposalState {
  return foldProposals(readRecords(home, PROPOSALS_LOG).records);
}

/** The ids the rules must not show again: dismissed, undone, or accepted. */
export function hiddenIds(state: ProposalState): Set<string> {
  return new Set([...state.dismissed, ...state.accepted.keys()]);
}

export function dismissProposal(home: string, source: Source, id: string, now?: Date): ControlRecord {
  if (source.kind !== "human") throw new Error("only the human dismisses a proposal");
  if (!ID.test(id)) throw new Error("not a proposal id");
  return appendRecord(home, PROPOSALS_LOG, { source, op: "dismiss", id }, now);
}

/** Record an accept once requestAction has applied the change; `template` is the id it created, for R3. */
export function recordAccept(home: string, source: Source, proposal: Proposal, template?: string, now?: Date): ControlRecord {
  if (source.kind !== "human") throw new Error("only the human accepts a proposal");
  const { change } = proposal;
  let inverse: Inverse;
  if (change.type === "autonomy") inverse = { type: "autonomy-remove", rule: change.rule };
  else if (template !== undefined) inverse = { type: "recurring-archive", template };
  else throw new Error("an accepted recurring task needs the template id it made");
  return appendRecord(home, PROPOSALS_LOG, { source, op: "accept", id: proposal.id, data: { change, inverse } }, now);
}

export function recordUndo(home: string, source: Source, id: string, now?: Date): ControlRecord {
  if (source.kind !== "human") throw new Error("only the human undoes a proposal");
  return appendRecord(home, PROPOSALS_LOG, { source, op: "undo", id }, now);
}

/** Session id to project name, from the session rows (the folder's last segment, as the policy hook names it). */
export function projectsOf(rows: readonly SessionRow[]): Map<string, string> {
  return new Map(rows.flatMap((r) => (r.project !== undefined ? [[r.session, r.project] as [string, string]] : [])));
}
