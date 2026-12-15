// The eval runner (P7-041, P7-045): a task of an eval set, its checks by rules, and its result in the
// journal. Never a model as the judge, and ZenArch runs no command here: `test-ran` and `command-ran` read
// the proof that the target's own session left (P3-058). File checks read a file inside the set's folder
// through `readFile`, which the caller limits to that folder and to MAX_FILE bytes. `judge` is pure.
import { z } from "zod";
import { defineEvent } from "./events.ts";
import type { Proof } from "./receipts.ts";
import { isOutside, isTestCommand, runChecks } from "./review-checks.ts";
import type { CheckResult } from "./review-checks.ts";
import { recordSignal } from "./signals.ts";

export const MAX_FILE = 1024 * 1024;
const MAX_TEXT = 200;

export type EvalCheck =
  | { kind: "test-ran" }
  | { kind: "diff-exists" }
  | { kind: "paths-in-folder" }
  | { kind: "file-exists"; path: string }
  | { kind: "file-contains"; path: string; text: string }
  | { kind: "command-ran"; command: string };
export interface EvalResult { kind: EvalCheck["kind"]; result: CheckResult["result"]; why: string }

const RESULT = z.enum(["pass", "fail", "not-recorded"]);
const ID = z.string().regex(/^[A-Za-z0-9-]{1,64}$/);
export const EVAL_RESULT = defineEvent("eval.result", z.object({
  set: ID,
  task: ID,
  target: z.string().max(MAX_TEXT),
  model: z.string().max(MAX_TEXT).optional(),
  ms: z.number().int().nonnegative(),
  checks: z.array(z.object({ kind: z.string().max(40), result: RESULT, why: z.string().max(2 * MAX_TEXT) })).max(20),
  pass: z.boolean(),
}));
export type EvalResultEvent = z.infer<typeof EVAL_RESULT.schema>;

/** A path an eval may name: relative, inside the folder, one line. Pure. */
export function isEvalPath(p: unknown): p is string {
  return typeof p === "string" && p !== "" && p.length <= MAX_TEXT && !/[\u0000-\u001f]/.test(p) && !isOutside(p) && !p.replace(/\\/g, "/").split("/").includes("..");
}

const short = (text: string): string => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}...` : text);

function one(check: EvalCheck, proof: Proof, folder: string, readFile: (rel: string) => string | undefined, tests: readonly string[]): EvalResult {
  const kind = check.kind;
  if (check.kind === "test-ran" || check.kind === "diff-exists" || check.kind === "paths-in-folder") {
    const r = runChecks(proof, { folder, testCommands: tests }).find((c) => c.id === check.kind)!;
    return { kind, result: r.result, why: short(r.why) };
  }
  if (check.kind === "command-ran") {
    const last = proof.commands.filter((c) => isTestCommand(c.command, [check.command])).at(-1);
    return last === undefined ? { kind, result: "fail", why: short(`${check.command} did not run`) } : { kind, result: last.ok ? "pass" : "fail", why: short(`${check.command} ${last.ok ? "ran" : "failed"}`) };
  }
  if (!isEvalPath(check.path)) return { kind, result: "fail", why: "the path is not inside the folder" };
  const text = readFile(check.path);
  if (text === undefined) return { kind, result: "fail", why: short(`${check.path} is missing`) };
  if (check.kind === "file-exists") return { kind, result: "pass", why: short(`${check.path} exists`) };
  return text.includes(check.text) ? { kind, result: "pass", why: short(`${check.path} has the text`) } : { kind, result: "fail", why: short(`${check.path} lacks the text`) };
}

/** Every check of an eval task, in its order. Pure: the files come through `readFile`. */
export function judge(checks: readonly EvalCheck[], proof: Proof, folder: string, readFile: (rel: string) => string | undefined, testCommands: readonly string[] = []): EvalResult[] {
  return checks.map((c) => one(c, proof, folder, readFile, testCommands));
}

/** Append the result through the bus, the audit log and the journal; no goal and no report text. */
export async function recordEvalResult(home: string, input: Omit<EvalResultEvent, "pass" | "checks"> & { checks: readonly EvalResult[] }, at?: Date): Promise<EvalResultEvent> {
  const event: EvalResultEvent = { ...input, checks: [...input.checks], pass: input.checks.every((c) => c.result !== "fail") };
  await recordSignal(home, EVAL_RESULT, event, { actor: "zenarch", target: `${input.set}/${input.task}` }, at);
  return event;
}
