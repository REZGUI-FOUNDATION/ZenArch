// /api/tasks (P3-001, P3-018): the board's tasks and recurring tasks. The token check runs first (http.ts);
// every POST passes readJsonWrite (same origin, JSON, 16 KiB). Writes here carry the human source, the
// only source a browser write can have, and each one is audited. The browser never sends a path: a
// project is an index into the folders the board picked before (launch.json).
import { AuditLog } from "../core/audit.ts";
import type { Source } from "../core/control.ts";
import { readFolders } from "../core/launch.ts";
import { readReceipts } from "../core/receipts.ts";
import { archiveTemplate, createTemplate, readTemplates, runsBetween } from "../core/recurring.ts";
import { relayStepAnswer } from "../core/step-relay.ts";
import { answerStep, archiveTask, createTask, editTask, moveTask, openStep, readTasks } from "../core/tasks.ts";
import type { Task } from "../core/tasks.ts";
import type { Route } from "./http.ts";
import { phoneOf } from "./phone-request.ts";
import { readJsonWrite, reply } from "./write.ts";

const HUMAN: Source = { kind: "human" };
export const TASK_PATHS = ["/api/tasks", "/api/tasks/edit", "/api/tasks/move", "/api/tasks/archive", "/api/tasks/recurring", "/api/tasks/recurring/archive", "/api/tasks/step", "/api/tasks/step/answer", "/api/tasks/calendar", "/api/tasks/receipts"] as const;

function asObject(body: unknown): Record<string, unknown> {
  return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

/** The fields with `project` turned from an index into a known folder; an error sentence otherwise. */
function withFolder(home: string, b: Record<string, unknown>): Record<string, unknown> | string {
  const { id: _id, project, ...rest } = b;
  if (project === undefined) return rest;
  const folders = readFolders(home);
  if (typeof project !== "number" || !Number.isInteger(project) || folders[project] === undefined) return "project is the index of a folder you opened before";
  return { ...rest, project: folders[project] };
}

export function tasksRoute(home: string): Route {
  let audit: AuditLog | undefined;
  const log = (action: string, target: string, detail: unknown): void => {
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", action, target, detail });
  };

  return async (req, res, url) => {
    const p = url.pathname;
    if (!(TASK_PATHS as readonly string[]).includes(p)) return false;
    // A paired phone (P6-016) may answer a human step and nothing else here, not even a read (task projects are
    // full folder paths, kept on the PC as P1-092 does); it answers as the human on that phone.
    const phone = phoneOf.get(req);
    if (phone !== undefined && (p !== "/api/tasks/step/answer" || req.method !== "POST")) return reply(res, 403, { error: "only a step answer is made from a phone" });
    if (p === "/api/tasks" && (req.method === "GET" || req.method === "HEAD")) {
      const read = readTasks(home);
      const archived = url.searchParams.get("archived") === "1";
      return reply(res, 200, { tasks: read.tasks.filter((t) => archived || !t.archived), recurring: readTemplates(home).filter((t) => !t.archived), problems: read.problems.length });
    }
    if (p === "/api/tasks/receipts") {
      // The receipts of one task (P3-062), oldest first: the lead's claim and ZenArch's proof, kept apart. Read only.
      if (req.method !== "GET" && req.method !== "HEAD") return reply(res, 405, { error: "GET only" });
      const task = url.searchParams.get("task") ?? "";
      if (!/^t-[0-9a-f]{8}$/.test(task)) return reply(res, 400, { error: "task is a task id" });
      return reply(res, 200, { receipts: readReceipts(home).receipts.filter((r) => r.task === task) });
    }
    if (p === "/api/tasks/calendar") {
      // The coming runs of the recurring tasks between two instants (P3-020); read only, nothing stored.
      if (req.method !== "GET" && req.method !== "HEAD") return reply(res, 405, { error: "GET only" });
      const from = new Date(url.searchParams.get("from") ?? "");
      const to = new Date(url.searchParams.get("to") ?? "");
      if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) return reply(res, 400, { error: "from and to are two times, from first" });
      try {
        return reply(res, 200, { runs: runsBetween(readTemplates(home), from, to, new Date()) });
      } catch (e) {
        return reply(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = asObject(body);
    const id = typeof b["id"] === "string" ? b["id"] : "";
    try {
      if (p === "/api/tasks/recurring") {
        const fields = withFolder(home, asObject(b["fields"]));
        if (typeof fields === "string") return reply(res, 400, { error: fields });
        if (typeof b["timeZone"] !== "string" || b["timeZone"].length > 64) return reply(res, 400, { error: "timeZone is the browser's time zone name" });
        const made = createTemplate(home, HUMAN, { fields, rule: b["rule"], timeZone: b["timeZone"] });
        log("task.recurring.create", made, { rule: b["rule"], timeZone: b["timeZone"] });
        return reply(res, 200, { id: made });
      }
      if (p === "/api/tasks/recurring/archive") {
        archiveTemplate(home, HUMAN, id);
        log("task.recurring.archive", id, {});
        return reply(res, 200, { id });
      }
      let task: Task;
      if (p === "/api/tasks/step") {
        task = openStep(home, HUMAN, id, b["text"]);
        // The step text is the board's own words: the audit keeps its size and the step id, not the text.
        const step = task.steps!.at(-1)!;
        log("step.open", id, { step: step.id, textLength: step.text.length });
      } else if (p === "/api/tasks/step/answer") {
        const answer = b["answer"];
        if (answer !== "done" && answer !== "declined") return reply(res, 400, { error: 'answer is "done" or "declined"' });
        const note = b["note"];
        if (answer === "declined" && (typeof note !== "string" || note.trim() === "")) return reply(res, 400, { error: "say why you can't do this step" });
        task = answerStep(home, phone === undefined ? HUMAN : { kind: "human", id: `phone:${phone.id}` }, id, b["step"], answer, note);
        log(`step.${answer}`, id, { step: b["step"], noteLength: typeof note === "string" ? note.length : 0, status: task.status, ...(phone === undefined ? {} : { source: `phone:${phone.id}` }) });
        // P3-054: the lead that holds the task gets the answer on the channel. The answer stands if this fails.
        try {
          relayStepAnswer(home, task, b["step"]);
        } catch {
          // silent: nothing more to do: the step is answered and audited
        }
      } else if (p === "/api/tasks/move") {
        task = moveTask(home, HUMAN, id, b["status"]);
        log("task.move", id, task.status === "done" && task.noEvidence === true ? { status: task.status, noEvidence: true } : { status: task.status });
      } else if (p === "/api/tasks/archive") {
        task = archiveTask(home, HUMAN, id);
        log("task.archive", id, {});
      } else {
        const fields = withFolder(home, b);
        if (typeof fields === "string") return reply(res, 400, { error: fields });
        task = p === "/api/tasks" ? createTask(home, HUMAN, fields) : editTask(home, HUMAN, id, fields);
        // The title and goal are the board's own text; the audit keeps their sizes, not the text.
        log(p === "/api/tasks" ? "task.create" : "task.edit", task.id, { titleLength: task.title.length, goalLength: task.goal.length, project: task.project !== undefined, assignee: task.assignee?.kind ?? null });
      }
      return reply(res, 200, { task });
    } catch (e) {
      const text = e instanceof Error ? e.message : "the change failed";
      return reply(res, /no task|no recurring|no open step/.test(text) ? 404 : 400, { error: text });
    }
  };
}
