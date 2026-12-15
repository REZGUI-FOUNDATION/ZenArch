// Model-free checks of a receipt (P7-020, P7-021). Plain rules on the proof ZenArch recorded itself (P3-058):
// a test command ran and its last run did not fail, a change exists, and every edited file stays inside the
// task's folder. ZenArch never asks a model to judge, and never runs a command here. Pure.
// The hooks give no exit code: "ok" means a PostToolUse event, "failed" a PostToolUseFailure event.
import type { Proof } from "./receipts.ts";

export type CheckId = "test-ran" | "diff-exists" | "paths-in-folder";
export interface CheckResult { id: CheckId; result: "pass" | "fail" | "not-recorded"; why: string }

/** Test commands known without any setting; a project may add its own (review.json, P7-027). */
export const DEFAULT_TEST_COMMANDS: readonly string[] = Object.freeze(["npm test", "npm run test", "node --test", "pnpm test", "yarn test", "pytest", "cargo test", "go test"]);
const MAX_SHOWN = 5;

/** True when one part of the command (split at `&&`, `||` and `;`) is a test command or starts with one and a space. */
export function isTestCommand(command: string, tests: readonly string[]): boolean {
  return command.split(/&&|\|\||;/).some((part) => {
    const p = part.trim().replace(/\s+/g, " ");
    return tests.some((t) => p === t || p.startsWith(`${t} `));
  });
}

/** Outside the folder: an absolute path (POSIX, a drive letter or a share) or one that climbs out with `..`. */
export function isOutside(shown: string): boolean {
  const p = shown.replace(/\\/g, "/");
  return p.startsWith("/") || /^[A-Za-z]:\//.test(p) || p === ".." || p.startsWith("../");
}

function testRan(proof: Proof, tests: readonly string[]): CheckResult {
  const runs = proof.commands.filter((c) => isTestCommand(c.command, tests));
  const last = runs.at(-1);
  if (last === undefined) return { id: "test-ran", result: "fail", why: "no test run recorded" };
  return last.ok ? { id: "test-ran", result: "pass", why: `the last test run did not fail: ${last.command}` } : { id: "test-ran", result: "fail", why: `the last test run failed: ${last.command}` };
}

function diffExists(proof: Proof): CheckResult {
  if (proof.diff !== undefined) return { id: "diff-exists", result: "pass", why: `commits ${proof.diff.from.slice(0, 12)}..${proof.diff.to.slice(0, 12)}` };
  const kept = proof.files.filter((f) => f.exists).length;
  return kept > 0 ? { id: "diff-exists", result: "pass", why: kept === 1 ? "1 edited file exists" : `${kept} edited files exist` } : { id: "diff-exists", result: "fail", why: "no change recorded" };
}

function pathsInFolder(proof: Proof, folder: string | undefined): CheckResult {
  if (folder === undefined) return { id: "paths-in-folder", result: "not-recorded", why: "the task has no folder" };
  const out = proof.files.filter((f) => isOutside(f.path)).map((f) => f.path);
  if (out.length === 0) return { id: "paths-in-folder", result: "pass", why: "every edited file is inside the folder" };
  const shown = out.slice(0, MAX_SHOWN).join(", ") + (out.length > MAX_SHOWN ? ` and ${out.length - MAX_SHOWN} more` : "");
  return { id: "paths-in-folder", result: "fail", why: `edited outside the folder: ${shown}` };
}

/** Every check, in a fixed order. `folder` is the task's folder; the proof paths are shown relative to it. */
export function runChecks(proof: Proof, input: { folder?: string; testCommands?: readonly string[] } = {}): CheckResult[] {
  const tests = [...DEFAULT_TEST_COMMANDS, ...(input.testCommands ?? [])];
  return [testRan(proof, tests), diffExists(proof), pathsInFolder(proof, input.folder)];
}

/** True when no check failed ("not-recorded" does not fail). */
export function checksPass(results: readonly CheckResult[]): boolean {
  return results.every((r) => r.result !== "fail");
}
