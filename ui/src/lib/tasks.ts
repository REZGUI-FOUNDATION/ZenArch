// The Tasks tab (P3-019): ZenArch's own tasks from GET /api/tasks, shown as a Kanban with six columns
// (board answer Q3); cancelled tasks are hidden. A move goes through POST /api/tasks/move, audited there.
import { errorText } from "./why.ts";

export const COLUMNS = ["inbox", "ready", "doing", "waiting", "review", "done"] as const;
export type Column = (typeof COLUMNS)[number];
export type TaskStatus = Column | "cancelled";

export interface TaskCard {
  id: string;
  title: string;
  status: TaskStatus;
  project?: string;
  assignee?: { kind: "human" } | { kind: "lead"; agent: string };
  recurring?: string;
  noEvidence?: true;
  created?: string;
  updated: string;
}

const STATUSES: readonly string[] = [...COLUMNS, "cancelled"];

/** The cards the server sent, without the broken ones. Pure. */
export function parseTasks(v: unknown): TaskCard[] {
  const list = typeof v === "object" && v !== null ? (v as Record<string, unknown>)["tasks"] : undefined;
  if (!Array.isArray(list)) return [];
  return list.filter((t): t is TaskCard => {
    if (typeof t !== "object" || t === null) return false;
    const o = t as Record<string, unknown>;
    return typeof o["id"] === "string" && typeof o["title"] === "string" && typeof o["status"] === "string" && STATUSES.includes(o["status"]) && typeof o["updated"] === "string";
  });
}

/** The cards of each column, the most recently changed first; cancelled cards are left out. Pure. */
export function columnsOf(tasks: readonly TaskCard[]): Record<Column, TaskCard[]> {
  const out = Object.fromEntries(COLUMNS.map((c) => [c, [] as TaskCard[]])) as Record<Column, TaskCard[]>;
  for (const t of tasks) if (t.status !== "cancelled") out[t.status].push(t);
  for (const c of COLUMNS) out[c].sort((a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : 0));
  return out;
}

/** The last part of a folder path, as the rest of the UI shows a project. Pure. */
export const folderName = (p: string): string => p.split(/[\\/]/).filter((x) => x !== "").pop() ?? p;

export async function fetchTasks(doFetch: typeof fetch = fetch): Promise<TaskCard[] | undefined> {
  try {
    const res = await doFetch("/api/tasks", { cache: "no-store", credentials: "same-origin" });
    return res.ok ? parseTasks(await res.json()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

export async function moveTask(id: string, status: TaskStatus, doFetch: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; why?: string }> {
  let res: Response;
  try {
    res = await doFetch("/api/tasks/move", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, status }) });
  } catch {
    return { ok: false };
  }
  if (res.ok) return { ok: true };
  const text = await res.text().catch(() => "");
  const why = errorText(text);
  return { ok: false, why: why ?? `HTTP ${res.status}` };
}

/** The human's answer to a step (P3-053): done with an optional note, or declined with a reason. */
export async function answerStep(id: string, step: string, answer: "done" | "declined", note: string, doFetch: typeof fetch = fetch): Promise<boolean> {
  const body = note.trim() === "" ? { id, step, answer } : { id, step, answer, note: note.trim() };
  try {
    const res = await doFetch("/api/tasks/step/answer", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Add a task to the inbox column (P6-083): POST /api/tasks with a title and an optional goal. The server checks and audits. */
export async function addTask(title: string, goal: string, doFetch: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; why: string }> {
  try {
    const res = await doFetch("/api/tasks", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: title.trim(), ...(goal.trim() === "" ? {} : { goal }) }) });
    if (res.ok) return { ok: true };
    // silent: a body that cannot be read is judged by the HTTP status just after
    const e = ((await res.json().catch(() => undefined)) as { error?: unknown } | undefined)?.error;
    return { ok: false, why: typeof e === "string" ? e.slice(0, 200) : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, why: (e as Error).message };
  }
}
