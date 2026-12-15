// Human steps (P3-006, P3-051): a step of a task that only the human can do, kept in the task log. Pure.
// An open step puts its task in `waiting`; when the last open step is answered the task goes back to
// `doing`. Only a human-source record can close a step: any other close is a problem, never applied.
import type { ControlRecord, Source } from "./control.ts";
import type { Task } from "./tasks.ts";

export type StepState = "open" | "done" | "declined";
export interface Step {
  id: string;
  /** What the human is asked to do. Untrusted when a lead wrote it: shown escaped, never run. */
  text: string;
  asked: Source;
  state: StepState;
  opened: string;
  /** The human's note (done) or reason (declined). */
  note?: string;
  answered?: string;
}

export const STEP_OPS = ["step.open", "step.done", "step.declined"] as const;
export const MAX_STEP_TEXT = 2000;
export const MAX_STEP_NOTE = 2000;
export const STEP_ID = /^s-[0-9a-f]{8}$/;

/** A plain sentence saying what is wrong with a step text, or undefined. Pure. */
export function stepTextError(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() !== "" && v.length <= MAX_STEP_TEXT ? undefined : `the step is 1 to ${MAX_STEP_TEXT} characters of text`;
}

/** A plain sentence saying what is wrong with a note, or undefined. Pure. */
export function stepNoteError(v: unknown): string | undefined {
  return v === undefined || (typeof v === "string" && v.length <= MAX_STEP_NOTE) ? undefined : `the note is text of at most ${MAX_STEP_NOTE} characters`;
}

/** Apply one step record to its task. Returns a problem sentence when the record cannot be applied. Pure. */
export function applyStep(task: Task, r: ControlRecord): string | undefined {
  const d = (typeof r.data === "object" && r.data !== null ? r.data : {}) as Record<string, unknown>;
  const id = d["step"];
  if (typeof id !== "string" || !STEP_ID.test(id)) return "bad step id";
  const steps = (task.steps ??= []);
  const step = steps.find((s) => s.id === id);
  if (r.op === "step.open") {
    if (step !== undefined || stepTextError(d["text"]) !== undefined) return "bad step open";
    steps.push({ id, text: d["text"] as string, asked: r.source, state: "open", opened: r.ts });
    task.status = "waiting";
    return undefined;
  }
  if (step === undefined || step.state !== "open") return "no open step with this id";
  if (r.source.kind !== "human") return "only the human closes a step";
  if (stepNoteError(d["note"]) !== undefined) return "bad step note";
  step.state = r.op === "step.done" ? "done" : "declined";
  if (typeof d["note"] === "string" && d["note"] !== "") step.note = d["note"];
  step.answered = r.ts;
  if (task.status === "waiting" && !steps.some((s) => s.state === "open")) task.status = "doing";
  return undefined;
}

/** An open human step as the Needs you list shows it (P3-053). */
export interface HumanStepItem { task: string; title: string; step: string; text: string; asked: Source; since: string; waitingMs: number }

/** The open steps of tasks that are not archived or cancelled, oldest first. Pure. */
export function openHumanSteps(tasks: readonly Task[], now: Date): HumanStepItem[] {
  const out: HumanStepItem[] = [];
  for (const t of tasks) {
    if (t.archived || t.status === "cancelled") continue;
    for (const s of t.steps ?? []) {
      if (s.state === "open") out.push({ task: t.id, title: t.title, step: s.id, text: s.text, asked: s.asked, since: s.opened, waitingMs: Math.max(0, now.getTime() - Date.parse(s.opened)) });
    }
  }
  return out.sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));
}
