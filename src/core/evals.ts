// Eval sets (P7-041, P7-050): the control document `evals.json`, { v: 1, sets: { <set id>: { name, folder,
// tasks: [{ id, title, goal, kind?, checks }] } } }. Only the human changes it; each change is audited
// (`eval.change`, the set id, never a goal). ZenArch does not copy or reset the folder: the human names a
// disposable folder or a git worktree. A set that does not check is left out when read.
import { AuditLog } from "./audit.ts";
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";
import { isEvalPath } from "./eval-runner.ts";
import type { EvalCheck } from "./eval-runner.ts";

export const EVALS_DOC = "evals";
export const MAX_SETS = 20;
export const MAX_EVAL_TASKS = 50;
export const MAX_CHECKS = 20;
const MAX_GOAL = 16 * 1024;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

export interface EvalTask { id: string; title: string; goal: string; kind?: string; checks: EvalCheck[] }
export interface EvalSet { name: string; folder: string; tasks: EvalTask[] }

const line = (v: unknown, max: number): v is string => typeof v === "string" && v.trim() !== "" && v.length <= max && !CONTROL.test(v);
const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function checkCheck(v: unknown): EvalCheck | undefined {
  const c = obj(v);
  const kind = c["kind"];
  if (kind === "test-ran" || kind === "diff-exists" || kind === "paths-in-folder") return { kind };
  if (kind === "file-exists" && isEvalPath(c["path"])) return { kind, path: c["path"] };
  if (kind === "file-contains" && isEvalPath(c["path"]) && line(c["text"], 200)) return { kind, path: c["path"], text: c["text"] };
  if (kind === "command-ran" && line(c["command"], 200)) return { kind, command: c["command"] };
  return undefined;
}

function checkTask(v: unknown): EvalTask | undefined {
  const t = obj(v);
  const checks = Array.isArray(t["checks"]) && t["checks"].length > 0 && t["checks"].length <= MAX_CHECKS ? t["checks"].map(checkCheck) : [undefined];
  if (typeof t["id"] !== "string" || !ID.test(t["id"]) || !line(t["title"], 200) || typeof t["goal"] !== "string" || t["goal"].length > MAX_GOAL) return undefined;
  if ((t["kind"] !== undefined && !line(t["kind"], 40)) || checks.some((c) => c === undefined)) return undefined;
  return { id: t["id"], title: t["title"], goal: t["goal"], ...(t["kind"] === undefined ? {} : { kind: t["kind"] as string }), checks: checks as EvalCheck[] };
}

/** The checked set, or a sentence saying what is wrong. Pure. */
export function checkSet(v: unknown): EvalSet | { error: string } {
  const s = obj(v);
  if (!line(s["name"], 60)) return { error: "the name is 1 to 60 characters on one line" };
  if (!line(s["folder"], 500)) return { error: "the folder is a path on one line" };
  const raw = s["tasks"];
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_EVAL_TASKS) return { error: `1 to ${MAX_EVAL_TASKS} tasks` };
  const tasks = raw.map(checkTask);
  const bad = tasks.findIndex((t) => t === undefined);
  if (bad >= 0) return { error: `task ${bad + 1} needs an id, a title, a goal and 1 to ${MAX_CHECKS} known checks with paths inside the folder` };
  if (new Set(tasks.map((t) => t!.id)).size !== tasks.length) return { error: "task ids are unique in a set" };
  return { name: s["name"], folder: s["folder"], tasks: tasks as EvalTask[] };
}

export function readEvals(home: string): Record<string, EvalSet> {
  const out: Record<string, EvalSet> = {};
  for (const [id, v] of Object.entries(obj(obj(readDoc(home, EVALS_DOC))["sets"])).slice(0, MAX_SETS)) {
    const set = ID.test(id) ? checkSet(v) : { error: "bad id" };
    if (!("error" in set)) out[id] = set;
  }
  return out;
}

/** Save (or replace) a set, or delete it with `set` null. Only the human may. */
export function saveEvalSet(home: string, source: Source, id: unknown, set: unknown, now: Date = new Date()): void {
  if (source.kind !== "human") throw new Error("only the human changes eval sets");
  if (typeof id !== "string" || !ID.test(id)) throw new Error("the set id is lower-case letters, digits and hyphens");
  const sets = readEvals(home);
  if (set === null) {
    if (!Object.hasOwn(sets, id)) throw new Error("no set with this id");
    delete sets[id];
  } else {
    const checked = checkSet(set);
    if ("error" in checked) throw new Error(checked.error);
    if (!Object.hasOwn(sets, id) && Object.keys(sets).length >= MAX_SETS) throw new Error(`at most ${MAX_SETS} sets`);
    sets[id] = checked;
  }
  const doc = { v: 1, sets };
  writeDoc(home, EVALS_DOC, doc);
  new AuditLog(home).append({ actor: "board", action: "eval.change", target: id, detail: { op: set === null ? "delete" : "save" } }, { at: now });
}
